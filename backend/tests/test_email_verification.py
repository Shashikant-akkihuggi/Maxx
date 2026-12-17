"""Security & workflow tests for MAX universal email verification (Email/Password + Google)."""

from __future__ import annotations

import sys
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]
_BACKEND_DIR = _REPO_ROOT / "backend"
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402

from api.main import app  # noqa: E402
from services import email_verification_service  # noqa: E402
from tests.test_firebase_auth import _AuthFixtureCase  # noqa: E402


class _InMemorySnap:
    def __init__(self, data: dict | None) -> None:
        self._data = data

    @property
    def exists(self) -> bool:
        return self._data is not None

    def to_dict(self) -> dict | None:
        return dict(self._data) if self._data is not None else None


class _InMemoryDocRef:
    def __init__(self, store: dict[str, dict], path: str) -> None:
        self._store = store
        self._path = path

    def collection(self, name: str) -> _InMemoryCollectionRef:
        return _InMemoryCollectionRef(self._store, f"{self._path}/{name}")

    def get(self, transaction=None) -> _InMemorySnap:  # noqa: ANN001
        _ = transaction
        return _InMemorySnap(self._store.get(self._path))

    def set(self, data: dict, merge: bool = False) -> None:
        if merge and self._path in self._store:
            merged = dict(self._store[self._path])
            merged.update(data)
            self._store[self._path] = merged
        else:
            self._store[self._path] = dict(data)

    def update(self, data: dict) -> None:
        existing = self._store.get(self._path)
        if existing is None:
            raise KeyError(f"Document does not exist: {self._path}")
        merged = dict(existing)
        merged.update(data)
        self._store[self._path] = merged

    def delete(self) -> None:
        self._store.pop(self._path, None)


class _InMemoryCollectionRef:
    def __init__(self, store: dict[str, dict], prefix: str) -> None:
        self._store = store
        self._prefix = prefix

    def document(self, doc_id: str) -> _InMemoryDocRef:
        return _InMemoryDocRef(self._store, f"{self._prefix}/{doc_id}")


class _InMemoryTxn:
    def get(self, ref: _InMemoryDocRef) -> _InMemorySnap:
        return ref.get()

    def set(self, ref: _InMemoryDocRef, data: dict, merge: bool = False) -> None:
        ref.set(data, merge=merge)

    def update(self, ref: _InMemoryDocRef, data: dict) -> None:
        ref.update(data)


class _InMemoryDb:
    def __init__(self) -> None:
        self.docs: dict[str, dict] = {}

    def collection(self, name: str) -> _InMemoryCollectionRef:
        return _InMemoryCollectionRef(self.docs, name)

    def transaction(self) -> _InMemoryTxn:
        return _InMemoryTxn()


