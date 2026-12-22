"""Tests de la boutique cosmétique : catalogue, commandes, capture, pack, webhook.

PayPal est remplacé par un faux client en mémoire : aucun appel réseau.
"""
from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import settings
from app.db import init_db
from app.routers import shop
from app.shop import BUNDLE_SKU, CATALOG
from app.users import current_username


class FakePayPal:
    def __init__(self) -> None:
        self.orders: dict[str, dict] = {}
        self.counter = 0
        self.webhook_ok = True
        self.amount_override: str | None = None

    async def create_order(self, **kwargs):
        self.counter += 1
        order_id = f"ORDER-{self.counter}"
        self.orders[order_id] = dict(kwargs)
        return {
            "order_id": order_id,
            "approve_url": f"https://sandbox.paypal.com/checkoutnow?token={order_id}",
            "status": "CREATED",
        }

    def _captured(self, order_id: str) -> dict:
        order = self.orders[order_id]
        value = self.amount_override or f"{order['amount_cents'] / 100:.2f}"
        return {
            "id": order_id,
            "status": "COMPLETED",
            "purchase_units": [
                {
                    "reference_id": order["sku"],
                    "custom_id": order["username"],
                    "payments": {
                        "captures": [
                            {
                                "status": "COMPLETED",
                                "amount": {
                                    "currency_code": order["currency"],
                                    "value": value,
                                },
                            }
                        ]
                    },
                }
            ],
        }

    async def capture_order(self, order_id: str):
        return self._captured(order_id)

    async def get_order(self, order_id: str):
        return self._captured(order_id)

    async def verify_webhook(self, headers, event):
        return self.webhook_ok

    async def aclose(self) -> None:
        pass


def _make_app(tmp_path: Path, fake: FakePayPal, user: str = "tester") -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.db = await init_db(tmp_path / "test.db")
        app.state.paypal = fake
        yield
        await app.state.db.close()

    app = FastAPI(lifespan=lifespan)
    app.include_router(shop.router)
    app.dependency_overrides[current_username] = lambda: user
    return app


def _patch_paypal(monkeypatch, *, configured: bool = True, webhook_id: str | None = None):
    monkeypatch.setattr(settings, "paypal_env", "sandbox")
    monkeypatch.setattr(settings, "paypal_client_id", "fake-id" if configured else None)
    monkeypatch.setattr(settings, "paypal_client_secret", "fake-secret" if configured else None)
    monkeypatch.setattr(settings, "paypal_webhook_id", webhook_id)
    monkeypatch.setattr(settings, "base_url", "https://cavalel.example")


def test_catalog_and_single_purchase(tmp_path, monkeypatch):
    _patch_paypal(monkeypatch)
    fake = FakePayPal()
    app = _make_app(tmp_path, fake)
    with TestClient(app) as client:
        cat = client.get("/api/shop/catalog").json()
        assert cat["paypal_configured"] is True
        assert cat["currency"] == "EUR"
        assert cat["bundle"]["sku"] == BUNDLE_SKU
        assert len(cat["items"]) == len(CATALOG)
        assert cat["owned"] == []

        r = client.post("/api/shop/orders", json={"sku": "board_ruby"})
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["order_id"] == "ORDER-1"
        assert data["approve_url"].startswith("https://sandbox.paypal.com/")
        # Le prix vient du serveur, pas du client.
        assert fake.orders["ORDER-1"]["amount_cents"] == 199
        assert fake.orders["ORDER-1"]["currency"] == "EUR"

        cap = client.post("/api/shop/orders/ORDER-1/capture")
        assert cap.status_code == 200, cap.text
        body = cap.json()
        assert body["ok"] is True
        assert body["sku"] == "board_ruby"
        assert "board_ruby" in body["owned"]
        assert body["bundle_owned"] is False

        # Idempotent (double clic / retour arrière).
        cap2 = client.post("/api/shop/orders/ORDER-1/capture")
        assert cap2.status_code == 200
        assert cap2.json()["owned"] == body["owned"]

        # Déjà possédé : on ne recrée pas de commande.
        again = client.post("/api/shop/orders", json={"sku": "board_ruby"})
        assert again.status_code == 409

        cat2 = client.get("/api/shop/catalog").json()
        assert "board_ruby" in cat2["owned"]


