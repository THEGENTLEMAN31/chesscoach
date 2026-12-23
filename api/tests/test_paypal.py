"""Tests du client PayPal REST avec un transport HTTP simulé (aucun réseau)."""
from __future__ import annotations

import asyncio
import json

import httpx

from app.paypal import PayPalClient, PayPalError


def test_token_creation_capture_and_webhook(monkeypatch):
    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        is_json = "json" in request.headers.get("content-type", "")
        body = json.loads(request.content) if (request.content and is_json) else None
        calls.append(
            {
                "method": request.method,
                "url": str(request.url),
                "auth": request.headers.get("authorization"),
                "request_id": request.headers.get("paypal-request-id"),
                "content_type": request.headers.get("content-type"),
                "body": body,
            }
        )
        if request.url.path == "/v1/oauth2/token":
            return httpx.Response(200, json={"access_token": "tok-1", "expires_in": 3600})
        if request.url.path == "/v2/checkout/orders" and request.method == "POST":
            return httpx.Response(
                201,
                json={
                    "id": "ORDER-1",
                    "status": "CREATED",
                    "links": [
                        {"rel": "self", "href": "https://api-m.sandbox.paypal.com/v2/checkout/orders/ORDER-1"},
                        {"rel": "approve", "href": "https://www.sandbox.paypal.com/checkoutnow?token=ORDER-1"},
                    ],
                },
            )
        if request.url.path == "/v2/checkout/orders/ORDER-1/capture":
            return httpx.Response(201, json={"id": "ORDER-1", "status": "COMPLETED"})
        if request.url.path == "/v1/notifications/verify-webhook-signature":
            return httpx.Response(200, json={"verification_status": "SUCCESS"})
        return httpx.Response(404, json={"message": "not found"})

    client = PayPalClient(
        "cid",
        "secret",
        base_url="https://api-m.sandbox.paypal.com",
        webhook_id="WH-1",
    )
    client._http = httpx.AsyncClient(transport=httpx.MockTransport(handler))

    async def go():
        created = await client.create_order(
            sku="board_ruby",
            amount_cents=199,
            currency="EUR",
            username="alice",
            description="Cavalel - Rubis",
            return_url="https://cavalel.example/boutique?paypal_return=1",
            cancel_url="https://cavalel.example/boutique?paypal_cancel=1",
            request_id="create-1",
        )
        captured = await client.capture_order("ORDER-1")
        ok = await client.verify_webhook(
            {
                "paypal-auth-algo": "SHA256withRSA",
                "paypal-cert-url": "https://api.paypal.com/cert",
                "paypal-transmission-id": "tx-1",
                "paypal-transmission-sig": "sig",
                "paypal-transmission-time": "2026-12-22T00:00:00Z",
            },
            {"id": "EV-1", "event_type": "PAYMENT.CAPTURE.COMPLETED"},
        )
        await client.aclose()
        return created, captured, ok

    created, captured, ok = asyncio.run(go())
    assert created["order_id"] == "ORDER-1"
    assert created["approve_url"] == "https://www.sandbox.paypal.com/checkoutnow?token=ORDER-1"
    assert captured["status"] == "COMPLETED"
    assert ok is True

    by_path = {c["url"].split("api-m.sandbox.paypal.com")[-1]: c for c in calls}
    create_call = by_path["/v2/checkout/orders"]
    assert create_call["request_id"] == "create-1"
    assert create_call["auth"] == "Bearer tok-1"
    unit = create_call["body"]["purchase_units"][0]
    assert unit["reference_id"] == "board_ruby"
    assert unit["custom_id"] == "alice"
    assert unit["amount"] == {"currency_code": "EUR", "value": "1.99"}
    assert create_call["body"]["intent"] == "CAPTURE"
    ctx = create_call["body"]["application_context"]
    assert ctx["return_url"].endswith("/boutique?paypal_return=1")
    assert ctx["cancel_url"].endswith("/boutique?paypal_cancel=1")

    capture_call = by_path["/v2/checkout/orders/ORDER-1/capture"]
    assert capture_call["request_id"] == "capture-ORDER-1"
    # PayPal exige un corps JSON et le Content-Type sur /capture (sinon 415).
    assert "application/json" in (capture_call["content_type"] or "")
    assert capture_call["body"] == {}
    webhook_call = by_path["/v1/notifications/verify-webhook-signature"]
    assert webhook_call["body"]["webhook_id"] == "WH-1"
    assert webhook_call["body"]["transmission_id"] == "tx-1"
    # Le token est mis en cache (un seul appel OAuth).
    assert sum(1 for c in calls if c["url"].endswith("/v1/oauth2/token")) == 1


def test_verify_webhook_invalid_payload_returns_false():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/oauth2/token":
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3600})
        return httpx.Response(
            400, json={"name": "INVALID_REQUEST", "message": "Invalid data provided"}
        )

    client = PayPalClient("cid", "secret", webhook_id="WH-1")
    client._http = httpx.AsyncClient(transport=httpx.MockTransport(handler))

    async def go():
        try:
            return await client.verify_webhook({}, {"id": "EV-1"})
        finally:
            await client.aclose()

    assert asyncio.run(go()) is False


def test_error_message_is_exposed():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/oauth2/token":
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3600})
        return httpx.Response(
            422,
            json={
                "name": "UNPROCESSABLE_ENTITY",
                "details": [{"description": "Amount must be greater than zero."}],
            },
        )

    client = PayPalClient("cid", "secret")
    client._http = httpx.AsyncClient(transport=httpx.MockTransport(handler))

    async def go():
        try:
            await client.capture_order("ORDER-X")
        finally:
            await client.aclose()

    try:
        asyncio.run(go())
    except PayPalError as exc:
        assert "Amount must be greater than zero." in exc.message
        assert exc.status == 422
    else:
        raise AssertionError("PayPalError attendue")
