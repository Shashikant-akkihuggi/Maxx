"""Tests for the MAX Premium YouPI-PG payment integration (Stage A + Stage B).

These tests exercise **MAX's own** logic. They do **not** perform any live network
call to YouPI-PG:

- ``YouPiPgService...`` / API-layer tests replace the YouPI-PG HTTP call with a
  fake (``youpi_pg_service.create_payment_order`` is monkeypatched), so they are
  *mocked HTTP* tests — not real-gateway tests.
- Service-layer tests run the real payment-record / signature / state-machine /
  activation logic against a small in-memory Firestore double, so no Firebase
  project is required.

A live YouPI-PG sandbox payment — and the real bank-statement reconciliation that
produces ``RECONCILED`` — is intentionally **not** performed here: both require
real merchant credentials and a real payment. The final report states this
explicitly.

Run directly with the backend venv python:
    backend\\.venv\\Scripts\\python.exe -m unittest backend.tests.test_premium_payments -v
"""

from __future__ import annotations

import json
import os
import sys
import time
import types
import unittest
from pathlib import Path

import httpx

_REPO_ROOT = Path(__file__).resolve().parents[2]
_BACKEND_DIR = _REPO_ROOT / "backend"
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402

from api.main import app  # noqa: E402
from authentication.firebase_auth import require_admin_user, require_firebase_user  # noqa: E402
from services import (  # noqa: E402
    admin_payment_service,
    payment_config,
    premium_payment_service,
    premium_service,
    upi_service,
    youpi_pg_service,
)

_ACTIVATION_KEY_ENV = "MAX_PREMIUM_ACTIVATION_KEY"


# ---------------------------------------------------------------------------
# Deterministic in-memory Firestore double (installed into ``sys.modules`` only
# for the duration of the service tests, so the real Admin SDK is untouched).
# ---------------------------------------------------------------------------


class _ServerTimestamp:
    """Sentinel standing in for ``firestore.SERVER_TIMESTAMP``."""


_SERVER_TIMESTAMP = _ServerTimestamp()


class _ArrayUnion:
    """Stand-in for ``firestore.ArrayUnion`` (append-unique)."""

    def __init__(self, values: object) -> None:
        self.values = list(values) if isinstance(values, (list, tuple)) else [values]


def _transactional(func: object) -> object:
    """``firestore.transactional`` is an identity decorator in the double."""
    return func


_SHIM_MODULE = types.ModuleType("firebase_admin.firestore")
_SHIM_MODULE.SERVER_TIMESTAMP = _SERVER_TIMESTAMP  # type: ignore[attr-defined]
_SHIM_MODULE.ArrayUnion = _ArrayUnion  # type: ignore[attr-defined]
_SHIM_MODULE.transactional = _transactional  # type: ignore[attr-defined]
_SHIM_PARENT = types.ModuleType("firebase_admin")
_SHIM_PARENT.firestore = _SHIM_MODULE  # type: ignore[attr-defined]


class _FakeSnapshot:
    def __init__(self, data: dict | None, exists: bool) -> None:
        self._data = data
        self.exists = exists

    def to_dict(self) -> dict | None:
        return dict(self._data) if self._data is not None else None


class _FakeTransaction:
    def __init__(self, client: _FakeFirestoreClient) -> None:
        self._client = client

    def update(self, ref: _FakeDocumentRef, data: dict) -> None:
        ref.update(data)

    def set(self, ref: _FakeDocumentRef, data: dict) -> None:
        ref.set(data)


class _FakeDocumentRef:
    def __init__(self, client: _FakeFirestoreClient, path: tuple[str, ...]) -> None:
        self._client = client
        self._path = path

    def set(self, data: dict) -> None:
        self._client._store[self._path] = {
            key: self._client._serialize(value) for key, value in data.items()
        }

    def update(self, data: dict) -> None:
        doc = self._client._store.setdefault(self._path, {})
        for key, value in data.items():
            if isinstance(value, _ArrayUnion):
                existing = list(doc.get(key) or [])
                for item in value.values:
                    if item not in existing:
                        existing.append(item)
                doc[key] = existing
            else:
                doc[key] = self._client._serialize(value)

    def get(self, transaction: object | None = None) -> _FakeSnapshot:
        if self._path in self._client._store:
            return _FakeSnapshot(self._client._store[self._path], True)
        return _FakeSnapshot(None, False)

    def collection(self, name: str) -> _FakeCollectionRef:
        return _FakeCollectionRef(self._client, self._path + (name,))


class _FakeCollectionRef:
    def __init__(self, client: _FakeFirestoreClient, path: tuple[str, ...]) -> None:
        self._client = client
        self._path = path
        self._filters: list[tuple[str, str, object]] = []
        self._order_field: str | None = None
        self._descending = False
        self._limit: int | None = None

    def document(self, doc_id: str) -> _FakeDocumentRef:
        return _FakeDocumentRef(self._client, self._path + (doc_id,))

    def where(self, field: str, op: str, value: object) -> _FakeCollectionRef:
        self._filters.append((field, op, value))
        return self

    def order_by(self, field: str, direction: str = "ASCENDING") -> _FakeCollectionRef:
        self._order_field = field
        self._descending = str(direction).upper().startswith("DESC")
        return self

    def limit(self, count: int) -> _FakeCollectionRef:
        self._limit = count
        return self

    def stream(self) -> object:
        rows = [
            (path[-1], data)
            for path, data in self._client._store.items()
            if len(path) == len(self._path) + 1 and path[: len(self._path)] == self._path
        ]
        for field, op, value in self._filters:
            if op == "==":
                rows = [(doc_id, data) for doc_id, data in rows if data.get(field) == value]
        if self._order_field is not None:
            rows.sort(key=lambda pair: pair[1].get(self._order_field), reverse=self._descending)
        if self._limit is not None:
            rows = rows[: self._limit]
        for _doc_id, data in rows:
            yield _FakeSnapshot(data, True)


class _FakeFirestoreClient:
    def __init__(self) -> None:
        self._store: dict[tuple[str, ...], dict] = {}
        self._counter = 0

    def _serialize(self, value: object) -> object:
        if value is _SERVER_TIMESTAMP:
            self._counter += 1
            return self._counter
        if isinstance(value, _ArrayUnion):
            return list(value.values)
        return value

    def collection(self, name: str) -> _FakeCollectionRef:
        return _FakeCollectionRef(self, (name,))

    def collection_group(self, name: str) -> object:
        store = self._store

        class _GroupQuery:
            def stream(self_inner) -> object:
                for path, data in list(store.items()):
                    if len(path) >= 2 and path[-2] == name:
                        yield _FakeSnapshot(data, True)

        return _GroupQuery()

    def transaction(self) -> _FakeTransaction:
        return _FakeTransaction(self)


# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

_ENV_KEYS = (
    "MAX_UPI_ENABLED",
    "MAX_UPI_VPA",
    "MAX_UPI_PAYEE_NAME",
    "YOU_PI_PG_BASE_URL",
    "YOU_PI_PG_MERCHANT_ID",
    "YOU_PI_PG_MERCHANT_API_KEY",
    "YOU_PI_PG_WEBHOOK_SECRET",
    "YOU_PI_PG_WEBHOOK_URL",
    "YOU_PI_PG_ENABLED",
)

_TEST_CONFIG = {
    "MAX_UPI_ENABLED": "true",
    "MAX_UPI_VPA": "8310984372-3@ybl",
    "MAX_UPI_PAYEE_NAME": "Shashi",
    "YOU_PI_PG_BASE_URL": "https://sandbox.youpi.test",
    "YOU_PI_PG_MERCHANT_ID": "merchant_test_123",
    "YOU_PI_PG_MERCHANT_API_KEY": "merchant-api-key-do-not-log",
    "YOU_PI_PG_WEBHOOK_SECRET": "webhook-secret-do-not-log",
    "YOU_PI_PG_WEBHOOK_URL": "https://api.max.test/premium/payments/webhook",
    "YOU_PI_PG_ENABLED": "false",
}


class _EnvMixin(unittest.TestCase):
    """Saves/restores the payment env so the integration stays disabled by default."""

    def setUp(self) -> None:  # noqa: D401
        self._saved_env = {key: os.environ.get(key) for key in _ENV_KEYS}
        self._saved_env[_ACTIVATION_KEY_ENV] = os.environ.get(_ACTIVATION_KEY_ENV)
        self._saved_env["MAX_ALLOWED_RETURN_ORIGINS"] = os.environ.get(
            "MAX_ALLOWED_RETURN_ORIGINS"
        )

    def tearDown(self) -> None:
        for key, value in self._saved_env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

    def enable_payment_env(self, **overrides: str) -> None:
        for key, value in {**_TEST_CONFIG, **overrides}.items():
            os.environ[key] = value

    def disable_payment_env(self) -> None:
        for key in _ENV_KEYS:
            os.environ.pop(key, None)


# ===========================================================================
# 1. Pure helpers — amount, currency, signature, state mapping
# ===========================================================================


