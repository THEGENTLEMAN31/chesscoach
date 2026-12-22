"""Boutique cosmétique — catalogue, commandes PayPal et webhook.

Sécurité :
- le prix et le sku viennent toujours du catalogue serveur (jamais du client) ;
- l'utilisateur est dérivé de la session (jamais du corps de requête) ;
- une commande ne peut être capturée que par son propriétaire ;
- la capture est vérifiée (statut, article, compte, devise, montant) avant
  d'accorder le cosmétique, et l'octroi est idempotent ;
- l'acheteur ne saisit jamais de données bancaires sur Cavalel : le paiement
  se fait sur la page hébergée par PayPal, puis retour sur /boutique.
"""
from __future__ import annotations

import logging
from decimal import Decimal
from uuid import uuid4

import aiosqlite
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from ..config import settings
from ..dependencies import get_db
from ..paypal import PayPalClient, PayPalError
from ..shop import (
    BUNDLE,
    CATALOG,
    CURRENCY,
    get_purchasable,
    grant_entitlement,
    owned_skus,
    parse_amount,
    validate_capture,
)
from ..users import current_username

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/shop", tags=["shop"])


class CreateOrderIn(BaseModel):
    sku: str


def _paypal(request: Request) -> PayPalClient:
    client: PayPalClient | None = getattr(request.app.state, "paypal", None)
    if client is None or not settings.paypal_configured:
        raise HTTPException(
            503,
            "Paiement PayPal indisponible : les identifiants de l'application "
            "PayPal ne sont pas configurés sur le serveur.",
        )
    return client


async def _catalog_state(db: aiosqlite.Connection, username: str) -> dict:
    owned, bundle_owned = await owned_skus(db, username)
    return {
        "currency": CURRENCY,
        "paypal_configured": settings.paypal_configured,
        "paypal_env": settings.paypal_env if settings.paypal_configured else None,
        "items": CATALOG,
        "bundle": BUNDLE,
        "owned": sorted(owned),
        "bundle_owned": bundle_owned,
    }


@router.get("/catalog")
async def catalog(
    db: aiosqlite.Connection = Depends(get_db),
    username: str = Depends(current_username),
) -> dict:
    return await _catalog_state(db, username)


@router.post("/orders")
async def create_order(
    payload: CreateOrderIn,
    request: Request,
    db: aiosqlite.Connection = Depends(get_db),
    username: str = Depends(current_username),
) -> dict:
    sku = payload.sku.strip()
    item = get_purchasable(sku)
    if item is None:
        raise HTTPException(404, "Article inconnu.")
    owned, _ = await owned_skus(db, username)
    if sku in owned:
        raise HTTPException(409, "Tu possèdes déjà cet article.")

    paypal = _paypal(request)
    base = settings.base_url.rstrip("/")
    try:
        created = await paypal.create_order(
            sku=sku,
            amount_cents=int(item["price_cents"]),
            currency=CURRENCY,
            username=username,
            description=f"Cavalel - {item['name']}",
            return_url=f"{base}/boutique?paypal_return=1",
            cancel_url=f"{base}/boutique?paypal_cancel=1",
            request_id=f"create-{uuid4().hex}",
        )
    except PayPalError as exc:
        logger.warning("Création de commande PayPal échouée (sku=%s) : %s", sku, exc.message)
        raise HTTPException(502, f"PayPal a refusé la création du paiement : {exc.message}") from exc

    order_id = created["order_id"]
    await db.execute(
        "INSERT INTO payment_orders "
        "(paypal_order_id, username, sku, amount_cents, currency, status) "
        "VALUES (?, ?, ?, ?, ?, 'created')",
        (order_id, username, sku, int(item["price_cents"]), CURRENCY),
    )
    await db.commit()
    logger.info("Commande PayPal créée : %s (user=%s, sku=%s)", order_id, username, sku)
    return {
        "order_id": order_id,
        "approve_url": created["approve_url"],
        "status": "created",
    }


async def _mark_paid(
    db: aiosqlite.Connection, order: aiosqlite.Row, *, source: str
) -> None:
    await db.execute(
        "UPDATE payment_orders SET status='completed', "
        "completed_at=COALESCE(completed_at, datetime('now')) "
        "WHERE paypal_order_id=?",
        (order["paypal_order_id"],),
    )
    await grant_entitlement(
        db,
        username=order["username"],
        sku=order["sku"],
        paypal_order_id=order["paypal_order_id"],
        amount_cents=order["amount_cents"],
        currency=order["currency"],
        source=source,
    )
    await db.commit()


