"""Envoi d'emails transactionnels (mot de passe oublié, vérification).

Transport unique : Resend (HTTP API), pas de dépendance SMTP à maintenir.
Sans `RESEND_KEY`, rien n'est envoyé : le message et le lien sont écrits
dans les logs pour que l'opérateur puisse dépanner à la main.
"""
from __future__ import annotations

import logging

import httpx

from .config import settings

logger = logging.getLogger(__name__)

RESEND_URL = "https://api.resend.com/emails"


async def send_email(
    to: str,
    subject: str,
    text: str,
    html: str | None = None,
) -> bool:
    """Envoie un email. Renvoie True si le transport a accepté le message."""
    if not settings.resend_key:
        logger.warning(
            "Email NON envoyé (RESEND_KEY absente) — à: %s | sujet: %s\n%s",
            to,
            subject,
            text,
        )
        return False
    payload: dict[str, object] = {
        "from": settings.resend_from,
        "to": [to],
        "subject": subject,
        "text": text,
    }
    if html:
        payload["html"] = html
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                RESEND_URL,
                json=payload,
                headers={"Authorization": f"Bearer {settings.resend_key}"},
            )
    except Exception:  # noqa: BLE001 — l'auth ne doit jamais planter sur un email
        logger.exception("Envoi email impossible vers %s", to)
        return False
    if resp.status_code >= 300:
        logger.error(
            "Resend a refusé l'email (%s): %s", resp.status_code, resp.text[:300]
        )
        return False
    logger.info("Email envoyé à %s (%s)", to, subject)
    return True