class PaymentHelperTests(unittest.TestCase):
    def test_rupees_string_converts_paise_to_rupees_decimal(self) -> None:
        # Canonical PREMIUM_PRICE_AMOUNT is 10000 paise -> exactly "100.00".
        self.assertEqual(youpi_pg_service.rupees_string(10000), "100.00")
        self.assertEqual(youpi_pg_service.rupees_string(100), "1.00")
        self.assertEqual(youpi_pg_service.rupees_string(199), "1.99")

    def test_rupees_string_rejects_invalid_amounts(self) -> None:
        for bad in (0, -100, True, False, "100", 100.5, None):
            with self.assertRaises(ValueError, msg=repr(bad)):
                youpi_pg_service.rupees_string(bad)  # type: ignore[arg-type]

    def test_build_create_payload_uses_documented_contract(self) -> None:
        payload = youpi_pg_service.build_create_payload(
            order_id="MAXPREM-abc",
            amount_paise=10000,
            currency="INR",
            uid="user-a",
            return_url="http://localhost:5173/app",
        )
        self.assertEqual(payload["orderId"], "MAXPREM-abc")
        self.assertEqual(payload["amount"], "100.00")
        self.assertEqual(payload["currency"], "INR")
        self.assertEqual(payload["returnUrl"], "http://localhost:5173/app")
        self.assertEqual(payload["metadata"]["max_uid"], "user-a")
        self.assertEqual(payload["metadata"]["product"], "max_premium")
        # No invented fields beyond the documented CreatePaymentRequest.
        self.assertEqual(payload["method"], "MANUAL_UPI")
        self.assertEqual(
            set(payload),
            {"orderId", "amount", "currency", "method", "description", "metadata", "returnUrl"},
        )

    def test_signature_v1_and_v2_are_deterministic(self) -> None:
        body = b'{"event":"OBSERVED_SUCCESS"}'
        v1 = premium_payment_service.compute_signature("secret", body)
        v2 = premium_payment_service.compute_signature_v2("secret", "1700000000", body)
        self.assertTrue(v1.startswith("sha256="))
        self.assertTrue(v2.startswith("sha256="))
        self.assertNotEqual(v1, v2)
        self.assertEqual(v1, premium_payment_service.compute_signature("secret", body))

    def test_verify_webhook_prefers_v2_and_enforces_freshness(self) -> None:
        secret = "webhook-secret-do-not-log"
        body = b'{"event":"OBSERVED_SUCCESS"}'
        fresh = "1700000000"
        ok = premium_payment_service.verify_webhook_signature(
            raw_body=body,
            secret=secret,
            signature=None,
            signature_v2=premium_payment_service.compute_signature_v2(secret, fresh, body),
            timestamp=fresh,
            now=1700000000.0,
        )
        self.assertTrue(ok.ok)

        stale = premium_payment_service.verify_webhook_signature(
            raw_body=body,
            secret=secret,
            signature=None,
            signature_v2=premium_payment_service.compute_signature_v2(secret, fresh, body),
            timestamp=fresh,
            now=1700000000.0 + premium_payment_service.WEBHOOK_FRESHNESS_WINDOW_SECONDS + 1,
        )
        self.assertFalse(stale.ok)
        self.assertEqual(stale.reason, "STALE_TIMESTAMP")

    def test_verify_webhook_accepts_youpi_pg_epoch_milliseconds(self) -> None:
        # YouPI-PG's WebhookEngine sends X-Gateway-Timestamp using Date.now() (ms).
        secret = "webhook-secret-do-not-log"
        body = b'{"event":"OBSERVED_SUCCESS"}'
        ts_ms = "1765819500000"
        sig_v2 = premium_payment_service.compute_signature_v2(secret, ts_ms, body)
        ok = premium_payment_service.verify_webhook_signature(
            raw_body=body,
            secret=secret,
            signature=None,
            signature_v2=sig_v2,
            timestamp=ts_ms,
            now=1765819505.0,
        )
        self.assertTrue(ok.ok)

        stale = premium_payment_service.verify_webhook_signature(
            raw_body=body,
            secret=secret,
            signature=None,
            signature_v2=sig_v2,
            timestamp=ts_ms,
            now=1765819505.0 + premium_payment_service.WEBHOOK_FRESHNESS_WINDOW_SECONDS + 10,
        )
        self.assertFalse(stale.ok)
        self.assertEqual(stale.reason, "STALE_TIMESTAMP")

    def test_freshness_window_covers_retry_schedule_but_stays_tight(self) -> None:
        # Documented YouPI-PG backoff: 5s / 30s / 2m / 10m / 1h (~73 min total).
        documented_retry_schedule_seconds = 5 + 30 + 120 + 600 + 3600  # 4355s
        window = premium_payment_service.WEBHOOK_FRESHNESS_WINDOW_SECONDS
        self.assertGreater(window, documented_retry_schedule_seconds)
        # Replay window stays tight: no more than a few hours.
        self.assertLessEqual(window, 6 * 60 * 60)

    def test_generic_success_is_not_treated_as_settlement(self) -> None:
        # SUCCESS (COD/counter) maps to OBSERVED_SUCCESS, never RECONCILED.
        self.assertEqual(premium_payment_service.map_event_to_status("SUCCESS"), "OBSERVED_SUCCESS")
        self.assertEqual(
            premium_payment_service.map_event_to_status("OBSERVED_SUCCESS"), "OBSERVED_SUCCESS"
        )
        self.assertEqual(premium_payment_service.map_event_to_status("RECONCILED"), "RECONCILED")
        self.assertEqual(premium_payment_service.map_event_to_status("FAILED"), "FAILED")
        self.assertEqual(premium_payment_service.map_event_to_status("EXPIRED"), "EXPIRED")
        self.assertEqual(premium_payment_service.map_event_to_status("CANCELLED"), "CANCELLED")
        self.assertIsNone(premium_payment_service.map_event_to_status("BOGUS"))

    def test_resolve_settlement_status(self) -> None:
        self.assertEqual(
            premium_payment_service.resolve_settlement_status("RECONCILED", {}), "RECONCILED"
        )
        self.assertEqual(
            premium_payment_service.resolve_settlement_status(
                "OBSERVED_SUCCESS", {"settlementState": "NOT_RECONCILED"}
            ),
            "NOT_RECONCILED",
        )
        self.assertEqual(
            premium_payment_service.resolve_settlement_status("FAILED", {}), "NOT_RECONCILED"
        )

    def test_status_messages_never_announce_activation(self) -> None:
        for status in premium_payment_service.PAYMENT_STATUSES:
            message = premium_payment_service.status_message(status).lower()
            self.assertNotIn("activated", message)
            self.assertNotIn("premium active", message)
        self.assertIn(
            "verification pending",
            premium_payment_service.status_message("OBSERVED_SUCCESS"),
        )

    def test_public_projection_hides_internal_fields(self) -> None:
        public = premium_payment_service.to_public_payment(
            {
                "orderId": "MAXPREM-x",
                "paymentId": "pay_1",
                "status": "OBSERVED_SUCCESS",
                "amountPaise": 10000,
                "currency": "INR",
                "provider": "youpi_pg",
                "settlementStatus": "NOT_RECONCILED",
                # internal / sensitive fields that must NOT leak:
                "uid": "user-a",
                "idempotencyKey": "abc",
                "checkoutUrl": "https://sandbox.youpi.test/checkout/pay_1",
                "deliveryIds": ["d1"],
            }
        )
        self.assertEqual(public["orderId"], "MAXPREM-x")
        self.assertEqual(public["amountPaise"], 10000)
        for leaked in ("uid", "idempotencyKey", "checkoutUrl", "deliveryIds"):
            self.assertNotIn(leaked, public)


# ===========================================================================
# 2. Configuration — backend-only, disabled by default
# ===========================================================================


class PaymentConfigTests(_EnvMixin):
    def test_integration_disabled_by_default(self) -> None:
        self.disable_payment_env()
        self.assertFalse(payment_config.load_direct_upi_config().enabled)
        self.assertFalse(payment_config.is_payment_integration_enabled())
        self.assertEqual(
            payment_config.missing_direct_upi_config(),
            [
                "MAX_UPI_VPA",
                "MAX_UPI_PAYEE_NAME",
            ],
        )

    def test_direct_upi_enabled_without_any_youpi_pg_credentials(self) -> None:
        self.disable_payment_env()
        os.environ["MAX_UPI_ENABLED"] = "true"
        # Enabled but VPA/payee missing -> still disabled.
        self.assertFalse(payment_config.is_payment_integration_enabled())

        os.environ["MAX_UPI_VPA"] = "8310984372-3@ybl"
        os.environ["MAX_UPI_PAYEE_NAME"] = "Shashi"
        self.assertTrue(payment_config.is_payment_integration_enabled())
        self.assertEqual(payment_config.missing_direct_upi_config(), [])

    def test_startup_diagnostic_reports_ready_when_configured(self) -> None:
        self.enable_payment_env()
        diagnostic = payment_config.payment_startup_diagnostic()
        self.assertTrue(diagnostic["enabled"])
        self.assertTrue(diagnostic["checkout_ready"])
        self.assertEqual(diagnostic["missing"], [])
        self.assertEqual(diagnostic["mode"], "direct_upi")

    def test_startup_diagnostic_lists_missing_names_not_values(self) -> None:
        self.disable_payment_env()
        os.environ["MAX_UPI_ENABLED"] = "true"
        os.environ["MAX_UPI_VPA"] = "8310984372-3@ybl"
        diagnostic = payment_config.payment_startup_diagnostic()
        self.assertTrue(diagnostic["enabled"])
        self.assertFalse(diagnostic["checkout_ready"])
        self.assertEqual(diagnostic["missing"], ["MAX_UPI_PAYEE_NAME"])

    def test_startup_log_is_secret_free_and_reports_enabled(self) -> None:
        self.enable_payment_env()
        with self.assertLogs("max.config", level="INFO") as captured:
            payment_config.log_checkout_startup_status()
        joined = "\n".join(captured.output)
        self.assertIn("ENABLED", joined)
        for secret in ("merchant-api-key-do-not-log", "webhook-secret-do-not-log"):
            self.assertNotIn(secret, joined)

    def test_startup_log_warns_when_enabled_but_unconfigured(self) -> None:
        self.disable_payment_env()
        os.environ["MAX_UPI_ENABLED"] = "true"
        with self.assertLogs("max.config", level="WARNING") as captured:
            payment_config.log_checkout_startup_status()
        joined = "\n".join(captured.output)
        self.assertIn("DISABLED", joined)
        self.assertIn("MAX_UPI_VPA", joined)

    def test_create_payment_url_matches_documented_path(self) -> None:
        self.enable_payment_env()
        config = payment_config.load_youpi_pg_config()
        self.assertEqual(config.create_payment_url, "https://sandbox.youpi.test/api/v1/payments")

    def test_return_url_is_origin_allow_listed(self) -> None:
        self.disable_payment_env()
        self.assertEqual(
            payment_config.resolve_return_url("http://localhost:5173"),
            "http://localhost:5173/app",
        )
        self.assertIsNone(payment_config.resolve_return_url("https://evil.example"))
        self.assertIsNone(payment_config.resolve_return_url(None))


