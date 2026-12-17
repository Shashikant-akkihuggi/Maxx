"""Tests for Firebase ID-token verification at the FastAPI boundary.

The backend verifies tokens with ``firebase_admin.auth.verify_id_token``. These
tests exercise MAX's *own* verification mapping and route protection without any
network call to Google: a controlled in-process ``firebase_admin`` double is
installed into ``sys.modules`` for the duration of each test and decides whether a
token is valid, expired, revoked, incorrectly signed, from the wrong project, etc.

They are therefore *controlled Firebase Admin verification fixtures*. Production
code still calls the real SDK; no production verification is weakened to make
these tests pass.

Run directly with the backend venv python:
    backend\\.venv\\Scripts\\python.exe -m unittest discover -s backend\\tests -v
"""

from __future__ import annotations

import base64
import json
import os
import sys
import types
import unittest
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]
_BACKEND_DIR = _REPO_ROOT / "backend"
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from api.main import app  # noqa: E402
from authentication import firebase_auth  # noqa: E402
from services import premium_payment_service  # noqa: E402

_SA_JSON = '{"type":"service_account","project_id":"max-test","private_key_id":"k"}'
_PROJECT_ID = "max-test"
_ENV_KEYS = (
    "FIREBASE_SERVICE_ACCOUNT_JSON",
    "FIREBASE_PROJECT_ID",
    "GOOGLE_CLOUD_PROJECT",
    "GCLOUD_PROJECT",
)
_PAYMENT_ENV = {
    "MAX_UPI_ENABLED": "true",
    "MAX_UPI_VPA": "8310984372-3@ybl",
    "MAX_UPI_PAYEE_NAME": "Shashi",
    "YOU_PI_PG_BASE_URL": "https://sandbox.youpi.test",
    "YOU_PI_PG_MERCHANT_ID": "merchant_test",
    "YOU_PI_PG_MERCHANT_API_KEY": "merchant-api-key-do-not-log",
    "YOU_PI_PG_WEBHOOK_SECRET": "webhook-secret-do-not-log",
    "YOU_PI_PG_WEBHOOK_URL": "https://api.max.test/premium/payments/webhook",
    "YOU_PI_PG_ENABLED": "false",
}


# ---------------------------------------------------------------------------
# In-process firebase_admin double (exception hierarchy mirrors the real SDK).
# ---------------------------------------------------------------------------


class InvalidIdTokenError(ValueError):
    pass


class ExpiredIdTokenError(InvalidIdTokenError):
    pass


class RevokedIdTokenError(InvalidIdTokenError):
    pass


class UserDisabledError(InvalidIdTokenError):
    pass


class CertificateFetchError(Exception):
    pass


class _FakeAuthModule(types.ModuleType):
    def __init__(self) -> None:
        super().__init__("firebase_admin.auth")
        self.InvalidIdTokenError = InvalidIdTokenError
        self.ExpiredIdTokenError = ExpiredIdTokenError
        self.RevokedIdTokenError = RevokedIdTokenError
        self.UserDisabledError = UserDisabledError
        self.CertificateFetchError = CertificateFetchError
        self.calls: list[dict] = []
        self.verifier = None

    def verify_id_token(self, token, app=None, check_revoked=False):  # noqa: ANN001
        self.calls.append({"token": token, "app": app, "check_revoked": check_revoked})
        if self.verifier is None:
            # Fail closed by default: no configured outcome means "unverifiable".
            raise InvalidIdTokenError("no verifier configured")
        return self.verifier(token, check_revoked=check_revoked)


class _FakeCredential:
    """Minimal credential carrying a ``project_id`` from its payload.

    Mirrors ``google.auth`` / ``firebase_admin.credentials``: a real
    ``credentials.Certificate`` exposes the ``project_id`` embedded in the
    service-account JSON, which ``App.project_id`` falls back to.
    """

    def __init__(self, project_id: str | None = None) -> None:
        self.project_id = project_id


