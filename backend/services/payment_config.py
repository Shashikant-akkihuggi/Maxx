"""Secure, **backend-only** configuration for the YouPI-PG payment integration.

Every value is read from server-side environment variables. None of these values
is ever exposed to React, browser JavaScript, ``localStorage`` or any ``VITE_*``
frontend variable. The integration is **disabled by default**: it becomes active
only when an operator both enables it (``YOU_PI_PG_ENABLED=true``) and supplies a
complete set of credentials.

See ARCHITECTURE.md §11 and the YouPI-PG merchant integration guide. Stage A
records observed payments for reconciliation only — it never activates Premium.
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from typing import Any

logger = logging.getLogger("max.config")

_ENV_BASE_URL = "YOU_PI_PG_BASE_URL"
_ENV_MERCHANT_ID = "YOU_PI_PG_MERCHANT_ID"
_ENV_MERCHANT_API_KEY = "YOU_PI_PG_MERCHANT_API_KEY"
_ENV_WEBHOOK_SECRET = "YOU_PI_PG_WEBHOOK_SECRET"
_ENV_WEBHOOK_URL = "YOU_PI_PG_WEBHOOK_URL"
_ENV_ENABLED = "YOU_PI_PG_ENABLED"

_TRUTHY = {"1", "true", "yes", "on"}

# Where a user is returned after checkout. Only origins on this allow-list are
# accepted, so the client can never choose an arbitrary redirect target. Mirrors
# the API CORS allow-list in ``api/main.py``.
_DEFAULT_ALLOWED_RETURN_ORIGINS = (
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "tauri://localhost",
    "http://tauri.localhost",
)

# The public website mounts the workspace (which hosts the Premium page) at /app.
_RETURN_PATH = "/app"


@dataclass(frozen=True)
class YouPiPgConfig:
    """Immutable snapshot of the YouPI-PG settings for one call."""

    base_url: str
    merchant_id: str
    merchant_api_key: str
    webhook_secret: str
    webhook_url: str
    enabled: bool

    @property
    def create_payment_url(self) -> str:
        return f"{self.base_url.rstrip('/')}/api/v1/payments"

    def payment_status_url(self, payment_id: str) -> str:
        return f"{self.base_url.rstrip('/')}/api/v1/payments/{payment_id}"


def load_youpi_pg_config() -> YouPiPgConfig:
    """Read the YouPI-PG configuration from the environment (never from a client)."""
    return YouPiPgConfig(
        base_url=os.getenv(_ENV_BASE_URL, "").strip(),
        merchant_id=os.getenv(_ENV_MERCHANT_ID, "").strip(),
        merchant_api_key=os.getenv(_ENV_MERCHANT_API_KEY, "").strip(),
        webhook_secret=os.getenv(_ENV_WEBHOOK_SECRET, "").strip(),
        webhook_url=os.getenv(_ENV_WEBHOOK_URL, "").strip(),
        enabled=os.getenv(_ENV_ENABLED, "").strip().lower() in _TRUTHY,
    )


def missing_payment_config(config: YouPiPgConfig | None = None) -> list[str]:
    """Names (never values) of required settings that are absent, for safe diagnostics."""
    cfg = config or load_youpi_pg_config()
    missing: list[str] = []
    if not cfg.base_url:
        missing.append(_ENV_BASE_URL)
    if not cfg.merchant_id:
        missing.append(_ENV_MERCHANT_ID)
    if not cfg.merchant_api_key:
        missing.append(_ENV_MERCHANT_API_KEY)
    if not cfg.webhook_secret:
        missing.append(_ENV_WEBHOOK_SECRET)
    return missing


def is_payment_integration_enabled() -> bool:
    """True only when the operator enabled the integration AND it is fully configured."""
    config = load_youpi_pg_config()
    return config.enabled and not missing_payment_config(config)


def payment_startup_diagnostic() -> dict[str, Any]:
    """Secret-free snapshot of whether Premium checkout can be enabled.

    Reports the operator enable flag, whether checkout is actually ready, and the
    **names** (never the values) of any missing required settings. Safe to log.
    """
    config = load_youpi_pg_config()
    missing = missing_payment_config(config)
    return {
        "enabled": config.enabled,
        "checkout_ready": config.enabled and not missing,
        "missing": missing,
    }


def log_checkout_startup_status(log: logging.Logger | None = None) -> None:
    """Emit a clear, secret-free startup line describing checkout readiness.

    Names of missing settings are printed; values (merchant API key, webhook
    secret, URLs) are never logged.
    """
    target = log or logger
    diagnostic = payment_startup_diagnostic()
    missing = diagnostic["missing"]
    assert isinstance(missing, list)
    missing_text = ", ".join(missing) if missing else "none"

    if diagnostic["checkout_ready"]:
        target.info("Premium checkout is ENABLED (YouPI-PG is fully configured).")
    elif diagnostic["enabled"]:
        target.warning(
            "Premium checkout is DISABLED: YOU_PI_PG_ENABLED=true but required "
            "configuration is missing: %s",
            missing_text,
        )
    else:
        target.info(
            "Premium checkout is DISABLED (set YOU_PI_PG_ENABLED=true to enable). "
            "Missing required configuration: %s",
            missing_text,
        )


def allowed_return_origins() -> tuple[str, ...]:
    """Return-origin allow-list (operator-overridable, dev origins by default)."""
    raw = os.getenv("MAX_ALLOWED_RETURN_ORIGINS", "").strip()
    if raw:
        return tuple(origin.strip() for origin in raw.split(",") if origin.strip())
    return _DEFAULT_ALLOWED_RETURN_ORIGINS


def resolve_return_url(origin: str | None) -> str | None:
    """Map a validated browser ``Origin`` to the MAX return URL, else ``None``.

    The client cannot choose where it is returned to: only origins on the
    allow-list are accepted, preventing open-redirect abuse.
    """
    if not origin:
        return None
    candidate = origin.strip().rstrip("/")
    for allowed in allowed_return_origins():
        if candidate == allowed.rstrip("/"):
            return f"{candidate}{_RETURN_PATH}"
    return None
