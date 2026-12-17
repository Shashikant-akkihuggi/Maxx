"""Tests for the global, workspace-independent Premium entitlement.

Covers the pure entitlement logic, the operator-gated activation boundary and the
token-scoped API surface. These tests never assert live YouPI-PG payment
integration — that remains pending the separate YouPI-PG compatibility/security
audit.

Run directly with the backend venv python:
    backend\\.venv\\Scripts\\python.exe -m unittest discover -s backend\\tests -v
"""

from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]
_BACKEND_DIR = _REPO_ROOT / "backend"
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402

from api.main import app  # noqa: E402
from authentication.firebase_auth import require_firebase_user  # noqa: E402
from services import premium_service  # noqa: E402

_ACTIVATION_KEY_ENV = "MAX_PREMIUM_ACTIVATION_KEY"


def _auth_header(uid: str = "user-a") -> dict[str, str]:
    return {"Authorization": f"Bearer {uid}"}


class _Timestamp:
    """Minimal stand-in for a Firestore Timestamp (for normalization tests)."""

    def __init__(self, iso: str) -> None:
        self._iso = iso

    def to_datetime(self, tz: object | None = None) -> object:
        from datetime import datetime

        return datetime.fromisoformat(self._iso)


class PremiumLogicTests(unittest.TestCase):
    def test_free_baseline_matches_offer(self) -> None:
        baseline = premium_service.free_subscription()
        self.assertEqual(baseline["plan"], "free")
        self.assertEqual(baseline["status"], "expired")
        self.assertEqual(baseline["purchaseType"], "one_time")
        self.assertEqual(baseline["amount"], 10000)
        self.assertEqual(baseline["currency"], "INR")
        self.assertEqual(baseline["provider"], "direct_upi")
        self.assertIsNone(baseline["orderId"])
        self.assertIsNone(baseline["activatedAt"])

    def test_is_active_premium(self) -> None:
        self.assertFalse(premium_service.is_active_premium(None))
        self.assertFalse(premium_service.is_active_premium({"plan": "free", "status": "active"}))
        self.assertFalse(
            premium_service.is_active_premium({"plan": "premium", "status": "expired"})
        )
        self.assertTrue(
            premium_service.is_active_premium({"plan": "premium", "status": "active"})
        )

    def test_decide_activation_when_free(self) -> None:
        decision = premium_service.decide_activation(None, order_id="order-1")
        self.assertEqual(decision.outcome, "activated")

    def test_decide_activation_never_rewrites_active_entitlement(self) -> None:
        active = {"plan": "premium", "status": "active", "orderId": "order-1"}
        same = premium_service.decide_activation(active, order_id="order-1")
        other = premium_service.decide_activation(active, order_id="order-2")
        self.assertEqual(same.outcome, "already_active")
        self.assertEqual(other.outcome, "already_active")

    def test_decide_activation_reactivates_inactive_entitlement(self) -> None:
        inactive = {"plan": "premium", "status": "expired", "orderId": "order-1"}
        decision = premium_service.decide_activation(inactive, order_id="order-2")
        self.assertEqual(decision.outcome, "activated")

    def test_build_subscription_payload(self) -> None:
        payload = premium_service.build_subscription_payload(
            order_id="order-7",
            transaction_reference="txn-7",
        )
        self.assertEqual(payload["plan"], "premium")
        self.assertEqual(payload["status"], "active")
        self.assertEqual(payload["amount"], 10000)
        self.assertEqual(payload["currency"], "INR")
        self.assertEqual(payload["provider"], "direct_upi")
        self.assertEqual(payload["orderId"], "order-7")
        self.assertEqual(payload["transactionReference"], "txn-7")
        # Timestamps are added by the trusted writer, not the pure builder.
        self.assertNotIn("activatedAt", payload)
        self.assertNotIn("updatedAt", payload)

    def test_normalize_subscription_defaults_and_coercion(self) -> None:
        self.assertEqual(
            premium_service.normalize_subscription(None),
            premium_service.free_subscription(),
        )

        coerced = premium_service.normalize_subscription(
            {"plan": "nonsense", "status": "nonsense", "amount": "500"}
        )
        self.assertEqual(coerced["plan"], "free")
        self.assertEqual(coerced["status"], "expired")
        self.assertEqual(coerced["amount"], 500)

        normalized = premium_service.normalize_subscription(
            {
                "plan": "premium",
                "status": "active",
                "amount": 10000,
                "currency": "INR",
                "orderId": "order-3",
                "transactionReference": "txn-3",
                "activatedAt": _Timestamp("2026-12-15T10:00:00+00:00"),
                "updatedAt": "2026-12-15T11:00:00+00:00",
            }
        )
        self.assertEqual(normalized["plan"], "premium")
        self.assertEqual(normalized["status"], "active")
        self.assertEqual(normalized["orderId"], "order-3")
        self.assertEqual(normalized["activatedAt"], "2026-12-15T10:00:00+00:00")
        self.assertEqual(normalized["updatedAt"], "2026-12-15T11:00:00+00:00")

        from datetime import UTC, datetime

        dt_normalized = premium_service.normalize_subscription(
            {
                "plan": "premium",
                "status": "active",
                "amount": 10000,
                "currency": "INR",
                "provider": "direct_upi",
                "orderId": "order-4",
                "transactionReference": "113323185723",
                "activatedAt": datetime(2026, 12, 17, 16, 51, 28, tzinfo=UTC),
                "updatedAt": datetime(2026, 12, 17, 16, 51, 28, tzinfo=UTC),
            }
        )
        self.assertEqual(dt_normalized["activatedAt"], "2026-12-17T16:51:28+00:00")
        self.assertEqual(dt_normalized["updatedAt"], "2026-12-17T16:51:28+00:00")
        self.assertEqual(dt_normalized["provider"], "direct_upi")

    def test_activation_key_gating_is_constant_time_equality(self) -> None:
        original = os.environ.pop(_ACTIVATION_KEY_ENV, None)
        try:
            self.assertFalse(premium_service.is_activation_enabled())
            self.assertFalse(premium_service.activation_key_matches("anything"))
            os.environ[_ACTIVATION_KEY_ENV] = "operator-secret"
            self.assertTrue(premium_service.is_activation_enabled())
            self.assertTrue(premium_service.activation_key_matches("operator-secret"))
            self.assertFalse(premium_service.activation_key_matches("wrong"))
            self.assertFalse(premium_service.activation_key_matches(None))
        finally:
            if original is None:
                os.environ.pop(_ACTIVATION_KEY_ENV, None)
            else:
                os.environ[_ACTIVATION_KEY_ENV] = original


class PremiumApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)
        app.dependency_overrides[require_firebase_user] = lambda: "user-a"

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        os.environ.pop(_ACTIVATION_KEY_ENV, None)

    def test_entitlement_requires_authentication(self) -> None:
        app.dependency_overrides.clear()
        response = self.client.get("/premium/entitlement")
        self.assertEqual(response.status_code, 401)

    def test_entitlement_is_scoped_to_token_uid(self) -> None:
        captured: dict[str, str] = {}
        original = premium_service.read_user_subscription

        def fake_read(uid: str) -> dict[str, object]:
            captured["uid"] = uid
            return premium_service.free_subscription()

        premium_service.read_user_subscription = fake_read  # type: ignore[assignment]
        try:
            response = self.client.get("/premium/entitlement", headers=_auth_header())
        finally:
            premium_service.read_user_subscription = original  # type: ignore[assignment]

        self.assertEqual(response.status_code, 200)
        self.assertEqual(captured["uid"], "user-a")
        self.assertEqual(response.json()["subscription"]["plan"], "free")

    @unittest.skipIf(
        bool(os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON")),
        "Trusted storage is configured; the unavailable path cannot be exercised.",
    )
    def test_entitlement_reports_storage_unavailable(self) -> None:
        response = self.client.get("/premium/entitlement", headers=_auth_header())
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"]["code"], "PREMIUM_STORAGE_UNAVAILABLE")

    def test_activation_disabled_until_operator_key_provisioned(self) -> None:
        response = self.client.post(
            "/premium/activate",
            headers=_auth_header(),
            json={"orderId": "order-1"},
        )
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"]["code"], "PREMIUM_ACTIVATION_DISABLED")

    def test_activation_rejects_invalid_key(self) -> None:
        os.environ[_ACTIVATION_KEY_ENV] = "operator-secret"
        response = self.client.post(
            "/premium/activate",
            headers={**_auth_header(), "X-MAX-Activation-Key": "wrong-key"},
            json={"orderId": "order-1"},
        )
        self.assertEqual(response.status_code, 403)

    def test_activation_uses_token_uid_and_ignores_body_uid(self) -> None:
        os.environ[_ACTIVATION_KEY_ENV] = "operator-secret"
        app.dependency_overrides[require_firebase_user] = lambda: "token-user"
        captured: dict[str, str] = {}
        original = premium_service.activate_premium_subscription

        def fake_activate(
            uid: str,
            *,
            order_id: str,
            transaction_reference: str | None,
        ) -> dict[str, object]:
            captured["uid"] = uid
            captured["order_id"] = order_id
            payload = premium_service.build_subscription_payload(
                order_id=order_id,
                transaction_reference=transaction_reference,
            )
            return {
                "outcome": "activated",
                "subscription": {**payload, "activatedAt": None, "updatedAt": None},
            }

        premium_service.activate_premium_subscription = fake_activate  # type: ignore[assignment]
        try:
            response = self.client.post(
                "/premium/activate",
                headers={"X-MAX-Activation-Key": "operator-secret"},
                json={"orderId": "order-9", "transactionReference": "txn-9", "uid": "victim"},
            )
        finally:
            premium_service.activate_premium_subscription = original  # type: ignore[assignment]

        self.assertEqual(response.status_code, 200)
        # The body's "uid" is ignored; activation targets the verified token UID.
        self.assertEqual(captured["uid"], "token-user")
        self.assertEqual(captured["order_id"], "order-9")
        body = response.json()
        self.assertEqual(body["outcome"], "activated")
        self.assertEqual(body["subscription"]["plan"], "premium")
        self.assertEqual(body["subscription"]["status"], "active")
        self.assertEqual(body["subscription"]["provider"], "direct_upi")


if __name__ == "__main__":
    unittest.main()