class _FakeCredentialsModule(types.ModuleType):
    def __init__(self) -> None:
        super().__init__("firebase_admin.credentials")
        self.adc_error: Exception | None = None

    def Certificate(self, payload):  # noqa: ANN001, N802
        project_id = payload.get("project_id") if isinstance(payload, dict) else None
        return _FakeCredential(project_id=project_id)

    def ApplicationDefault(self):  # noqa: ANN201, N802
        if self.adc_error is not None:
            raise self.adc_error
        # ADC resolves the project from the environment when present.
        return _FakeCredential(project_id=os.environ.get("GOOGLE_CLOUD_PROJECT"))


class _FakeApp:
    """Mirrors ``firebase_admin.App.project_id`` resolution.

    The real property resolves, in order: ``options['projectId']``, the
    credential's ``project_id``, then ``GOOGLE_CLOUD_PROJECT`` /
    ``GCLOUD_PROJECT``. When none yields a value it is ``None`` — exactly the
    state in which the real verifier raises ``ValueError('Failed to ascertain
    project ID...')``.
    """

    def __init__(self, credential=None, options=None, name: str = "[DEFAULT]") -> None:  # noqa: ANN001
        self.name = name
        self.credential = credential
        self.options = dict(options or {})
        self._project_id: str | None = None
        self._project_id_initialized = False

    @property
    def project_id(self) -> str | None:
        if not self._project_id_initialized:
            self._project_id = self._lookup_project_id()
            self._project_id_initialized = True
        return self._project_id

    def _lookup_project_id(self) -> str | None:
        project_id = self.options.get("projectId")
        if not project_id:
            project_id = getattr(self.credential, "project_id", None)
        if not project_id:
            project_id = os.environ.get("GOOGLE_CLOUD_PROJECT", os.environ.get("GCLOUD_PROJECT"))
        return project_id


class _FakeFirebaseAdminModule(types.ModuleType):
    def __init__(self) -> None:
        super().__init__("firebase_admin")
        self._app: _FakeApp | None = None
        self.init_error: Exception | None = None
        self.init_calls: list[_FakeApp] = []
        self.auth = _FakeAuthModule()
        self.credentials = _FakeCredentialsModule()

    def get_app(self, name: str = "[DEFAULT]"):  # noqa: ANN201
        if self._app is None:
            raise ValueError("The default Firebase app does not exist.")
        return self._app

    def initialize_app(self, credential=None, options=None, name="[DEFAULT]"):  # noqa: ANN001, ANN201
        if self.init_error is not None:
            raise self.init_error
        if self._app is not None:
            raise ValueError("The default Firebase app already exists.")
        self._app = _FakeApp(credential=credential, options=options, name=name)
        self.init_calls.append(self._app)
        return self._app


def _forged_unsigned_jwt(uid: str = "attacker") -> str:
    """A JWT-shaped string whose payload claims ``uid`` but has no valid signature."""
    header = base64.urlsafe_b64encode(b'{"alg":"none","typ":"JWT"}').rstrip(b"=").decode()
    payload = (
        base64.urlsafe_b64encode(json.dumps({"user_id": uid, "aud": _PROJECT_ID}).encode())
        .rstrip(b"=")
        .decode()
    )
    return f"{header}.{payload}."


# ---------------------------------------------------------------------------
# Shared fixture
# ---------------------------------------------------------------------------


