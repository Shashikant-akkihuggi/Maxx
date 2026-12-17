"""Vercel / ASGI entrypoint delegating to ``api.main:app``."""

from api.main import app

__all__ = ["app"]