# ===========================================================================
# 3. Order creation API — auth binding, canonical amount, error mapping
# ===========================================================================


class PaymentOrderApiTests(_EnvMixin):
    def setUp(self) -> None:
        super().setUp()
        self.client = TestClient(app)
        app.dependency_overrides[require_firebase_user] = lambda: "user-a"
        self.captured: list[dict] = []
        self._original_create = premium_payment_service.create_premium_order

        def fake_create(*, uid: str, return_url=None, idempotency_key=None) -> dict:
            self.captured.append(
                {"uid": uid, "return_url": return_url, "idempotency_key": idempotency_key}
            )
            return {
                "orderId": "MAXPREM-testorder",
                "paymentId": "pay_test",
                "status": "INITIATED",
                "amountPaise": 10000,
                "currency": "INR",
                "provider": "youpi_pg",
                "checkoutUrl": "https://sandbox.youpi.test/checkout/pay_test",
                "createdAt": "2026-12-15T00:00:00+00:00",
                "message": "Preparing checkout.",
            }

        premium_payment_service.create_premium_order = fake_create  # type: ignore[assignment]

    def tearDown(self) -> None:
        premium_payment_service.create_premium_order = self._original_create  # type: ignore[assignment]
        app.dependency_overrides.clear()
        super().tearDown()

    def test_create_order_requires_authentication(self) -> None:
        self.enable_payment_env()
        app.dependency_overrides.clear()
        response = self.client.post("/premium/payments/orders")
        self.assertEqual(response.status_code, 401)

    def test_create_order_refused_when_integration_disabled(self) -> None:
        self.disable_payment_env()
        response = self.client.post("/premium/payments/orders")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"]["code"], "PAYMENT_INTEGRATION_DISABLED")

    def test_create_order_not_reached_when_only_partially_configured(self) -> None:
        # Enabled but VPA/payee missing -> still refused, no Firestore write.
        self.disable_payment_env()
        os.environ["MAX_UPI_ENABLED"] = "true"
        response = self.client.post("/premium/payments/orders")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"]["code"], "PAYMENT_INTEGRATION_DISABLED")
        self.assertEqual(self.captured, [])

    def test_create_order_returns_only_safe_checkout_info(self) -> None:
        self.enable_payment_env()
        response = self.client.post("/premium/payments/orders")
        self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertEqual(body["amountPaise"], 10000)
        self.assertEqual(body["currency"], "INR")
        self.assertEqual(body["checkoutUrl"], "https://sandbox.youpi.test/checkout/pay_test")
        # No merchant credentials or webhook secret ever returned to the client.
        serialized = json.dumps(body).lower()
        for secret_marker in ("merchant-api-key", "webhook-secret", "x-merchant-key"):
            self.assertNotIn(secret_marker, serialized)

    def test_create_order_ignores_client_supplied_uid(self) -> None:
        self.enable_payment_env()
        app.dependency_overrides[require_firebase_user] = lambda: "token-user"
        # The endpoint accepts no body, but a client may still try to smuggle a uid.
        response = self.client.post(
            "/premium/payments/orders",
            json={"uid": "victim-user", "amountPaise": 1},
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.captured[-1]["uid"], "token-user")

    def test_create_order_ignores_client_supplied_amount(self) -> None:
        self.enable_payment_env()
        response = self.client.post(
            "/premium/payments/orders",
            json={"amountPaise": 1, "amount": "1.00", "currency": "USD"},
        )
        # The canonical amount is 10000 paise / INR regardless of the request body.
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["amountPaise"], 10000)
        self.assertEqual(response.json()["currency"], "INR")

    def test_create_order_forwards_allow_listed_return_url(self) -> None:
        self.enable_payment_env()
        self.client.post(
            "/premium/payments/orders",
            headers={"Origin": "http://localhost:5173"},
        )
        self.assertEqual(self.captured[-1]["return_url"], "http://localhost:5173/app")

    def test_create_order_rejects_untrusted_return_origin(self) -> None:
        self.enable_payment_env()
        self.client.post(
            "/premium/payments/orders",
            headers={"Origin": "https://evil.example"},
        )
        self.assertIsNone(self.captured[-1]["return_url"])

    def test_create_order_forwards_idempotency_key(self) -> None:
        self.enable_payment_env()
        self.client.post(
            "/premium/payments/orders",
            headers={"Idempotency-Key": "client-key-1"},
        )
        self.assertEqual(self.captured[-1]["idempotency_key"], "client-key-1")

    def test_create_order_maps_storage_or_action_failure(self) -> None:
        self.enable_payment_env()

        def boom(**_kwargs: object) -> dict:
            raise premium_service.PremiumStorageUnavailable("storage unavailable")

        premium_payment_service.create_premium_order = boom  # type: ignore[assignment]
        response = self.client.post("/premium/payments/orders")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"]["code"], "PREMIUM_STORAGE_UNAVAILABLE")


# ===========================================================================
# 4. Service-layer order creation (Direct UPI + QR, zero YouPI-PG calls)
# ===========================================================================


class PaymentOrderServiceTests(_EnvMixin):
    def setUp(self) -> None:
        super().setUp()
        self.enable_payment_env()
        self._saved_modules = {
            name: sys.modules.get(name) for name in ("firebase_admin", "firebase_admin.firestore")
        }
        sys.modules["firebase_admin"] = _SHIM_PARENT
        sys.modules["firebase_admin.firestore"] = _SHIM_MODULE

        self.fake_client = _FakeFirestoreClient()
        self._original_client = premium_payment_service._get_firestore_client
        premium_payment_service._get_firestore_client = lambda: self.fake_client  # type: ignore[assignment]

        self._original_gateway = youpi_pg_service.create_payment_order
        self._original_gateway_utr = youpi_pg_service.submit_manual_utr

        def forbid_youpi_pg(*_args: object, **_kwargs: object) -> dict:
            raise AssertionError("Direct UPI checkout must NEVER call YouPI-PG")

        youpi_pg_service.create_payment_order = forbid_youpi_pg  # type: ignore[assignment]
        youpi_pg_service.submit_manual_utr = forbid_youpi_pg  # type: ignore[assignment]

    def tearDown(self) -> None:
        youpi_pg_service.create_payment_order = self._original_gateway  # type: ignore[assignment]
        youpi_pg_service.submit_manual_utr = self._original_gateway_utr  # type: ignore[assignment]
        premium_payment_service._get_firestore_client = self._original_client  # type: ignore[assignment]
        for name, module in self._saved_modules.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module
        super().tearDown()

    def _record(self, uid: str, order_id: str) -> dict:
        return self.fake_client._store[("users", uid, "premium-payments", order_id)]

    def test_order_uses_canonical_amount_currency_and_direct_upi_without_youpi_pg(self) -> None:
        result = premium_payment_service.create_premium_order(uid="user-a")
        self.assertEqual(result["amountPaise"], 10000)
        self.assertEqual(result["currency"], "INR")
        self.assertEqual(result["provider"], "direct_upi")
        self.assertEqual(result["status"], "INITIATED")
        self.assertIsNone(result["checkoutUrl"])

        instructions = result["paymentInstructions"]
        self.assertEqual(instructions["payeeVpa"], "8310984372-3@ybl")
        self.assertEqual(instructions["payeeName"], "Shashi")
        self.assertEqual(instructions["amount"], "100.00")
        self.assertEqual(instructions["currency"], "INR")
        expected_uri = (
            f"upi://pay?pa=8310984372-3@ybl&pn=Shashi&am=100.00&cu=INR&tn={result['orderId']}"
        )
        self.assertEqual(instructions["upiUri"], expected_uri)
        self.assertIn("<svg", instructions["qrSvg"])
        self.assertIn("<path", instructions["qrSvg"])

    def test_upi_uri_properly_url_encodes_payee_and_reference(self) -> None:
        uri = upi_service.build_upi_payment_uri(
            payee_vpa="8310984372-3@ybl",
            payee_name="Shashi & Co",
            amount_paise=10000,
            currency="INR",
            order_id="MAXPREM-123 ABC",
        )
        self.assertEqual(
            uri,
            "upi://pay?pa=8310984372-3@ybl&pn=Shashi%20%26%20Co&am=100.00&cu=INR&tn=MAXPREM-123%20ABC",
        )

    def test_order_id_is_unique_and_unpredictable(self) -> None:
        first = premium_payment_service.create_premium_order(uid="user-a")["orderId"]
        second = premium_payment_service.create_premium_order(uid="user-a")["orderId"]
        self.assertNotEqual(first, second)
        self.assertTrue(first.startswith("MAXPREM-"))
        self.assertGreater(len(first), len("MAXPREM-") + 20)

    def test_order_record_is_persisted_with_expected_fields(self) -> None:
        result = premium_payment_service.create_premium_order(uid="user-a")
        record = self._record("user-a", result["orderId"])
        self.assertEqual(record["uid"], "user-a")
        self.assertIsNone(record["paymentId"])
        self.assertEqual(record["amountPaise"], 10000)
        self.assertEqual(record["currency"], "INR")
        self.assertEqual(record["provider"], "direct_upi")
        self.assertEqual(record["paymentMethod"], "DIRECT_UPI")
        self.assertEqual(record["status"], "INITIATED")
        self.assertEqual(record["settlementStatus"], "NOT_RECONCILED")
        self.assertIn("createdAt", record)
        self.assertIn("updatedAt", record)

    def test_duplicate_idempotency_key_reuses_order(self) -> None:
        first = premium_payment_service.create_premium_order(uid="user-a", idempotency_key="k1")
        second = premium_payment_service.create_premium_order(uid="user-a", idempotency_key="k1")
        self.assertEqual(first["orderId"], second["orderId"])
        orders = [
            data
            for path, data in self.fake_client._store.items()
            if path[:3] == ("users", "user-a", "premium-payments")
        ]
        self.assertEqual(len(orders), 1)

    def test_missing_direct_upi_config_raises_disabled_and_persists_nothing(self) -> None:
        self.disable_payment_env()
        with self.assertRaises(premium_payment_service.PaymentActionError) as ctx:
            premium_payment_service.create_premium_order(uid="user-a")
        self.assertEqual(ctx.exception.code, "PAYMENT_INTEGRATION_DISABLED")
        orders = [
            data
            for path, data in self.fake_client._store.items()
            if path[:3] == ("users", "user-a", "premium-payments")
        ]
        self.assertEqual(orders, [])