class _AuthFixtureCase(unittest.TestCase):
    def setUp(self) -> None:  # noqa: D401
        self._saved_modules = {
            name: sys.modules.get(name)
            for name in ("firebase_admin", "firebase_admin.auth", "firebase_admin.credentials")
        }
        self.admin = _FakeFirebaseAdminModule()
        sys.modules["firebase_admin"] = self.admin
        sys.modules["firebase_admin.auth"] = self.admin.auth
        sys.modules["firebase_admin.credentials"] = self.admin.credentials

        self._saved_env = {key: os.environ.get(key) for key in (*_ENV_KEYS, *_PAYMENT_ENV)}
        os.environ["FIREBASE_SERVICE_ACCOUNT_JSON"] = _SA_JSON
        os.environ["FIREBASE_PROJECT_ID"] = _PROJECT_ID

        self.client = TestClient(app)
        app.dependency_overrides.clear()

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        for key, value in self._saved_env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        for name, module in self._saved_modules.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module

    # -- helpers -----------------------------------------------------------
    def use_claims(self, **overrides: object) -> None:
        claims: dict[str, object] = {
            "uid": "user-a",
            "sub": "user-a",
            "aud": _PROJECT_ID,
            "email": "a@example.com",
            "name": "User A",
        }
        claims.update(overrides)
        self.admin.auth.verifier = lambda token, check_revoked=False: dict(claims)

    def fail_verification(self, exc: Exception) -> None:
        self.admin.auth.verifier = lambda token, check_revoked=False: (_ for _ in ()).throw(exc)

    def enable_payment_env(self) -> None:
        for key, value in _PAYMENT_ENV.items():
            os.environ[key] = value

    def capture_http_error(self, func, *args) -> HTTPException:  # noqa: ANN001, ANN201
        try:
            func(*args)
        except HTTPException as exc:
            return exc
        self.fail("expected an HTTPException to be raised")


# ===========================================================================
# 1. Token verification / claim mapping
# ===========================================================================


