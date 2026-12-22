"""Auth — inscription (pseudo chess.com vérifié) + routes fastapi-users.

Login/refresh/logout : gérés par fastapi-users via cookie httpOnly JWT
(CookieTransport). L'inscription est personnalisée pour vérifier sur la
PubAPI chess.com que le pseudo fourni existe bien.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from fastapi_users import exceptions
from fastapi_users.manager import BaseUserManager
from fastapi_users.schemas import BaseUser, BaseUserCreate, BaseUserUpdate
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError

from ..chesscom import ChessComClient, ChessComError
from ..config import settings
from ..users import (
    User,
    UserManager,
    auth_backend,
    current_active_user,
    fastapi_users,
    get_user_manager,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class UserRead(BaseUser[int]):
    chesscom_username: str


class UserCreate(BaseUserCreate):
    """Champs acceptés à l'inscription. Pas de is_superuser/is_active/is_verified
    autres que les défauts (False) : create(safe=True) empêche toute élévation
    de privilège via le schéma. `chesscom_username` = pseudo vérifié."""
    chesscom_username: str


class UserUpdate(BaseUserUpdate):
    """Pas de chesscom_username exposé : le pseudo est l'identité (unique, stable)."""


@router.post("/register", response_model=UserRead, status_code=201)
async def register(
    user_create: UserCreate,
    request: Request,
    user_manager: BaseUserManager = Depends(get_user_manager),
) -> UserRead:
    if not settings.allow_registration:
        raise HTTPException(404, "l'inscription est fermée")
    # --- pseudo chess.com doit exister (PubAPI, sans clé) ---
    chesscom: ChessComClient = request.app.state.chesscom
    pseudo = user_create.chesscom_username.strip()
    if not pseudo:
        raise HTTPException(400, "pseudo chess.com requis")
    try:
        profile = await chesscom.get_player(pseudo)
    except ChessComError as exc:
        raise HTTPException(
            400, f"Ce pseudo chess.com n'existe pas. Vérifie l'orthographe ({exc})."
        ) from exc
    except Exception as exc:  # noqa: BLE001 — réseau/API
        logger.warning("Vérification chess.com indisponible : %s", exc)
        raise HTTPException(503, "service chess.com indisponible, réessayez plus tard") from exc

    # Pseudo canonique chess.com (casse retournée par la PubAPI) : l'identité
    # stockée est la même quel que soit le format tapé → un seul compte par joueur.
    # La sync post-inscription utilise ce même pseudo canonique : les endpoints
    # scopient par chesscom_username, la data doit donc être sous la même casse.
    user_create.chesscom_username = profile.get("username", pseudo)
    pseudo = user_create.chesscom_username
    try:
        user = await user_manager.create(user_create, safe=True, request=request)
    except exceptions.UserAlreadyExists as exc:
        raise HTTPException(400, "email déjà enregistré") from exc
    except IntegrityError as exc:
        raise HTTPException(400, "pseudo chess.com déjà utilisé") from exc
    # Vérification email à activer ; tant que désactivée, compte validé direct.
    if not settings.verify_email:
        user.is_verified = True
        await user_manager.user_db.session.commit()
    # Premier chargement de la data chess.com de ce pseudo, en tâche de fond.
    # Le compte n'est jamais « mort » : dès la création, son historique est
    # récupéré + analysé (rapid/blitz), scoped par ce pseudo.
    try:
        manager = request.app.state.manager
        asyncio.create_task(manager.start(pseudo, settings.sync_months))
    except Exception:  # noqa: BLE001 — ne bloque jamais l'inscription
        logger.warning("Premier sync auto échoué pour %s", pseudo, exc_info=True)
    return UserRead.model_validate(user)


class DeleteAccountIn(BaseModel):
    """Suppression définitive : mot de passe + pseudo recopié (double garde)."""
    password: str
    confirm: str


