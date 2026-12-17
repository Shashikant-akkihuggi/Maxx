"""Load local-development environment variables for the MAX backend.

The FastAPI backend reads **all** of its configuration from the process
environment (see ``.env.example``). For local development the project keeps a
repository-root ``.env`` / ``.env.local`` (created from ``.env.example``). Vite
loads those same files for the frontend, but uvicorn does **not** load them for
the backend — so this module bridges that gap. It is invoked once during
application startup (see ``api.main._lifespan``).

Security guarantees:
- **The process environment always wins.** A variable that is already set — by
  the shell, CI, Docker or a test fixture — is never overwritten.
- **Only ``KEY=VALUE`` lines are read.** Comments (``#``), blank lines and lines
  without ``=`` are ignored; a matching pair of surrounding quotes is stripped.
- **Values are never logged.** Only the file paths that contributed variables.
- Server-only secrets (``YOU_PI_PG_*``, ``FIREBASE_*``) placed in these files are
  never exposed to the browser: Vite injects only ``VITE_``-prefixed variables
  into client code.

File precedence (highest first); a higher-precedence file overrides a lower one,
and the real process environment overrides all of them:

1. ``backend/.env.local``
2. ``backend/.env``
3. ``<repo-root>/.env.local``
4. ``<repo-root>/.env``

All four are git-ignored (``.env`` / ``.env.*``), so secrets are never committed.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

logger = logging.getLogger("max.config")

_BACKEND_DIR = Path(__file__).resolve().parents[1]
_REPO_ROOT = _BACKEND_DIR.parent

# Highest precedence first.
_ENV_FILE_CANDIDATES: tuple[Path, ...] = (
    _BACKEND_DIR / ".env.local",
    _BACKEND_DIR / ".env",
    _REPO_ROOT / ".env.local",
    _REPO_ROOT / ".env",
)


def _parse_env_file(path: Path) -> dict[str, str]:
    """Parse a dotenv-style file into a mapping (never raises on bad input)."""
    if not path.is_file():
        return {}
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return {}

    values: dict[str, str] = {}
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export ") :].lstrip()
        if "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        if not key:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        values[key] = value
    return values


def load_local_env() -> list[Path]:
    """Apply local ``.env`` files to the process environment (once, at startup).

    Returns the paths that contributed at least one variable, ordered by
    precedence (highest first). Existing environment variables are never
    overwritten, so callers keep full control through the real environment.
    """
    merged: dict[str, str] = {}
    loaded: list[Path] = []
    for path in _ENV_FILE_CANDIDATES:  # highest precedence first
        values = _parse_env_file(path)
        if not values:
            continue
        loaded.append(path)
        for key, value in values.items():
            merged.setdefault(key, value)  # first (highest-precedence) wins

    applied = [key for key in merged if key not in os.environ]
    for key in applied:
        os.environ[key] = merged[key]

    if loaded:
        # Log the paths and a count only — never the variable names or values.
        logger.info(
            "Loaded local env from %s (%d new variable(s) applied).",
            ", ".join(str(path) for path in loaded),
            len(applied),
        )
    return loaded