def test_bundle_unlocks_every_item(tmp_path, monkeypatch):
    _patch_paypal(monkeypatch)
    fake = FakePayPal()
    app = _make_app(tmp_path, fake)
    with TestClient(app) as client:
        r = client.post("/api/shop/orders", json={"sku": BUNDLE_SKU})
        assert r.status_code == 200
        order_id = r.json()["order_id"]
        cap = client.post(f"/api/shop/orders/{order_id}/capture")
        assert cap.status_code == 200, cap.text
        body = cap.json()
        assert body["bundle_owned"] is True
        for item in CATALOG:
            assert item["sku"] in body["owned"]
        # Tous les articles sont maintenant marqués possédés.
        cat = client.get("/api/shop/catalog").json()
        assert cat["bundle_owned"] is True
        for item in CATALOG:
            assert item["sku"] in cat["owned"]


def test_capture_rejects_wrong_amount(tmp_path, monkeypatch):
    _patch_paypal(monkeypatch)
    fake = FakePayPal()
    app = _make_app(tmp_path, fake)
    with TestClient(app) as client:
        order_id = client.post("/api/shop/orders", json={"sku": "badge_queen"}).json()["order_id"]
        fake.amount_override = "0.01"
        cap = client.post(f"/api/shop/orders/{order_id}/capture")
        assert cap.status_code == 402
        cat = client.get("/api/shop/catalog").json()
        assert "badge_queen" not in cat["owned"]


def test_order_belongs_to_its_owner(tmp_path, monkeypatch):
    _patch_paypal(monkeypatch)
    fake = FakePayPal()
    app = _make_app(tmp_path, fake, user="alice")
    with TestClient(app) as client:
        order_id = client.post("/api/shop/orders", json={"sku": "board_ice"}).json()["order_id"]
        app.dependency_overrides[current_username] = lambda: "bob"
        cap = client.post(f"/api/shop/orders/{order_id}/capture")
        assert cap.status_code == 404
        assert client.get("/api/shop/catalog").json()["owned"] == []


def test_cancelled_order_cannot_be_captured(tmp_path, monkeypatch):
    _patch_paypal(monkeypatch)
    fake = FakePayPal()
    app = _make_app(tmp_path, fake)
    with TestClient(app) as client:
        order_id = client.post("/api/shop/orders", json={"sku": "accent_sky"}).json()["order_id"]
        assert client.post(f"/api/shop/orders/{order_id}/cancel").status_code == 200
        cap = client.post(f"/api/shop/orders/{order_id}/capture")
        assert cap.status_code == 409


def test_paypal_unconfigured_returns_503(tmp_path, monkeypatch):
    _patch_paypal(monkeypatch, configured=False)
    fake = FakePayPal()
    app = _make_app(tmp_path, fake)
    with TestClient(app) as client:
        cat = client.get("/api/shop/catalog").json()
        assert cat["paypal_configured"] is False
        r = client.post("/api/shop/orders", json={"sku": "board_ruby"})
        assert r.status_code == 503


def test_webhook_signature_and_idempotence(tmp_path, monkeypatch):
    _patch_paypal(monkeypatch, webhook_id="WH-1")
    fake = FakePayPal()
    app = _make_app(tmp_path, fake)
    with TestClient(app) as client:
        order_id = client.post("/api/shop/orders", json={"sku": "badge_king"}).json()["order_id"]
        event = {
            "id": "WH-EVENT-1",
            "event_type": "PAYMENT.CAPTURE.COMPLETED",
            "resource": {
                "custom_id": "tester",
                "amount": {"currency_code": "EUR", "value": "1.49"},
                "supplementary_data": {"related_ids": {"order_id": order_id}},
            },
        }
        r = client.post("/api/shop/webhook", json=event)
        assert r.status_code == 200, r.text
        assert "badge_king" in client.get("/api/shop/catalog").json()["owned"]

        # Rejeu du même événement : accepté sans doublon.
        dup = client.post("/api/shop/webhook", json=event)
        assert dup.status_code == 200
        assert dup.json().get("duplicate") is True

        # Mauvaise signature : refusé.
        fake.webhook_ok = False
        bad = dict(event, id="WH-EVENT-2")
        assert client.post("/api/shop/webhook", json=bad).status_code == 400