# Tables métier scopées par le pseudo chess.com (identité unique).
_USER_TABLES = (
    "games",          # plies supprimés en cascade (ON DELETE CASCADE)
    "sync_runs",
    "players",
    "digests",
    "player_profiles",
    "player_objectives",
    "profile_history",
    "studied_positions",
    "study_cards",
    "payment_orders",
    "cosmetic_purchases",
)


@router.delete("/account", status_code=204)
async def delete_account(
    payload: DeleteAccountIn,
    request: Request,
    user: User = Depends(current_active_user),
    user_manager: BaseUserManager = Depends(get_user_manager),
) -> Response:
    """Supprime le compte et toutes ses données, après confirmation forte."""
    verified, _ = user_manager.password_helper.verify_and_update(
        payload.password, user.hashed_password
    )
    if not verified:
        raise HTTPException(403, "Mot de passe incorrect.")
    if payload.confirm.strip().lower() != user.chesscom_username.lower():
        raise HTTPException(
            400, "Recopie exactement ton pseudo chess.com pour confirmer."
        )
    username = user.chesscom_username
    # Stoppe un éventuel pipeline avant de vider les tables.
    await request.app.state.manager.cancel(username)
    db = request.app.state.db
    # Table technique sans colonne username : purgée via les parties du compte.
    await db.execute(
        "DELETE FROM exercise_quality "
        "WHERE game_id IN (SELECT id FROM games WHERE username=?)",
        (username,),
    )
    for table in _USER_TABLES:
        await db.execute(f"DELETE FROM {table} WHERE username=?", (username,))
    await db.execute("DELETE FROM users WHERE id=?", (user.id,))
    await db.commit()
    logger.info("Compte supprimé : %s", username)
    return Response(status_code=204)


@router.get("/export")
async def export_account(
    request: Request,
    user: User = Depends(current_active_user),
) -> StreamingResponse:
    """Export JSON de la data personnelle (parties + PGN, profil, objectifs)."""
    username = user.chesscom_username
    db = request.app.state.db

    async def stream():
        head = {
            "username": username,
            "exported_at": datetime.now(timezone.utc).isoformat(),
        }
        yield json.dumps(head)[:-1]  # retire l'accolade fermante
        yield ', "games": ['
        cur = await db.execute(
            "SELECT * FROM games WHERE username=? ORDER BY end_time", (username,)
        )
        first = True
        async for row in cur:
            if not first:
                yield ","
            first = False
            yield json.dumps(dict(row), ensure_ascii=False, default=str)
        yield '], "objectives": '
        cur = await db.execute(
            "SELECT * FROM player_objectives WHERE username=?", (username,)
        )
        yield json.dumps(
            [dict(r) for r in await cur.fetchall()], ensure_ascii=False, default=str
        )
        yield ', "profile": '
        cur = await db.execute(
            "SELECT * FROM player_profiles WHERE username=?", (username,)
        )
        yield json.dumps(
            [dict(r) for r in await cur.fetchall()], ensure_ascii=False, default=str
        )
        yield ', "digests": '
        cur = await db.execute("SELECT * FROM digests WHERE username=?", (username,))
        yield json.dumps(
            [dict(r) for r in await cur.fetchall()], ensure_ascii=False, default=str
        )
        yield ', "cosmetics": '
        cur = await db.execute(
            "SELECT sku, paypal_order_id, amount_cents, currency, source, created_at "
            "FROM cosmetic_purchases WHERE username=?",
            (username,),
        )
        yield json.dumps(
            [dict(r) for r in await cur.fetchall()], ensure_ascii=False, default=str
        )
        yield "}"

    safe = re.sub(r"[^A-Za-z0-9_-]", "_", username)
    return StreamingResponse(
        stream(),
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="cavalel-{safe}.json"'
        },
    )


router.include_router(fastapi_users.get_auth_router(auth_backend), prefix="/jwt")
router.include_router(
    fastapi_users.get_verify_router(UserRead), prefix="/verify", tags=["auth"]
)
router.include_router(
    fastapi_users.get_reset_password_router(), prefix="/password", tags=["auth"]
)
router.include_router(
    fastapi_users.get_users_router(UserRead, UserUpdate), prefix="/users", tags=["auth"]
)