class TokenVerificationTests(_AuthFixtureCase):
    def test_missing_authorization_header_is_rejected(self) -> None:
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, None)
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "UNAUTHENTICATED")

    def test_non_bearer_scheme_is_rejected(self) -> None:
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Basic abc")
        self.assertEqual(exc.status_code, 401)

    def test_empty_bearer_token_is_rejected(self) -> None:
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer   ")
        self.assertEqual(exc.status_code, 401)

    def test_doubled_bearer_prefix_is_rejected_before_verification(self) -> None:
        # A doubled prefix ("Bearer Bearer <token>") or a pasted header leaves an
        # internal space. It must be rejected as a malformed header and never
        # forwarded to the Admin SDK.
        self.use_claims()
        exc = self.capture_http_error(
            firebase_auth.require_firebase_claims, "Bearer Bearer eyJhbGciOiJSUzI1NiJ9.abc.def"
        )
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "UNAUTHENTICATED")
        self.assertIn("Malformed", exc.detail["message"])
        self.assertEqual(self.admin.auth.calls, [])

    def test_token_with_embedded_whitespace_is_rejected(self) -> None:
        # A quoted value or a token with stray whitespace is malformed: a Firebase
        # ID token is a compact JWS containing no whitespace.
        self.use_claims()
        exc = self.capture_http_error(
            firebase_auth.require_firebase_claims, 'Bearer "eyJhbGciOiJSUzI1NiJ9.a b.c"'
        )
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "UNAUTHENTICATED")
        self.assertEqual(self.admin.auth.calls, [])

    def test_bearer_token_is_forwarded_raw_without_the_scheme(self) -> None:
        # The Admin SDK must receive only the raw ID token, never the "Bearer "
        # scheme or any surrounding whitespace.
        self.use_claims()
        firebase_auth.require_firebase_claims("Bearer raw-id-token-123")
        self.assertEqual(self.admin.auth.calls[-1]["token"], "raw-id-token-123")

    def test_valid_token_returns_verified_identity(self) -> None:
        self.use_claims()
        identity = firebase_auth.require_firebase_claims("Bearer good-token")
        self.assertEqual(identity["uid"], "user-a")
        self.assertEqual(identity["displayName"], "User A")
        self.assertEqual(identity["email"], "a@example.com")

    def test_invalid_signature_is_rejected(self) -> None:
        self.fail_verification(InvalidIdTokenError("bad signature"))
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer tampered")
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "INVALID_TOKEN")

    def test_expired_token_is_rejected(self) -> None:
        self.fail_verification(ExpiredIdTokenError("expired"))
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer stale")
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "TOKEN_EXPIRED")

    def test_revoked_token_is_rejected(self) -> None:
        self.fail_verification(RevokedIdTokenError("revoked"))
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer revoked")
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "TOKEN_REVOKED")

    def test_disabled_user_is_rejected(self) -> None:
        self.fail_verification(UserDisabledError("disabled"))
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer disabled")
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "USER_DISABLED")

    def test_malformed_token_is_rejected(self) -> None:
        self.fail_verification(ValueError("not a jwt"))
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer not-a-jwt")
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "INVALID_TOKEN")

    def test_wrong_project_audience_is_rejected(self) -> None:
        self.use_claims(aud="some-other-project")
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer wrong-project")
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "INVALID_AUDIENCE")

    def test_missing_audience_is_rejected(self) -> None:
        self.admin.auth.verifier = lambda token, check_revoked=False: {"uid": "user-a"}
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer no-aud")
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "INVALID_AUDIENCE")

    def test_token_without_subject_is_rejected(self) -> None:
        self.admin.auth.verifier = lambda token, check_revoked=False: {"aud": _PROJECT_ID}
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer no-subject")
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "INVALID_TOKEN")

    def test_revocation_check_is_enabled(self) -> None:
        self.use_claims()
        firebase_auth.require_firebase_claims("Bearer good-token")
        self.assertTrue(self.admin.auth.calls[-1]["check_revoked"])

    def test_unverified_jwt_payload_is_not_trusted(self) -> None:
        # A forged token whose payload claims a UID must not be accepted: the old
        # decode-only implementation would have returned this identity.
        self.fail_verification(InvalidIdTokenError("signature check failed"))
        exc = self.capture_http_error(
            firebase_auth.require_firebase_claims, f"Bearer {_forged_unsigned_jwt()}"
        )
        self.assertEqual(exc.status_code, 401)
        self.assertEqual(exc.detail["code"], "INVALID_TOKEN")

    def test_admin_initialization_failure_fails_closed(self) -> None:
        self.admin.init_error = RuntimeError("cannot initialize")
        self.use_claims()
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer good-token")
        self.assertEqual(exc.status_code, 503)
        self.assertEqual(exc.detail["code"], "AUTH_VERIFICATION_UNAVAILABLE")

    def test_missing_credentials_fail_closed(self) -> None:
        os.environ.pop("FIREBASE_SERVICE_ACCOUNT_JSON", None)
        self.admin.credentials.adc_error = RuntimeError("no application default credentials")
        self.use_claims()
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer good-token")
        self.assertEqual(exc.status_code, 503)
        self.assertEqual(exc.detail["code"], "AUTH_VERIFICATION_UNAVAILABLE")

    def test_missing_project_id_fails_closed_as_unavailable(self) -> None:
        # Reproduces the true cause of the reported "Malformed authentication
        # token." bug: with no project ID resolvable anywhere, the Admin SDK's
        # verifier raises a bare ValueError that used to be mis-mapped to a 401.
        # It must instead fail closed as 503 (a server configuration error).
        os.environ.pop("FIREBASE_PROJECT_ID", None)
        os.environ.pop("FIREBASE_SERVICE_ACCOUNT_JSON", None)
        os.environ.pop("GOOGLE_CLOUD_PROJECT", None)
        os.environ.pop("GCLOUD_PROJECT", None)
        self.use_claims()
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer good-token")
        self.assertEqual(exc.status_code, 503)
        self.assertEqual(exc.detail["code"], "AUTH_VERIFICATION_UNAVAILABLE")
        # The verifier is never reached: this is an app-configuration failure.
        self.assertEqual(self.admin.auth.calls, [])

    def test_project_id_resolves_from_service_account_credential(self) -> None:
        # With no FIREBASE_PROJECT_ID but a service-account key that carries a
        # project_id, verification proceeds normally (no false 503).
        os.environ.pop("FIREBASE_PROJECT_ID", None)
        self.use_claims(aud=_PROJECT_ID)
        identity = firebase_auth.require_firebase_claims("Bearer good-token")
        self.assertEqual(identity["uid"], "user-a")

    def test_credential_loading_error_during_verification_fails_closed(self) -> None:
        # google-auth raises this from *inside* verify_id_token when ADC is
        # missing/invalid; it must map to 503, never an unhandled 500.
        from google.auth.exceptions import DefaultCredentialsError

        self.fail_verification(DefaultCredentialsError("could not load credentials"))
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer good-token")
        self.assertEqual(exc.status_code, 503)
        self.assertEqual(exc.detail["code"], "AUTH_VERIFICATION_UNAVAILABLE")

    def test_invalid_service_account_json_fails_closed(self) -> None:
        os.environ["FIREBASE_SERVICE_ACCOUNT_JSON"] = "{not json"
        exc = self.capture_http_error(firebase_auth.require_firebase_claims, "Bearer good-token")
        self.assertEqual(exc.status_code, 503)
        self.assertEqual(exc.detail["code"], "AUTH_VERIFICATION_UNAVAILABLE")

    def test_admin_app_is_initialized_once(self) -> None:
        self.use_claims()
        firebase_auth.require_firebase_claims("Bearer one")
        firebase_auth.require_firebase_claims("Bearer two")
        self.assertEqual(len(self.admin.init_calls), 1)


