"""Client PayPal REST (Orders v2 + vérification de webhook).

Flux utilisé : redirection hébergée PayPal. L'API crée la commande et renvoie
l'URL `approve` ; l'utilisateur saisit son moyen de paiement uniquement sur
paypal.com (aucune donnée bancaire ne transite par Cavalel), puis revient sur
`/boutique` où le serveur capture et vérifie le paiement.

Les identifiants utilisés sont ceux d'une application REST PayPal
(Client ID / Secret), jamais ceux du compte ni une carte.
"""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

import httpx

logger = logging.getLogger(__name__)


class PayPalError(Exception):
    """Erreur renvoyée par l'API PayPal ou le réseau."""

    def __init__(self, message: str, status: int | None = None, payload: Any = None):
        super().__init__(message)
        self.message = message
        self.status = status
        self.payload = payload


def _error_message(data: Any, fallback: str) -> str:
    if isinstance(data, dict):
        details = data.get("details")
        if isinstance(details, list):
            for d in details:
                if isinstance(d, dict) and d.get("description"):
                    return str(d["description"])
        for key in ("message", "error_description", "name"):
            if data.get(key):
                return str(data[key])
    return fallback


class PayPalClient:
    def __init__(
        self,
        client_id: str,
        client_secret: str,
        *,
        base_url: str = "https://api-m.sandbox.paypal.com",
        webhook_id: str | None = None,
        timeout: float = 20.0,
    ) -> None:
        self.client_id = client_id
        self.client_secret = client_secret
        self.base_url = base_url.rstrip("/")
        self.webhook_id = webhook_id
        self._timeout = timeout
        self._token: str | None = None
        self._token_expires_at: float = 0.0
        self._token_lock = asyncio.Lock()
        self._http: httpx.AsyncClient | None = None

    def _client(self) -> httpx.AsyncClient:
        if self._http is None:
            self._http = httpx.AsyncClient(timeout=self._timeout)
        return self._http

    async def aclose(self) -> None:
        if self._http is not None:
            await self._http.aclose()
            self._http = None

    async def _get_token(self, *, force: bool = False) -> str:
        async with self._token_lock:
            now = time.monotonic()
            if not force and self._token and now < self._token_expires_at - 60:
                return self._token
            try:
                resp = await self._client().post(
                    f"{self.base_url}/v1/oauth2/token",
                    auth=(self.client_id, self.client_secret),
                    data={"grant_type": "client_credentials"},
                    headers={"Accept": "application/json"},
                )
            except httpx.HTTPError as exc:
                raise PayPalError(f"PayPal injoignable : {exc}") from exc
            try:
                data = resp.json()
            except ValueError:
                data = None
            if resp.status_code >= 400:
                raise PayPalError(
                    _error_message(data, f"Authentification PayPal refusée ({resp.status_code})."),
                    resp.status_code,
                    data,
                )
            token = (data or {}).get("access_token")
            if not token:
                raise PayPalError("Réponse d'authentification PayPal invalide.", payload=data)
            expires_in = int((data or {}).get("expires_in") or 3600)
            self._token = str(token)
            self._token_expires_at = now + expires_in
            return self._token

    async def _request(
        self,
        method: str,
        path: str,
        *,
        json: dict[str, Any] | None = None,
        request_id: str | None = None,
        retry_auth: bool = True,
    ) -> dict[str, Any]:
        token = await self._get_token()
        headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
        }
        if json is not None:
            headers["Content-Type"] = "application/json"
        if request_id:
            headers["PayPal-Request-Id"] = request_id
        try:
            resp = await self._client().request(
                method, f"{self.base_url}{path}", json=json, headers=headers
            )
        except httpx.HTTPError as exc:
            raise PayPalError(f"PayPal injoignable : {exc}") from exc
        if resp.status_code == 401 and retry_auth:
            await self._get_token(force=True)
            return await self._request(
                method, path, json=json, request_id=request_id, retry_auth=False
            )
        try:
            data = resp.json() if resp.content else {}
        except ValueError:
            data = {}
        if resp.status_code >= 400:
            raise PayPalError(
                _error_message(data, f"Erreur PayPal ({resp.status_code})."),
                resp.status_code,
                data,
            )
        return data if isinstance(data, dict) else {}

    async def create_order(
        self,
        *,
        sku: str,
        amount_cents: int,
        currency: str,
        username: str,
        description: str,
        return_url: str,
        cancel_url: str,
        request_id: str,
    ) -> dict[str, Any]:
        """Crée une commande PayPal (intent CAPTURE) et renvoie l'URL d'approbation."""
        value = f"{amount_cents / 100:.2f}"
        body = {
            "intent": "CAPTURE",
            "purchase_units": [
                {
                    "reference_id": sku,
                    "custom_id": username,
                    "description": description[:127],
                    "amount": {"currency_code": currency, "value": value},
                }
            ],
            "application_context": {
                "brand_name": "Cavalel",
                "locale": "fr-FR",
                "shipping_preference": "NO_SHIPPING",
                "user_action": "PAY_NOW",
                "return_url": return_url,
                "cancel_url": cancel_url,
            },
        }
        data = await self._request(
            "POST", "/v2/checkout/orders", json=body, request_id=request_id
        )
        order_id = data.get("id")
        links = data.get("links") or []
        approve_url = None
        for link in links:
            if isinstance(link, dict) and link.get("rel") in ("approve", "payer-action"):
                approve_url = link.get("href")
                break
        if not order_id or not approve_url:
            raise PayPalError(
                "PayPal n'a pas renvoyé de lien de paiement exploitable.",
                payload=data,
            )
        return {
            "order_id": str(order_id),
            "approve_url": str(approve_url),
            "status": data.get("status"),
        }

    async def capture_order(self, order_id: str) -> dict[str, Any]:
        # PayPal exige un corps JSON (au moins `{}`) et le Content-Type
        # application/json sur /capture, sinon il répond 415 Unsupported Media Type.
        return await self._request(
            "POST",
            f"/v2/checkout/orders/{order_id}/capture",
            json={},
            request_id=f"capture-{order_id}",
        )

    async def get_order(self, order_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/v2/checkout/orders/{order_id}")

    async def verify_webhook(self, headers: dict[str, str], event: dict[str, Any]) -> bool:
        """Vérifie la signature d'un webhook via l'API PayPal."""
        if not self.webhook_id:
            return False
        body = {
            "auth_algo": headers.get("paypal-auth-algo"),
            "cert_url": headers.get("paypal-cert-url"),
            "transmission_id": headers.get("paypal-transmission-id"),
            "transmission_sig": headers.get("paypal-transmission-sig"),
            "transmission_time": headers.get("paypal-transmission-time"),
            "webhook_id": self.webhook_id,
            "webhook_event": event,
        }
        try:
            data = await self._request(
                "POST", "/v1/notifications/verify-webhook-signature", json=body
            )
        except PayPalError as exc:
            # PayPal répond 400 « Invalid data provided » quand les en-têtes de
            # signature sont absents ou malformés : c'est une signature invalide,
            # pas une panne PayPal.
            if exc.status in (400, 422):
                return False
            raise
        return data.get("verification_status") == "SUCCESS"
