"""Operator CLI to explicitly grant or revoke MAX admin authorization for a Firebase UID.

Never embeds hardcoded admin credentials. Assigns admin via both Firebase Auth
custom claims (`admin: True`) and the server-only Firestore `admins/{uid}` doc.

Usage:
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\assign_admin.py --uid <FIREBASE_UID>
    backend\\.venv\\Scripts\\python.exe backend\\scripts\\assign_admin.py --uid <FIREBASE_UID> --revoke
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

_BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from authentication.firebase_auth import ADMINS_COLLECTION, get_firebase_admin_app  # noqa: E402
from services import local_env  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Assign or revoke MAX admin role for a Firebase UID.")
    parser.add_argument("--uid", required=True, help="Target Firebase user UID")
    parser.add_argument("--revoke", action="store_true", help="Revoke admin access instead of granting")
    args = parser.parse_args()

    uid = args.uid.strip()
    if not uid:
        raise SystemExit("A non-empty --uid is required.")

    local_env.load_local_env()
    app = get_firebase_admin_app()

    from firebase_admin import auth, firestore

    user = auth.get_user(uid, app=app)
    existing_claims = dict(user.custom_claims or {})
    if args.revoke:
        existing_claims.pop("admin", None)
        if existing_claims.get("role") == "admin":
            existing_claims.pop("role", None)
        auth.set_custom_user_claims(uid, existing_claims or None, app=app)
        firestore.client(app=app).collection(ADMINS_COLLECTION).document(uid).set(
            {"uid": uid, "active": False, "updatedAt": firestore.SERVER_TIMESTAMP},
            merge=True,
        )
        print(f"Revoked MAX admin access for uid={uid}")
    else:
        existing_claims["admin"] = True
        auth.set_custom_user_claims(uid, existing_claims, app=app)
        firestore.client(app=app).collection(ADMINS_COLLECTION).document(uid).set(
            {"uid": uid, "active": True, "updatedAt": firestore.SERVER_TIMESTAMP},
            merge=True,
        )
        print(f"Granted MAX admin access for uid={uid}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