@router.post("/orders/{order_id}/capture")
async def capture_order(
    order_id: str,
    request: Request,
    db: aiosqlite.Connection = Depends(get_db),
    username: str = Depends(current_username),
) -> dict:
    cur = await db.execute(
        "SELECT * FROM payment_orders WHERE paypal_order_id=? AND username=?",
        (order_id, username),
    )
    order = await cur.fetchone()
    if order is None:
        raise HTTPException(404, "Commande introuvable.")
    if order["status"] == "cancelled":
        raise HTTPException(409, "Cette commande a été annulée.")
    if order["status"] == "completed":
        await _mark_paid(db, order, source="paypal")
        owned, bundle_owned = await owned_skus(db, username)
        return {
            "ok": True,
            "order_id": order_id,
            "sku": order["sku"],
            "owned": sorted(owned),
            "bundle_owned": bundle_owned,
        }

    paypal = _paypal(request)
    try:
        captured = await paypal.capture_order(order_id)
    except PayPalError as exc:
        # Double clic / capture concurrente : on interroge l'état réel de la commande.
        try:
            fetched = await paypal.get_order(order_id)
        except PayPalError:
            logger.warning("Capture PayPal échouée pour %s : %s", order_id, exc.message)
            raise HTTPException(502, f"Paiement PayPal impossible : {exc.message}") from exc
        if fetched.get("status") != "COMPLETED":
            logger.warning("Capture PayPal refusée pour %s : %s", order_id, exc.message)
            raise HTTPException(402, f"Paiement non confirmé : {exc.message}") from exc
        captured = fetched

    ok, reason = validate_capture(dict(order), captured)
    if not ok:
        logger.warning("Capture PayPal rejetée pour %s : %s", order_id, reason)
        raise HTTPException(402, reason)

    await _mark_paid(db, order, source="paypal")
    owned, bundle_owned = await owned_skus(db, username)
    logger.info("Paiement confirmé : %s (user=%s, sku=%s)", order_id, username, order["sku"])
    return {
        "ok": True,
        "order_id": order_id,
        "sku": order["sku"],
        "owned": sorted(owned),
        "bundle_owned": bundle_owned,
    }


@router.post("/orders/{order_id}/cancel")
async def cancel_order(
    order_id: str,
    db: aiosqlite.Connection = Depends(get_db),
    username: str = Depends(current_username),
) -> dict:
    await db.execute(
        "UPDATE payment_orders SET status='cancelled' "
        "WHERE paypal_order_id=? AND username=? AND status='created'",
        (order_id, username),
    )
    await db.commit()
    return {"ok": True}


@router.post("/webhook")
async def paypal_webhook(
    request: Request,
    db: aiosqlite.Connection = Depends(get_db),
) -> dict:
    paypal: PayPalClient | None = getattr(request.app.state, "paypal", None)
    if paypal is None or not settings.paypal_configured:
        raise HTTPException(503, "Webhook PayPal non configuré.")
    if not settings.paypal_webhook_id:
        raise HTTPException(503, "PAYPAL_WEBHOOK_ID manquant.")
    try:
        event = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, "Corps de webhook invalide.") from exc
    if not isinstance(event, dict):
        raise HTTPException(400, "Corps de webhook invalide.")
    headers = {k.lower(): v for k, v in request.headers.items()}
    try:
        valid = await paypal.verify_webhook(headers, event)
    except PayPalError as exc:
        logger.warning("Vérification du webhook PayPal impossible : %s", exc.message)
        raise HTTPException(502, "Vérification de signature impossible.") from exc
    if not valid:
        raise HTTPException(400, "Signature de webhook invalide.")

    event_id = str(event.get("id") or "")
    event_type = str(event.get("event_type") or "")
    if not event_id:
        raise HTTPException(400, "Événement sans identifiant.")

    cur = await db.execute("SELECT 1 FROM payment_events WHERE event_id=?", (event_id,))
    if await cur.fetchone():
        return {"ok": True, "duplicate": True}

    if event_type == "PAYMENT.CAPTURE.COMPLETED":
        resource = event.get("resource") or {}
        related = ((resource.get("supplementary_data") or {}).get("related_ids") or {})
        order_id = related.get("order_id")
        if order_id:
            cur = await db.execute(
                "SELECT * FROM payment_orders WHERE paypal_order_id=?", (str(order_id),)
            )
            order = await cur.fetchone()
            if order is not None:
                amount = resource.get("amount") or {}
                paid = parse_amount(amount.get("value"))
                expected = Decimal(order["amount_cents"]) / 100
                currency_ok = amount.get("currency_code") == order["currency"]
                custom_id = resource.get("custom_id")
                custom_ok = custom_id in (None, "", order["username"])
                if paid == expected and currency_ok and custom_ok:
                    await _mark_paid(db, order, source="paypal_webhook")
                    logger.info("Webhook PayPal : %s validé pour %s", order_id, order["username"])
                else:
                    logger.warning(
                        "Webhook PayPal ignoré (%s) : montant/devise/compte non conformes",
                        order_id,
                    )

    await db.execute(
        "INSERT OR IGNORE INTO payment_events (event_id, event_type) VALUES (?, ?)",
        (event_id, event_type),
    )
    await db.commit()
    return {"ok": True}