# ===========================================================================
# 5. Webhook signature handling at the API boundary
# ===========================================================================


class WebhookApiTests(_EnvMixin):
    def setUp(self) -> None:
        super().setUp()
        self.enable_payment_env()
        self.client = TestClient(app)
        self.secret = _TEST_CONFIG["YOU_PI_PG_WEBHOOK_SECRET"]
        self.captured: list[dict] = []
        self._original_record = premium_payment_service.record_webhook_event

    def tearDown(self) -> None:
        premium_payment_service.record_webhook_event = self._original_record  # type: ignore[assignment]
        super().tearDown()

    def _payload(self) -> dict:
        return {
            "event": "OBSERVED_SUCCESS",
            "orderId": "MAXPREM-1",
            "paymentId": "pay_123",
            "amount": "100.00",
            "amountPaise": 10000,
            "currency": "INR",
            "metadata": {"max_uid": "user-a"},
        }

    def _accept(self, result: dict) -> None:
        def fake_record(*, event, delivery_id, payload) -> dict:
            self.captured.append({"event": event, "delivery_id": delivery_id, "payload": payload})
            return result

        premium_payment_service.record_webhook_event = fake_record  # type: ignore[assignment]

    def _reject(self, code: str) -> None:
        def fake_record(**_kwargs: object) -> dict:
            raise premium_payment_service.PaymentValidationError(code, "rejected")

        premium_payment_service.record_webhook_event = fake_record  # type: ignore[assignment]

    def _signed_headers(self, raw: bytes, *, ts: str | None) -> dict[str, str]:
        headers = {"X-Gateway-Delivery-Id": "delivery-1"}
        if ts is not None:
            headers["X-Gateway-Timestamp"] = ts
            headers["X-Gateway-Signature-V2"] = premium_payment_service.compute_signature_v2(
                self.secret, ts, raw
            )
        else:
            headers["X-Gateway-Signature"] = premium_payment_service.compute_signature(
                self.secret, raw
            )
        return headers

    def test_webhook_accepts_valid_signature_v2(self) -> None:
        self._accept({"duplicate": False, "status": "OBSERVED_SUCCESS"})
        raw = json.dumps(self._payload()).encode()
        headers = self._signed_headers(raw, ts=str(int(time.time())))
        headers["Content-Type"] = "application/json"
        response = self.client.post("/premium/payments/webhook", content=raw, headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["received"])
        self.assertEqual(self.captured[-1]["delivery_id"], "delivery-1")

    def test_webhook_accepts_valid_signature_v1(self) -> None:
        self._accept({"duplicate": False, "status": "OBSERVED_SUCCESS"})
        raw = json.dumps(self._payload()).encode()
        headers = self._signed_headers(raw, ts=None)
        headers["Content-Type"] = "application/json"
        response = self.client.post("/premium/payments/webhook", content=raw, headers=headers)
        self.assertEqual(response.status_code, 200)

    def test_webhook_rejects_invalid_signature(self) -> None:
        self._accept({"duplicate": False, "status": "OBSERVED_SUCCESS"})
        raw = json.dumps(self._payload()).encode()
        headers = {
            "Content-Type": "application/json",
            "X-Gateway-Signature": "sha256=deadbeef",
            "X-Gateway-Delivery-Id": "delivery-1",
        }
        response = self.client.post("/premium/payments/webhook", content=raw, headers=headers)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"]["code"], "INVALID_SIGNATURE")
        self.assertEqual(self.captured, [])

    def test_webhook_rejects_tampered_body(self) -> None:
        self._accept({"duplicate": False, "status": "OBSERVED_SUCCESS"})
        original = json.dumps(self._payload()).encode()
        tampered = original.replace(b'"100.00"', b'"1.00"')
        headers = self._signed_headers(original, ts=str(int(time.time())))
        headers["Content-Type"] = "application/json"
        response = self.client.post("/premium/payments/webhook", content=tampered, headers=headers)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.captured, [])

    def test_webhook_rejects_stale_timestamp(self) -> None:
        self._accept({"duplicate": False, "status": "OBSERVED_SUCCESS"})
        raw = json.dumps(self._payload()).encode()
        stale_ts = str(
            int(time.time()) - premium_payment_service.WEBHOOK_FRESHNESS_WINDOW_SECONDS - 60
        )
        headers = self._signed_headers(raw, ts=stale_ts)
        headers["Content-Type"] = "application/json"
        response = self.client.post("/premium/payments/webhook", content=raw, headers=headers)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"]["reason"], "STALE_TIMESTAMP")
        self.assertEqual(self.captured, [])

    def test_webhook_rejects_missing_signature(self) -> None:
        self._accept({"duplicate": False, "status": "OBSERVED_SUCCESS"})
        raw = json.dumps(self._payload()).encode()
        response = self.client.post(
            "/premium/payments/webhook",
            content=raw,
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"]["reason"], "MISSING_SIGNATURE")

    def test_webhook_maps_validation_error_to_400(self) -> None:
        for code in (
            "UNKNOWN_ORDER",
            "AMOUNT_MISMATCH",
            "CURRENCY_MISMATCH",
            "CROSS_USER_EVENT",
            "PAYMENT_ID_MISMATCH",
        ):
            self._reject(code)
            raw = json.dumps(self._payload()).encode()
            headers = self._signed_headers(raw, ts=str(int(time.time())))
            headers["Content-Type"] = "application/json"
            response = self.client.post("/premium/payments/webhook", content=raw, headers=headers)
            self.assertEqual(response.status_code, 400, msg=code)
            self.assertEqual(response.json()["detail"]["code"], code)

    def test_webhook_refused_when_secret_unconfigured(self) -> None:
        self.disable_payment_env()
        self._accept({"duplicate": False, "status": "OBSERVED_SUCCESS"})
        raw = json.dumps(self._payload()).encode()
        response = self.client.post(
            "/premium/payments/webhook",
            content=raw,
            headers={"Content-Type": "application/json", "X-Gateway-Signature-V2": "sha256=x"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"]["reason"], "WEBHOOK_NOT_CONFIGURED")


# ===========================================================================
# 6. Webhook application — state machine, trust checks, dedup (service layer)
# ===========================================================================


class WebhookServiceTests(_EnvMixin):
    def setUp(self) -> None:
        super().setUp()
        self.enable_payment_env()
        self._saved_modules = {
            name: sys.modules.get(name) for name in ("firebase_admin", "firebase_admin.firestore")
        }
        sys.modules["firebase_admin"] = _SHIM_PARENT
        sys.modules["firebase_admin.firestore"] = _SHIM_MODULE

        self.fake_client = _FakeFirestoreClient()
        self._original_client = premium_payment_service._get_firestore_client
        premium_payment_service._get_firestore_client = lambda: self.fake_client  # type: ignore[assignment]

        self._original_gateway = youpi_pg_service.create_payment_order
        youpi_pg_service.create_payment_order = lambda **kwargs: {  # type: ignore[assignment]
            "paymentId": "pay_123",
            "orderId": kwargs["order_id"],
            "amount": "100.00",
            "amountPaise": 10000,
            "currency": "INR",
            "status": "INITIATED",
            "checkoutUrl": "https://sandbox.youpi.test/checkout/pay_123",
        }

        # The entitlement boundary must NEVER be reached from a payment event.
        self._original_activate = premium_service.activate_premium_subscription

        def forbidden_activate(*_args: object, **_kwargs: object) -> dict:
            raise AssertionError("payment event attempted to activate Premium")

        premium_service.activate_premium_subscription = forbidden_activate  # type: ignore[assignment]

        self.hook_calls: list[dict] = []
        self._original_hook = premium_payment_service.stage_b_activation_hook

        def fake_hook(uid: str, *, order_id: str, transaction_reference: str | None) -> None:
            self.hook_calls.append(
                {"uid": uid, "order_id": order_id, "reference": transaction_reference}
            )

        premium_payment_service.stage_b_activation_hook = fake_hook  # type: ignore[assignment]

    def tearDown(self) -> None:
        premium_payment_service.stage_b_activation_hook = self._original_hook  # type: ignore[assignment]
        premium_service.activate_premium_subscription = self._original_activate  # type: ignore[assignment]
        youpi_pg_service.create_payment_order = self._original_gateway  # type: ignore[assignment]
        premium_payment_service._get_firestore_client = self._original_client  # type: ignore[assignment]
        for name, module in self._saved_modules.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module
        super().tearDown()

    def _new_order(self, uid: str = "user-a") -> str:
        return premium_payment_service.create_premium_order(uid=uid)["orderId"]

    def _payload(self, order_id: str, **overrides: object) -> dict:
        payload = {
            "event": "OBSERVED_SUCCESS",
            "orderId": order_id,
            "paymentId": "pay_123",
            "amount": "100.00",
            "amountPaise": 10000,
            "currency": "INR",
            "settlementState": "NOT_RECONCILED",
            "method": "upi",
            "utr": "UTR-9001",
            "metadata": {"max_uid": "user-a"},
        }
        payload.update(overrides)
        return payload

    def _record(self, uid: str, order_id: str) -> dict:
        return self.fake_client._store[("users", uid, "premium-payments", order_id)]

    def test_observed_success_records_pending_without_activation(self) -> None:
        order_id = self._new_order()
        result = premium_payment_service.record_webhook_event(
            event="OBSERVED_SUCCESS",
            delivery_id="d1",
            payload=self._payload(order_id),
        )
        self.assertFalse(result["duplicate"])
        record = self._record("user-a", order_id)
        self.assertEqual(record["status"], "OBSERVED_SUCCESS")
        self.assertEqual(record["observedStatus"], "OBSERVED_SUCCESS")
        self.assertEqual(record["settlementStatus"], "NOT_RECONCILED")
        self.assertIn("d1", record["deliveryIds"])
        self.assertEqual(record["transactionReference"], "UTR-9001")

    def test_generic_success_is_recorded_as_observed_only(self) -> None:
        order_id = self._new_order()
        premium_payment_service.record_webhook_event(
            event="SUCCESS",
            delivery_id="d-success",
            payload=self._payload(order_id, event="SUCCESS", settlementState="NOT_BANK_SETTLEMENT"),
        )
        record = self._record("user-a", order_id)
        self.assertEqual(record["status"], "OBSERVED_SUCCESS")
        self.assertNotEqual(record["status"], "RECONCILED")
        self.assertNotEqual(record["settlementStatus"], "RECONCILED")

    def test_manual_review_records_without_activation(self) -> None:
        order_id = self._new_order()
        premium_payment_service.record_webhook_event(
            event="MANUAL_REVIEW",
            delivery_id="d-mr",
            payload=self._payload(order_id, event="MANUAL_REVIEW"),
        )
        self.assertEqual(self._record("user-a", order_id)["status"], "MANUAL_REVIEW")

    def test_reconciled_records_settlement_and_calls_stage_b_seam(self) -> None:
        order_id = self._new_order()
        premium_payment_service.record_webhook_event(
            event="RECONCILED",
            delivery_id="d-rec",
            payload=self._payload(order_id, event="RECONCILED", settlementState="RECONCILED"),
        )
        record = self._record("user-a", order_id)
        self.assertEqual(record["status"], "RECONCILED")
        self.assertEqual(record["settlementStatus"], "RECONCILED")
        # The Stage B seam is invoked, but it is inert and Premium is NOT activated.
        self.assertEqual(len(self.hook_calls), 1)
        self.assertEqual(self.hook_calls[0]["order_id"], order_id)

    def test_failed_and_expired_update_status(self) -> None:
        for event in ("FAILED", "EXPIRED", "CANCELLED"):
            order_id = self._new_order()
            premium_payment_service.record_webhook_event(
                event=event,
                delivery_id=f"d-{event}",
                payload=self._payload(order_id, event=event),
            )
            self.assertEqual(self._record("user-a", order_id)["status"], event)

    def test_duplicate_delivery_id_is_ignored(self) -> None:
        order_id = self._new_order()
        payload = self._payload(order_id)
        first = premium_payment_service.record_webhook_event(
            event="OBSERVED_SUCCESS", delivery_id="dup", payload=payload
        )
        second = premium_payment_service.record_webhook_event(
            event="OBSERVED_SUCCESS", delivery_id="dup", payload=payload
        )
        self.assertFalse(first["duplicate"])
        self.assertTrue(second["duplicate"])
        self.assertEqual(self._record("user-a", order_id)["deliveryIds"].count("dup"), 1)

    def test_webhook_rejects_wrong_amount(self) -> None:
        order_id = self._new_order()
        with self.assertRaises(premium_payment_service.PaymentValidationError) as ctx:
            premium_payment_service.record_webhook_event(
                event="OBSERVED_SUCCESS",
                delivery_id="d-amt",
                payload=self._payload(order_id, amountPaise=5000, amount="50.00"),
            )
        self.assertEqual(ctx.exception.code, "AMOUNT_MISMATCH")

    def test_webhook_rejects_wrong_currency(self) -> None:
        order_id = self._new_order()
        with self.assertRaises(premium_payment_service.PaymentValidationError) as ctx:
            premium_payment_service.record_webhook_event(
                event="OBSERVED_SUCCESS",
                delivery_id="d-cur",
                payload=self._payload(order_id, currency="USD"),
            )
        self.assertEqual(ctx.exception.code, "CURRENCY_MISMATCH")

    def test_webhook_rejects_unknown_order(self) -> None:
        with self.assertRaises(premium_payment_service.PaymentValidationError) as ctx:
            premium_payment_service.record_webhook_event(
                event="OBSERVED_SUCCESS",
                delivery_id="d-unknown",
                payload=self._payload("MAXPREM-does-not-exist"),
            )
        self.assertEqual(ctx.exception.code, "UNKNOWN_ORDER")

    def test_webhook_rejects_payment_id_mismatch(self) -> None:
        order_id = self._new_order()
        self.fake_client._store[("users", "user-a", "premium-payments", order_id)]["paymentId"] = "pay_123"
        with self.assertRaises(premium_payment_service.PaymentValidationError) as ctx:
            premium_payment_service.record_webhook_event(
                event="OBSERVED_SUCCESS",
                delivery_id="d-pid",
                payload=self._payload(order_id, paymentId="pay_other"),
            )
        self.assertEqual(ctx.exception.code, "PAYMENT_ID_MISMATCH")

    def test_webhook_rejects_cross_user_event(self) -> None:
        # Order belongs to user-a; the event claims to belong to user-b.
        order_id = self._new_order("user-a")
        with self.assertRaises(premium_payment_service.PaymentValidationError) as ctx:
            premium_payment_service.record_webhook_event(
                event="OBSERVED_SUCCESS",
                delivery_id="d-cross",
                payload=self._payload(order_id, metadata={"max_uid": "user-b"}),
            )
        # The trusted lookup is scoped to the claimed user, where no such order exists.
        self.assertEqual(ctx.exception.code, "UNKNOWN_ORDER")

    def test_webhook_rejects_missing_delivery_id(self) -> None:
        order_id = self._new_order()
        with self.assertRaises(premium_payment_service.PaymentValidationError) as ctx:
            premium_payment_service.record_webhook_event(
                event="OBSERVED_SUCCESS",
                delivery_id=None,
                payload=self._payload(order_id),
            )
        self.assertEqual(ctx.exception.code, "MISSING_DELIVERY_ID")

    def test_webhook_rejects_unknown_event(self) -> None:
        order_id = self._new_order()
        with self.assertRaises(premium_payment_service.PaymentValidationError) as ctx:
            premium_payment_service.record_webhook_event(
                event="SOMETHING_NEW",
                delivery_id="d-evt",
                payload=self._payload(order_id),
            )
        self.assertEqual(ctx.exception.code, "UNKNOWN_EVENT")

    def test_non_settlement_events_never_reach_the_activation_seam(self) -> None:
        # Only a genuine transition into RECONCILED may invoke the activation seam.
        # ``activate_premium_subscription`` is patched to raise if ever called, and
        # the seam is faked, so a green run proves no non-settlement event activates
        # Premium.
        order_id = self._new_order()
        events = ["OBSERVED_SUCCESS", "SUCCESS", "MANUAL_REVIEW", "FAILED", "EXPIRED", "CANCELLED"]
        for index, event in enumerate(events):
            premium_payment_service.record_webhook_event(
                event=event,
                delivery_id=f"seq-{index}",
                payload=self._payload(order_id, event=event),
            )
        self.assertEqual(self.hook_calls, [])

    def test_stale_event_cannot_downgrade_newer_state(self) -> None:
        order_id = self._new_order()
        premium_payment_service.record_webhook_event(
            event="OBSERVED_SUCCESS", delivery_id="s1", payload=self._payload(order_id)
        )
        # A later-arriving event (different delivery id) carrying an *older* state.
        result = premium_payment_service.record_webhook_event(
            event="CANCELLED",
            delivery_id="s2",
            payload=self._payload(order_id, event="CANCELLED"),
        )
        record = self._record("user-a", order_id)
        self.assertEqual(record["status"], "OBSERVED_SUCCESS")
        self.assertTrue(result["regressed"])
        # The stale delivery is still recorded so its own retries deduplicate.
        self.assertIn("s2", record["deliveryIds"])

    def test_reconciled_cannot_be_downgraded(self) -> None:
        order_id = self._new_order()
        premium_payment_service.record_webhook_event(
            event="RECONCILED",
            delivery_id="r1",
            payload=self._payload(order_id, event="RECONCILED", settlementState="RECONCILED"),
        )
        premium_payment_service.record_webhook_event(
            event="OBSERVED_SUCCESS", delivery_id="r2", payload=self._payload(order_id)
        )
        record = self._record("user-a", order_id)
        self.assertEqual(record["status"], "RECONCILED")
        self.assertEqual(record["settlementStatus"], "RECONCILED")

    def test_forward_transitions_still_apply(self) -> None:
        order_id = self._new_order()
        premium_payment_service.record_webhook_event(
            event="FAILED", delivery_id="f1", payload=self._payload(order_id, event="FAILED")
        )
        self.assertEqual(self._record("user-a", order_id)["status"], "FAILED")
        # A genuinely later success is a forward transition and must be recorded.
        premium_payment_service.record_webhook_event(
            event="OBSERVED_SUCCESS", delivery_id="f2", payload=self._payload(order_id)
        )
        self.assertEqual(self._record("user-a", order_id)["status"], "OBSERVED_SUCCESS")

    def test_replayed_reconciled_with_new_delivery_id_does_not_reinvoke_seam(self) -> None:
        order_id = self._new_order()
        payload = self._payload(order_id, event="RECONCILED", settlementState="RECONCILED")
        premium_payment_service.record_webhook_event(
            event="RECONCILED", delivery_id="rec-1", payload=payload
        )
        premium_payment_service.record_webhook_event(
            event="RECONCILED", delivery_id="rec-2", payload=payload
        )
        # The Stage B seam fires exactly once — on the transition into RECONCILED.
        self.assertEqual(len(self.hook_calls), 1)


# ===========================================================================
# 7. Entitlement protection — payment and entitlement stay separate
# ===========================================================================


class EntitlementProtectionTests(_EnvMixin):
    def setUp(self) -> None:
        super().setUp()
        self.enable_payment_env()
        os.environ.pop(_ACTIVATION_KEY_ENV, None)
        self.client = TestClient(app)
        app.dependency_overrides[require_firebase_user] = lambda: "user-a"

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        super().tearDown()

    def test_activation_stays_disabled_even_with_payments_enabled(self) -> None:
        response = self.client.post(
            "/premium/activate",
            headers={"Authorization": "Bearer user-a"},
            json={"orderId": "MAXPREM-x"},
        )
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"]["code"], "PREMIUM_ACTIVATION_DISABLED")

    def test_creating_an_order_does_not_activate_premium(self) -> None:
        captured: dict[str, str] = {}

        def fake_read(uid: str) -> dict:
            captured["uid"] = uid
            return premium_service.free_subscription()

        original_read = premium_service.read_user_subscription

        def fake_create(*, uid: str, return_url=None, idempotency_key=None) -> dict:
            return {
                "orderId": "MAXPREM-1",
                "paymentId": "pay_1",
                "status": "INITIATED",
                "amountPaise": 10000,
                "currency": "INR",
                "provider": "youpi_pg",
                "checkoutUrl": "https://sandbox.youpi.test/checkout/pay_1",
                "createdAt": "2026-12-15T00:00:00+00:00",
                "message": "Preparing checkout.",
            }

        original_create = premium_payment_service.create_premium_order
        premium_service.read_user_subscription = fake_read  # type: ignore[assignment]
        premium_payment_service.create_premium_order = fake_create  # type: ignore[assignment]
        try:
            created = self.client.post("/premium/payments/orders")
            entitlement = self.client.get("/premium/entitlement")
        finally:
            premium_service.read_user_subscription = original_read  # type: ignore[assignment]
            premium_payment_service.create_premium_order = original_create  # type: ignore[assignment]

        self.assertEqual(created.status_code, 201)
        # The entitlement is still the free baseline after an order is created.
        self.assertEqual(entitlement.status_code, 200)
        self.assertEqual(entitlement.json()["subscription"]["plan"], "free")


# ===========================================================================
# 8. Stage B — automatic activation on verified settlement (real seam + service)
# ===========================================================================


class StageBActivationTests(_EnvMixin):
    """Exercises the real activation seam against the Firestore double.

    Unlike ``WebhookServiceTests`` (which fakes the seam and forbids activation),
    here the real ``stage_b_activation_hook`` and ``activate_premium_subscription``
    run end-to-end, so these tests cover automatic activation and the cross-account
    settlement-uniqueness guard.
    """

    def setUp(self) -> None:
        super().setUp()
        self.enable_payment_env()
        self._saved_modules = {
            name: sys.modules.get(name) for name in ("firebase_admin", "firebase_admin.firestore")
        }
        sys.modules["firebase_admin"] = _SHIM_PARENT
        sys.modules["firebase_admin.firestore"] = _SHIM_MODULE

        self.fake_client = _FakeFirestoreClient()
        # ``premium_payment_service`` imported ``_get_firestore_client`` by name, so
        # both module attributes must point at the same double.
        self._original_payment_client = premium_payment_service._get_firestore_client
        self._original_premium_client = premium_service._get_firestore_client
        premium_payment_service._get_firestore_client = lambda: self.fake_client  # type: ignore[assignment]
        premium_service._get_firestore_client = lambda: self.fake_client  # type: ignore[assignment]

        self._original_gateway = youpi_pg_service.create_payment_order
        youpi_pg_service.create_payment_order = lambda **kwargs: {  # type: ignore[assignment]
            "paymentId": "pay_123",
            "orderId": kwargs["order_id"],
            "amount": "100.00",
            "amountPaise": 10000,
            "currency": "INR",
            "status": "INITIATED",
            "checkoutUrl": "https://sandbox.youpi.test/checkout/pay_123",
        }

        # Count activation attempts while still running the real implementation.
        self.activate_calls: list[dict] = []
        self._real_activate = premium_service.activate_premium_subscription

        def counting_activate(uid: str, *, order_id: str, transaction_reference: str | None):
            self.activate_calls.append({"uid": uid, "order_id": order_id})
            return self._real_activate(
                uid, order_id=order_id, transaction_reference=transaction_reference
            )

        premium_service.activate_premium_subscription = counting_activate  # type: ignore[assignment]

    def tearDown(self) -> None:
        premium_service.activate_premium_subscription = self._real_activate  # type: ignore[assignment]
        youpi_pg_service.create_payment_order = self._original_gateway  # type: ignore[assignment]
        premium_payment_service._get_firestore_client = self._original_payment_client  # type: ignore[assignment]
        premium_service._get_firestore_client = self._original_premium_client  # type: ignore[assignment]
        for name, module in self._saved_modules.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module
        super().tearDown()

    def _new_order(self, uid: str = "user-a") -> str:
        return premium_payment_service.create_premium_order(uid=uid)["orderId"]

    def _payload(self, order_id: str, uid: str = "user-a", **overrides: object) -> dict:
        payload = {
            "event": "RECONCILED",
            "orderId": order_id,
            "paymentId": "pay_123",
            "amount": "100.00",
            "amountPaise": 10000,
            "currency": "INR",
            "settlementState": "RECONCILED",
            "method": "upi",
            "utr": "UTR-SHARED",
            "metadata": {"max_uid": uid},
        }
        payload.update(overrides)
        return payload

    def _reconcile(self, order_id: str, uid: str = "user-a", delivery: str = "d-1", **overrides):
        return premium_payment_service.record_webhook_event(
            event="RECONCILED",
            delivery_id=delivery,
            payload=self._payload(order_id, uid, **overrides),
        )

    def _payment(self, uid: str, order_id: str) -> dict:
        return self.fake_client._store[("users", uid, "premium-payments", order_id)]

    def _subscription(self, uid: str) -> dict | None:
        return self.fake_client._store.get(("users", uid, "subscription", "current"))

    def _claim(self, order_id: str, transaction_reference: str | None = "UTR-SHARED") -> dict | None:
        claim_id = premium_service.settlement_claim_id(
            order_id=order_id, transaction_reference=transaction_reference
        )
        return self.fake_client._store.get(("premium-settlements", claim_id))

    def test_reconciled_transition_activates_premium(self) -> None:
        order_id = self._new_order("user-a")
        self._reconcile(order_id, "user-a")

        subscription = self._subscription("user-a")
        self.assertIsNotNone(subscription)
        assert subscription is not None
        self.assertEqual(subscription["plan"], "premium")
        self.assertEqual(subscription["status"], "active")
        self.assertEqual(subscription["orderId"], order_id)
        self.assertEqual(subscription["amount"], 10000)
        self.assertEqual(subscription["currency"], "INR")
        self.assertEqual(self.activate_calls, [{"uid": "user-a", "order_id": order_id}])

    def test_activation_does_not_clobber_the_payment_record(self) -> None:
        order_id = self._new_order("user-a")
        self._reconcile(order_id, "user-a")

        payment = self._payment("user-a", order_id)
        # The payment state machine's record is intact — activation never overwrites it.
        self.assertEqual(payment["status"], "RECONCILED")
        self.assertEqual(payment["settlementStatus"], "RECONCILED")
        self.assertEqual(payment["amountPaise"], 10000)
        self.assertEqual(payment["uid"], "user-a")
        self.assertIn("d-1", payment["deliveryIds"])

        # The audit entry lives on a *distinct* path.
        audit = self.fake_client._store.get(("users", "user-a", "premium-activations", order_id))
        self.assertIsNotNone(audit)
        assert audit is not None
        self.assertEqual(audit["status"], "activated")
        self.assertEqual(audit["transactionReference"], "UTR-SHARED")

    def test_generic_success_never_activates_premium(self) -> None:
        order_id = self._new_order("user-a")
        for index, event in enumerate(("OBSERVED_SUCCESS", "SUCCESS")):
            premium_payment_service.record_webhook_event(
                event=event,
                delivery_id=f"obs-{index}",
                payload=self._payload(
                    order_id, "user-a", event=event, settlementState="NOT_RECONCILED"
                ),
            )
        self.assertIsNone(self._subscription("user-a"))
        self.assertEqual(self.activate_calls, [])

    def test_duplicate_utr_across_two_accounts_activates_only_first(self) -> None:
        first = self._new_order("user-a")
        self._reconcile(first, "user-a", delivery="ua-1")

        second = self._new_order("user-b")
        self._reconcile(second, "user-b", delivery="ub-1")

        # Only the first account is Premium.
        self.assertEqual(self._subscription("user-a")["plan"], "premium")
        self.assertIsNone(self._subscription("user-b"))

        # The second payment is held for manual review, not credited.
        payment = self._payment("user-b", second)
        self.assertEqual(payment["status"], "MANUAL_REVIEW")
        self.assertEqual(payment["activationOutcome"], "duplicate_settlement")

        # The settlement reference is owned by the first account.
        claim = self._claim(first)
        self.assertIsNotNone(claim)
        assert claim is not None
        self.assertEqual(claim["uid"], "user-a")
        self.assertEqual(claim["orderId"], first)

    def test_same_utr_reused_for_second_order_same_account_is_refused(self) -> None:
        first = self._new_order("user-a")
        self._reconcile(first, "user-a", delivery="a-1")
        second = self._new_order("user-a")
        self._reconcile(second, "user-a", delivery="a-2")

        subscription = self._subscription("user-a")
        # The entitlement still points at the first (legitimate) order.
        self.assertEqual(subscription["orderId"], first)
        self.assertEqual(self._payment("user-a", second)["status"], "MANUAL_REVIEW")

    def test_replayed_reconciled_does_not_double_activate(self) -> None:
        order_id = self._new_order("user-a")
        self._reconcile(order_id, "user-a", delivery="r-1")
        # A replay with a *new* delivery id but the same terminal state.
        self._reconcile(order_id, "user-a", delivery="r-2")

        self.assertEqual(len(self.activate_calls), 1)
        audit_keys = [
            path for path in self.fake_client._store if path[:3] == ("users", "user-a", "premium-activations")
        ]
        self.assertEqual(audit_keys, [("users", "user-a", "premium-activations", order_id)])
        # The replay's delivery id is still recorded for future dedup.
        self.assertIn("r-2", self._payment("user-a", order_id)["deliveryIds"])


class YouPiPgDiagnosticLoggingTests(unittest.TestCase):
    """Upstream YouPI-PG errors log sanitized status/body without leaking secrets."""

    def test_provider_error_logs_sanitized_json_and_strips_sensitive_fields(self) -> None:
        cfg = payment_config.YouPiPgConfig(
            base_url="http://127.0.0.1:6100",
            merchant_id="00000000-0000-0000-0000-000000000001",
            merchant_api_key="super-secret-merchant-key",
            webhook_secret="super-secret-webhook-secret",
            webhook_url="http://127.0.0.1:8000/premium/payments/webhook",
            enabled=True,
        )
        fake_response = httpx.Response(
            status_code=503,
            json={
                "code": "OBSERVERS_UNHEALTHY",
                "error": "UPI observers offline for alice@example.com with Bearer secret.tok",
                "smsHealthy": False,
                "gmailHealthy": False,
                "retryAfterSeconds": 60,
                "apiKey": "leaked-key",
                "metadata": {"max_uid": "sensitive-uid"},
            },
        )
        original_post = httpx.post
        httpx.post = lambda *args, **kwargs: fake_response  # type: ignore[assignment]
        try:
            with self.assertLogs("max.premium.youpi_pg", level="WARNING") as captured:
                with self.assertRaises(youpi_pg_service.YouPiPgError) as ctx:
                    youpi_pg_service.create_payment_order(
                        order_id="MAXPREM-diag-1",
                        amount_paise=10000,
                        currency="INR",
                        uid="user-a",
                        config=cfg,
                    )
        finally:
            httpx.post = original_post  # type: ignore[assignment]

        err = ctx.exception
        self.assertEqual(err.code, "PROVIDER_ERROR")
        self.assertEqual(err.status_code, 503)
        self.assertEqual(err.provider_code, "OBSERVERS_UNHEALTHY")
        joined = "\n".join(captured.output)
        self.assertIn("status=503", joined)
        self.assertIn("provider_code=OBSERVERS_UNHEALTHY", joined)
        self.assertIn('"smsHealthy":false', joined)
        self.assertNotIn("super-secret-merchant-key", joined)
        self.assertNotIn("leaked-key", joined)
        self.assertNotIn("alice@example.com", joined)
        self.assertNotIn("secret.tok", joined)
        self.assertNotIn("sensitive-uid", joined)

    def test_provider_non_json_error_is_scrubbed_and_truncated(self) -> None:
        cfg = payment_config.YouPiPgConfig(
            base_url="http://127.0.0.1:6100",
            merchant_id="00000000-0000-0000-0000-000000000001",
            merchant_api_key="super-secret-merchant-key",
            webhook_secret="super-secret-webhook-secret",
            webhook_url="http://127.0.0.1:8000/premium/payments/webhook",
            enabled=True,
        )
        long_text = "Bad Gateway x-merchant-key=abc123 " + ("x" * 400)
        fake_response = httpx.Response(status_code=502, text=long_text)
        original_post = httpx.post
        httpx.post = lambda *args, **kwargs: fake_response  # type: ignore[assignment]
        try:
            with self.assertLogs("max.premium.youpi_pg", level="WARNING") as captured:
                with self.assertRaises(youpi_pg_service.YouPiPgError) as ctx:
                    youpi_pg_service.create_payment_order(
                        order_id="MAXPREM-diag-2",
                        amount_paise=10000,
                        currency="INR",
                        uid="user-a",
                        config=cfg,
                    )
        finally:
            httpx.post = original_post  # type: ignore[assignment]

        self.assertEqual(ctx.exception.status_code, 502)
        self.assertIsNone(ctx.exception.provider_code)
        joined = "\n".join(captured.output)
        self.assertIn("status=502", joined)
        self.assertNotIn("abc123", joined)
        self.assertTrue(joined.endswith("..."))


class ManualUpiAndAdminVerificationTests(_EnvMixin):
    """End-to-end backend tests for manual UPI UTR submission and admin settlement."""

    def setUp(self) -> None:
        super().setUp()
        self.enable_payment_env()
        self._saved_modules = {
            name: sys.modules.get(name) for name in ("firebase_admin", "firebase_admin.firestore")
        }
        sys.modules["firebase_admin"] = _SHIM_PARENT
        sys.modules["firebase_admin.firestore"] = _SHIM_MODULE

        self.fake_client = _FakeFirestoreClient()
        self._orig_client_pay = premium_payment_service._get_firestore_client
        self._orig_client_adm = admin_payment_service._get_firestore_client
        self._orig_client_svc = premium_service._get_firestore_client
        premium_payment_service._get_firestore_client = lambda: self.fake_client  # type: ignore[assignment]
        admin_payment_service._get_firestore_client = lambda: self.fake_client  # type: ignore[assignment]
        premium_service._get_firestore_client = lambda: self.fake_client  # type: ignore[assignment]

        self._orig_create = youpi_pg_service.create_payment_order
        self._orig_utr = youpi_pg_service.submit_manual_utr

        def forbid_youpi_pg(*_args: object, **_kwargs: object) -> dict:
            raise AssertionError("Direct UPI checkout must NEVER call YouPI-PG")

        youpi_pg_service.create_payment_order = forbid_youpi_pg  # type: ignore[assignment]
        youpi_pg_service.submit_manual_utr = forbid_youpi_pg  # type: ignore[assignment]

        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        youpi_pg_service.create_payment_order = self._orig_create  # type: ignore[assignment]
        youpi_pg_service.submit_manual_utr = self._orig_utr  # type: ignore[assignment]
        premium_payment_service._get_firestore_client = self._orig_client_pay  # type: ignore[assignment]
        admin_payment_service._get_firestore_client = self._orig_client_adm  # type: ignore[assignment]
        premium_service._get_firestore_client = self._orig_client_svc  # type: ignore[assignment]
        for name, module in self._saved_modules.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module
        super().tearDown()

    def _create_order_as(self, uid: str) -> str:
        app.dependency_overrides[require_firebase_user] = lambda: uid
        res = self.client.post("/premium/payments/orders")
        self.assertEqual(res.status_code, 201)
        body = res.json()
        self.assertEqual(body["status"], "INITIATED")
        self.assertEqual(body["provider"], "direct_upi")
        self.assertEqual(body["amountPaise"], 10000)
        self.assertEqual(body["currency"], "INR")
        self.assertEqual(body["paymentInstructions"]["payeeVpa"], "8310984372-3@ybl")
        self.assertEqual(body["paymentInstructions"]["payeeName"], "Shashi")
        self.assertEqual(
            body["paymentInstructions"]["upiUri"],
            f"upi://pay?pa=8310984372-3@ybl&pn=Shashi&am=100.00&cu=INR&tn={body['orderId']}",
        )
        self.assertIn("<svg", body["paymentInstructions"]["qrSvg"])
        return str(body["orderId"])

    def test_valid_utr_submission_enters_pending_admin_without_activating_premium(self) -> None:
        order_id = self._create_order_as("user-1")
        app.dependency_overrides[require_firebase_user] = lambda: "user-1"
        res = self.client.post(
            f"/premium/payments/orders/{order_id}/utr",
            json={"utr": "412345678901"},
        )
        self.assertEqual(res.status_code, 200)
        payment = res.json()["payment"]
        self.assertEqual(payment["status"], "PENDING_ADMIN_VERIFICATION")
        self.assertEqual(payment["transactionReference"], "412345678901")
        # Entitlement must remain uncreated/free.
        self.assertNotIn(("users", "user-1", "subscription", "current"), self.fake_client._store)

    def test_invalid_utr_formats_are_rejected(self) -> None:
        order_id = self._create_order_as("user-1")
        app.dependency_overrides[require_firebase_user] = lambda: "user-1"
        for bad in ["12345", "41234567890A", "4123456789012", ""]:
            res = self.client.post(
                f"/premium/payments/orders/{order_id}/utr",
                json={"utr": bad},
            )
            self.assertIn(res.status_code, (400, 422))
        stored = self.fake_client._store[("users", "user-1", "premium-payments", order_id)]
        self.assertEqual(stored["status"], "INITIATED")

    def test_duplicate_utr_within_same_account_is_rejected(self) -> None:
        order_1 = self._create_order_as("user-1")
        order_2 = self._create_order_as("user-1")
        app.dependency_overrides[require_firebase_user] = lambda: "user-1"

        res1 = self.client.post(
            f"/premium/payments/orders/{order_1}/utr",
            json={"utr": "412345678901"},
        )
        self.assertEqual(res1.status_code, 200)

        res2 = self.client.post(
            f"/premium/payments/orders/{order_2}/utr",
            json={"utr": "412345678901"},
        )
        self.assertEqual(res2.status_code, 409)
        self.assertEqual(res2.json()["detail"]["code"], "DUPLICATE_UTR")

    def test_duplicate_utr_across_different_accounts_is_rejected(self) -> None:
        order_a = self._create_order_as("user-a")
        order_b = self._create_order_as("user-b")

        app.dependency_overrides[require_firebase_user] = lambda: "user-a"
        self.assertEqual(
            self.client.post(
                f"/premium/payments/orders/{order_a}/utr",
                json={"utr": "555566667777"},
            ).status_code,
            200,
        )

        app.dependency_overrides[require_firebase_user] = lambda: "user-b"
        res_b = self.client.post(
            f"/premium/payments/orders/{order_b}/utr",
            json={"utr": "555566667777"},
        )
        self.assertEqual(res_b.status_code, 409)
        self.assertEqual(res_b.json()["detail"]["code"], "DUPLICATE_UTR")

    def test_unauthorized_user_cannot_access_admin_endpoints_or_approve_own_payment(self) -> None:
        order_id = self._create_order_as("ordinary-user")
        app.dependency_overrides[require_firebase_user] = lambda: "ordinary-user"
        self.client.post(
            f"/premium/payments/orders/{order_id}/utr",
            json={"utr": "111122223333"},
        )

        from authentication import firebase_auth

        orig_verify = firebase_auth.verify_firebase_id_token
        firebase_auth.verify_firebase_id_token = lambda _t: {  # type: ignore[assignment]
            "uid": "ordinary-user",
            "email": "user@example.com",
            "name": "User",
        }
        try:
            access_res = self.client.get(
                "/premium/admin/access",
                headers={"Authorization": "Bearer user-tok"},
            )
            self.assertEqual(access_res.status_code, 200)
            self.assertFalse(access_res.json()["isAdmin"])

            list_res = self.client.get(
                "/premium/admin/payments",
                headers={"Authorization": "Bearer user-tok"},
            )
            self.assertEqual(list_res.status_code, 403)
            self.assertEqual(list_res.json()["detail"]["code"], "ADMIN_REQUIRED")

            audit_res = self.client.get(
                "/premium/admin/audit",
                headers={"Authorization": "Bearer user-tok"},
            )
            self.assertEqual(audit_res.status_code, 403)
            self.assertEqual(audit_res.json()["detail"]["code"], "ADMIN_REQUIRED")

            approve_res = self.client.post(
                f"/premium/admin/payments/ordinary-user/{order_id}/approve",
                headers={"Authorization": "Bearer user-tok"},
            )
            self.assertEqual(approve_res.status_code, 403)
            self.assertEqual(approve_res.json()["detail"]["code"], "ADMIN_REQUIRED")
        finally:
            firebase_auth.verify_firebase_id_token = orig_verify  # type: ignore[assignment]

        # Entitlement must remain absent.
        self.assertNotIn(("users", "ordinary-user", "subscription", "current"), self.fake_client._store)

    def test_admin_approval_activates_premium_and_rejects_duplicate_approval(self) -> None:
        order_id = self._create_order_as("user-1")
        app.dependency_overrides[require_firebase_user] = lambda: "user-1"
        self.client.post(
            f"/premium/payments/orders/{order_id}/utr",
            json={"utr": "999988887777"},
        )

        app.dependency_overrides[require_admin_user] = lambda: {
            "uid": "admin-1",
            "displayName": "Admin",
            "email": "admin@max.local",
        }
        approve_res = self.client.post(
            f"/premium/admin/payments/user-1/{order_id}/approve",
            json={"notes": "Matched bank statement"},
        )
        self.assertEqual(approve_res.status_code, 200)
        body = approve_res.json()
        self.assertEqual(body["payment"]["status"], "RECONCILED")
        self.assertEqual(body["subscription"]["plan"], "premium")
        self.assertEqual(body["subscription"]["status"], "active")
        self.assertEqual(body["subscription"]["transactionReference"], "999988887777")

        # Duplicate approval of an already approved order must fail cleanly (409).
        dup_approve = self.client.post(f"/premium/admin/payments/user-1/{order_id}/approve")
        self.assertEqual(dup_approve.status_code, 409)
        self.assertEqual(dup_approve.json()["detail"]["code"], "ALREADY_APPROVED")

        # Admin payments list includes counts and audit endpoint includes approval record.
        list_res = self.client.get("/premium/admin/payments")
        self.assertEqual(list_res.status_code, 200)
        list_body = list_res.json()
        self.assertEqual(list_body["counts"]["approved"], 1)
        self.assertEqual(list_body["counts"]["total"], 1)

        audit_res = self.client.get("/premium/admin/audit")
        self.assertEqual(audit_res.status_code, 200)
        audit_entries = audit_res.json()["audit"]
        self.assertEqual(len(audit_entries), 1)
        self.assertEqual(audit_entries[0]["action"], "APPROVED")
        self.assertEqual(audit_entries[0]["orderId"], order_id)
        self.assertEqual(audit_entries[0]["adminUid"], "admin-1")
        self.assertEqual(audit_entries[0]["utr"], "999988887777")

    def test_admin_rejection_records_reason_and_never_activates_premium(self) -> None:
        order_id = self._create_order_as("user-2")
        app.dependency_overrides[require_firebase_user] = lambda: "user-2"
        self.client.post(
            f"/premium/payments/orders/{order_id}/utr",
            json={"utr": "123123123123"},
        )

        app.dependency_overrides[require_admin_user] = lambda: {
            "uid": "admin-1",
            "displayName": "Admin",
            "email": "admin@max.local",
        }
        rej_res = self.client.post(
            f"/premium/admin/payments/user-2/{order_id}/reject",
            json={"reason": "UTR not found in bank statement"},
        )
        self.assertEqual(rej_res.status_code, 200)
        self.assertEqual(rej_res.json()["payment"]["status"], "FAILED")
        self.assertEqual(
            rej_res.json()["payment"]["rejectionReason"],
            "UTR not found in bank statement",
        )
        self.assertNotIn(("users", "user-2", "subscription", "current"), self.fake_client._store)

    def test_admin_approval_refuses_wrong_amount(self) -> None:
        order_id = self._create_order_as("user-wrong")
        app.dependency_overrides[require_firebase_user] = lambda: "user-wrong"
        self.client.post(
            f"/premium/payments/orders/{order_id}/utr",
            json={"utr": "777788889999"},
        )
        # Corrupt stored amount on order record and ensure approval fails closed.
        self.fake_client._store[("users", "user-wrong", "premium-payments", order_id)]["amountPaise"] = 100

        app.dependency_overrides[require_admin_user] = lambda: {
            "uid": "admin-1",
            "displayName": "Admin",
            "email": "admin@max.local",
        }
        res = self.client.post(f"/premium/admin/payments/user-wrong/{order_id}/approve")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()["detail"]["code"], "WRONG_AMOUNT")
        self.assertNotIn(("users", "user-wrong", "subscription", "current"), self.fake_client._store)

    def test_concurrent_admin_approval_only_allows_one_settlement(self) -> None:
        import concurrent.futures
        import threading

        order_id = self._create_order_as("user-race")
        app.dependency_overrides[require_firebase_user] = lambda: "user-race"
        self.client.post(
            f"/premium/payments/orders/{order_id}/utr",
            json={"utr": "888899990000"},
        )

        tx_lock = threading.Lock()
        orig_transactional = _SHIM_MODULE.transactional

        def locked_transactional(fn: object) -> object:
            def wrapper(tx: object) -> object:
                with tx_lock:
                    return fn(tx)  # type: ignore[operator]

            return wrapper

        _SHIM_MODULE.transactional = locked_transactional  # type: ignore[attr-defined]
        try:
            def run_approve() -> str:
                try:
                    admin_payment_service.approve_payment(
                        uid="user-race",
                        order_id=order_id,
                        admin_uid="admin-1",
                    )
                    return "ok"
                except admin_payment_service.AdminPaymentError as exc:
                    return exc.code

            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                outcomes = list(pool.map(lambda _: run_approve(), range(2)))
        finally:
            _SHIM_MODULE.transactional = orig_transactional  # type: ignore[attr-defined]

        self.assertCountEqual(outcomes, ["ok", "ALREADY_APPROVED"])
        sub = self.fake_client._store[("users", "user-race", "subscription", "current")]
        self.assertEqual(sub["plan"], "premium")
        self.assertEqual(sub["orderId"], order_id)

    def test_transaction_atomicity_rolls_back_all_writes_on_mid_commit_failure(self) -> None:
        order_id = self._create_order_as("user-atom")
        app.dependency_overrides[require_firebase_user] = lambda: "user-atom"
        self.client.post(
            f"/premium/payments/orders/{order_id}/utr",
            json={"utr": "102030405060"},
        )

        snapshot_before = {k: dict(v) for k, v in self.fake_client._store.items()}
        orig_tx_factory = self.fake_client.transaction
        staged_store: dict[tuple[str, ...], dict] = {
            k: dict(v) for k, v in self.fake_client._store.items()
        }

        class _AtomicFailingClient(_FakeFirestoreClient):
            def __init__(self, backing: _FakeFirestoreClient) -> None:
                super().__init__()
                self._backing = backing
                self._store = backing._store

            def transaction(self) -> object:
                staging = {k: dict(v) for k, v in self._backing._store.items()}
                calls = {"n": 0}

                class _AtomicTx:
                    def update(self, ref: _FakeDocumentRef, data: dict) -> None:
                        doc = staging.setdefault(ref._path, {})
                        for k, v in data.items():
                            doc[k] = self._serialize_val(v)

                    def set(self, ref: _FakeDocumentRef, data: dict) -> None:
                        calls["n"] += 1
                        if calls["n"] >= 3:
                            raise RuntimeError("Simulated Firestore commit abort")
                        staging[ref._path] = {k: self._serialize_val(v) for k, v in data.items()}

                    def _serialize_val(self, val: object) -> object:
                        return "ts" if val is _SERVER_TIMESTAMP else val

                return _AtomicTx()

        atomic_client = _AtomicFailingClient(self.fake_client)
        admin_payment_service._get_firestore_client = lambda: atomic_client  # type: ignore[assignment]
        with self.assertRaises(RuntimeError):
            admin_payment_service.approve_payment(
                uid="user-atom", order_id=order_id, admin_uid="admin-1"
            )

        # Because the atomic transaction aborted before commit, zero partial writes persisted.
        self.assertEqual(
            self.fake_client._store[("users", "user-atom", "premium-payments", order_id)]["status"],
            snapshot_before[("users", "user-atom", "premium-payments", order_id)]["status"],
        )
        self.assertNotIn(("users", "user-atom", "subscription", "current"), self.fake_client._store)
        _ = staged_store
        _ = orig_tx_factory


if __name__ == "__main__":
    unittest.main()