class UniversalEmailVerificationTests(_AuthFixtureCase):
    def setUp(self) -> None:
        super().setUp()
        self.db = _InMemoryDb()
        self.sent_emails: list[tuple[str, str]] = []
        self._orig_db_fn = email_verification_service._firestore_client
        self._orig_oob_fn = email_verification_service._dispatch_firebase_oob_verification_email
        self._orig_smtp_fn = email_verification_service._dispatch_smtp_verification_email
        email_verification_service._firestore_client = lambda: self.db  # type: ignore[assignment]
        email_verification_service._dispatch_smtp_verification_email = lambda r, u: False  # type: ignore[assignment]

        def fake_oob(raw_id_token: str, continue_url: str) -> None:
            _ = raw_id_token
            self.sent_emails.append(("firebase_oob", continue_url))

        email_verification_service._dispatch_firebase_oob_verification_email = fake_oob  # type: ignore[assignment]
        self.client = TestClient(app)

    def tearDown(self) -> None:
        email_verification_service._firestore_client = self._orig_db_fn
        email_verification_service._dispatch_firebase_oob_verification_email = self._orig_oob_fn
        email_verification_service._dispatch_smtp_verification_email = self._orig_smtp_fn
        super().tearDown()

    def _extract_last_token(self) -> str:
        self.assertGreater(len(self.sent_emails), 0)
        url = self.sent_emails[-1][1]
        self.assertIn("maxToken=", url)
        return url.split("maxToken=", 1)[1].split("&", 1)[0]

    def test_google_user_blocked_until_max_token_verified_and_raw_token_never_stored(self) -> None:
        self.use_claims(
            uid="google-uid-1",
            sub="google-uid-1",
            email="google.user@example.com",
            email_verified=True,
            firebase={"sign_in_provider": "google.com"},
        )
        headers = {"Authorization": "Bearer google-token-1"}

        # 1. Google's email_verified=True alone does NOT grant MAX access.
        status_res = self.client.get("/auth/verification/status", headers=headers)
        self.assertEqual(status_res.status_code, 200)
        self.assertFalse(status_res.json()["verified"])

        # Protected endpoints reject unverified Google account with 403 EMAIL_NOT_VERIFIED.
        for path in ("/premium/entitlement", "/premium/payments"):
            blocked = self.client.get(path, headers=headers)
            self.assertEqual(blocked.status_code, 403, msg=f"{path}: {blocked.text}")
            self.assertEqual(blocked.json()["detail"]["code"], "EMAIL_NOT_VERIFIED")

        admin_check = self.client.get("/premium/admin/access", headers=headers)
        self.assertEqual(admin_check.status_code, 200)
        self.assertFalse(admin_check.json()["isAdmin"])

        # 2. Send MAX verification email; verify raw token is NOT in API response or Firestore doc.
        send_res = self.client.post(
            "/auth/verification/send",
            headers=headers,
            json={"continueOrigin": "http://127.0.0.1:5173"},
        )
        self.assertEqual(send_res.status_code, 200)
        self.assertTrue(send_res.json()["sent"])
        self.assertNotIn("token", send_res.json())
        self.assertTrue(self.sent_emails[-1][1].startswith("http://localhost:5173/verify-email?maxToken="))

        raw_token = self._extract_last_token()
        token_hash = email_verification_service.hash_verification_token(raw_token)
        stored_token_doc = self.db.docs[f"email-verification-tokens/{token_hash}"]
        self.assertEqual(stored_token_doc["tokenHash"], token_hash)
        self.assertNotIn(raw_token, repr(stored_token_doc))
        self.assertFalse(stored_token_doc["consumed"])

        # 3. Rate limit blocks immediate resend (< 60s).
        rate_limited = self.client.post("/auth/verification/send", headers=headers, json={})
        self.assertEqual(rate_limited.status_code, 429)
        self.assertEqual(rate_limited.json()["detail"]["code"], "RATE_LIMITED")

        # 4. Confirm token consumes it atomically and unlocks backend access.
        confirm_res = self.client.post(
            "/auth/verification/confirm",
            headers=headers,
            json={"token": raw_token},
        )
        self.assertEqual(confirm_res.status_code, 200)
        self.assertTrue(confirm_res.json()["verified"])
        self.assertTrue(self.db.docs[f"email-verification-tokens/{token_hash}"]["consumed"])

        status_after = self.client.get("/auth/verification/status", headers=headers)
        self.assertEqual(status_after.status_code, 200)
        self.assertTrue(status_after.json()["verified"])

        # 5. Replay attempt with the same token is rejected with 409 TOKEN_ALREADY_USED.
        replay = self.client.post(
            "/auth/verification/confirm",
            headers=headers,
            json={"token": raw_token},
        )
        self.assertEqual(replay.status_code, 409)
        self.assertEqual(replay.json()["detail"]["code"], "TOKEN_ALREADY_USED")

        # 6. Email change on Google account immediately invalidates prior verification.
        self.use_claims(
            uid="google-uid-1",
            sub="google-uid-1",
            email="changed.google@example.com",
            email_verified=True,
            firebase={"sign_in_provider": "google.com"},
        )
        status_changed = self.client.get("/auth/verification/status", headers=headers)
        self.assertFalse(status_changed.json()["verified"])
        self.assertTrue(status_changed.json()["emailChanged"])
        blocked_after_change = self.client.get("/premium/entitlement", headers=headers)
        self.assertEqual(blocked_after_change.status_code, 403)
        self.assertEqual(blocked_after_change.json()["detail"]["code"], "EMAIL_NOT_VERIFIED")

    def test_cross_user_token_expired_token_and_email_mismatch_are_rejected(self) -> None:
        self.use_claims(
            uid="user-a",
            sub="user-a",
            email="a@example.com",
            email_verified=True,
            firebase={"sign_in_provider": "google.com"},
        )
        send_res = self.client.post(
            "/auth/verification/send",
            headers={"Authorization": "Bearer token-a"},
            json={},
        )
        self.assertEqual(send_res.status_code, 200)
        raw_token = self._extract_last_token()

        # User B trying to consume User A's token -> 403 TOKEN_UID_MISMATCH
        self.use_claims(
            uid="user-b",
            sub="user-b",
            email="a@example.com",
            email_verified=True,
            firebase={"sign_in_provider": "google.com"},
        )
        uid_mismatch = self.client.post(
            "/auth/verification/confirm",
            headers={"Authorization": "Bearer token-b"},
            json={"token": raw_token},
        )
        self.assertEqual(uid_mismatch.status_code, 403)
        self.assertEqual(uid_mismatch.json()["detail"]["code"], "TOKEN_UID_MISMATCH")

        # User A's email changed before confirmation -> 400 TOKEN_EMAIL_MISMATCH
        self.use_claims(
            uid="user-a",
            sub="user-a",
            email="a-new@example.com",
            email_verified=True,
            firebase={"sign_in_provider": "google.com"},
        )
        email_mismatch = self.client.post(
            "/auth/verification/confirm",
            headers={"Authorization": "Bearer token-a"},
            json={"token": raw_token},
        )
        self.assertEqual(email_mismatch.status_code, 400)
        self.assertEqual(email_mismatch.json()["detail"]["code"], "TOKEN_EMAIL_MISMATCH")

        # Expired token -> 400 TOKEN_EXPIRED
        token_hash = email_verification_service.hash_verification_token(raw_token)
        self.db.docs[f"email-verification-tokens/{token_hash}"]["expiresAt"] = (
            datetime.now(UTC) - timedelta(minutes=5)
        )
        self.use_claims(
            uid="user-a",
            sub="user-a",
            email="a@example.com",
            email_verified=True,
            firebase={"sign_in_provider": "google.com"},
        )
        expired = self.client.post(
            "/auth/verification/confirm",
            headers={"Authorization": "Bearer token-a"},
            json={"token": raw_token},
        )
        self.assertEqual(expired.status_code, 400)
        self.assertEqual(expired.json()["detail"]["code"], "TOKEN_EXPIRED")

    def test_existing_verified_password_and_admin_boundaries(self) -> None:
        # Unverified password account -> blocked from admin & user endpoints
        self.use_claims(
            uid="admin-pw-unverified",
            sub="admin-pw-unverified",
            email="admin@max.local",
            email_verified=False,
            admin=True,
            firebase={"sign_in_provider": "password"},
        )
        admin_blocked = self.client.get(
            "/premium/admin/payments",
            headers={"Authorization": "Bearer t"},
        )
        self.assertEqual(admin_blocked.status_code, 403)
        self.assertEqual(admin_blocked.json()["detail"]["code"], "EMAIL_NOT_VERIFIED")

        # Verified password account -> passes verification check
        self.use_claims(
            uid="pw-verified-existing",
            sub="pw-verified-existing",
            email="verified@max.local",
            email_verified=True,
            firebase={"sign_in_provider": "password"},
        )
        status_pw = self.client.get(
            "/auth/verification/status",
            headers={"Authorization": "Bearer t"},
        )
        self.assertEqual(status_pw.status_code, 200)
        self.assertTrue(status_pw.json()["verified"])


if __name__ == "__main__":
    unittest.main()