# ===========================================================================
# 2. Route-level protection
# ===========================================================================


class ProtectedRouteTests(_AuthFixtureCase):
    def test_route_requires_bearer_token(self) -> None:
        response = self.client.get("/premium/entitlement")
        self.assertEqual(response.status_code, 401)

    def test_route_rejects_invalid_token(self) -> None:
        self.fail_verification(InvalidIdTokenError("bad signature"))
        response = self.client.get(
            "/premium/entitlement", headers={"Authorization": "Bearer tampered"}
        )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["detail"]["code"], "INVALID_TOKEN")

    def test_route_fails_closed_when_verification_unavailable(self) -> None:
        self.admin.init_error = RuntimeError("boom")
        self.use_claims()
        response = self.client.get(
            "/premium/entitlement", headers={"Authorization": "Bearer good-token"}
        )
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"]["code"], "AUTH_VERIFICATION_UNAVAILABLE")

    def test_public_health_endpoint_stays_open(self) -> None:
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)

    def test_body_uid_is_ignored_for_payment_order(self) -> None:
        self.enable_payment_env()
        self.use_claims(uid="real-user", sub="real-user")
        captured: dict[str, str] = {}
        original = premium_payment_service.create_premium_order

        def fake_create(*, uid: str, return_url=None, idempotency_key=None) -> dict:  # noqa: ANN001
            captured["uid"] = uid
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

        premium_payment_service.create_premium_order = fake_create  # type: ignore[assignment]
        try:
            response = self.client.post(
                "/premium/payments/orders",
                headers={"Authorization": "Bearer good-token"},
                json={"uid": "victim", "amountPaise": 1},
            )
        finally:
            premium_payment_service.create_premium_order = original  # type: ignore[assignment]

        self.assertEqual(response.status_code, 201)
        self.assertEqual(captured["uid"], "real-user")

    def test_payment_order_forwards_raw_id_token_to_the_sdk(self) -> None:
        # The payment-order route uses the same shared auth dependency and the
        # Admin SDK receives only the raw token, never the "Bearer " header value.
        self.enable_payment_env()
        self.use_claims(uid="real-user", sub="real-user")
        original = premium_payment_service.create_premium_order

        def fake_create(*, uid: str, return_url=None, idempotency_key=None) -> dict:  # noqa: ANN001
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

        premium_payment_service.create_premium_order = fake_create  # type: ignore[assignment]
        try:
            response = self.client.post(
                "/premium/payments/orders",
                headers={"Authorization": "Bearer raw-id-token-123"},
            )
        finally:
            premium_payment_service.create_premium_order = original  # type: ignore[assignment]

        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.admin.auth.calls[-1]["token"], "raw-id-token-123")
        self.assertTrue(self.admin.auth.calls[-1]["check_revoked"])

    def test_cross_user_payment_status_is_not_found(self) -> None:
        self.use_claims(uid="user-b", sub="user-b")
        original = premium_payment_service.read_payment

        def fake_read(uid: str, order_id: str):  # noqa: ANN201
            if uid == "user-a" and order_id == "ORDER-A":
                return {
                    "orderId": "ORDER-A",
                    "status": "OBSERVED_SUCCESS",
                    "amountPaise": 10000,
                    "currency": "INR",
                    "provider": "youpi_pg",
                }
            return None

        premium_payment_service.read_payment = fake_read  # type: ignore[assignment]
        try:
            stolen = self.client.get(
                "/premium/payments/ORDER-A", headers={"Authorization": "Bearer good-token"}
            )
            own = self.client.get(
                "/premium/payments/ORDER-A", headers={"Authorization": "Bearer good-token"}
            )
        finally:
            premium_payment_service.read_payment = original  # type: ignore[assignment]

        # The caller only ever sees their own (nonexistent) order, never user-a's.
        self.assertEqual(stolen.status_code, 404)
        self.assertEqual(own.status_code, 404)

    def test_owner_can_read_their_own_payment_status(self) -> None:
        self.use_claims(uid="user-a", sub="user-a")
        original = premium_payment_service.read_payment

        def fake_read(uid: str, order_id: str):  # noqa: ANN201
            if uid == "user-a" and order_id == "ORDER-A":
                return {
                    "orderId": "ORDER-A",
                    "status": "OBSERVED_SUCCESS",
                    "amountPaise": 10000,
                    "currency": "INR",
                    "provider": "youpi_pg",
                }
            return None

        premium_payment_service.read_payment = fake_read  # type: ignore[assignment]
        try:
            response = self.client.get(
                "/premium/payments/ORDER-A", headers={"Authorization": "Bearer good-token"}
            )
        finally:
            premium_payment_service.read_payment = original  # type: ignore[assignment]

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["payment"]["orderId"], "ORDER-A")

    def test_unverified_password_user_is_blocked_with_403_email_not_verified(self) -> None:
        self.use_claims(
            uid="pw-unverified",
            sub="pw-unverified",
            email="unverified@example.com",
            email_verified=False,
            firebase={"sign_in_provider": "password"},
        )
        res = self.client.get(
            "/premium/entitlement", headers={"Authorization": "Bearer good-token"}
        )
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.json()["detail"]["code"], "EMAIL_NOT_VERIFIED")

        admin_access = self.client.get(
            "/premium/admin/access", headers={"Authorization": "Bearer good-token"}
        )
        self.assertEqual(admin_access.status_code, 200)
        self.assertFalse(admin_access.json()["isAdmin"])

    def test_verified_password_and_max_verified_google_users_pass_boundary(self) -> None:
        self.use_claims(
            uid="pw-verified",
            sub="pw-verified",
            email="verified@example.com",
            email_verified=True,
            firebase={"sign_in_provider": "password"},
        )
        identity = firebase_auth.require_firebase_claims("Bearer good-token")
        self.assertEqual(identity["uid"], "pw-verified")

        self.use_claims(
            uid="google-user",
            sub="google-user",
            email="google@example.com",
            email_verified=True,
            max_email_verified=True,
            max_verified_email="google@example.com",
            firebase={"sign_in_provider": "google.com"},
        )
        google_identity = firebase_auth.require_firebase_claims("Bearer good-token")
        self.assertEqual(google_identity["uid"], "google-user")


if __name__ == "__main__":
    unittest.main()
