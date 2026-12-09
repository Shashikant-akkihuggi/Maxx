"""MAX backend API entrypoint.

Thin by design (ARCHITECTURE.md D5 / R1): Firebase token verification and AI
orchestration only — product data lives in the desktop's local store, so there is
no duplicated CRUD surface here.
"""

from fastapi import FastAPI

from api.routers import health

API_VERSION = "0.1.0"


def create_app() -> FastAPI:
    """Build and configure the FastAPI application."""
    app = FastAPI(title="MAX API", version=API_VERSION)
    app.include_router(health.router)
    return app


app = create_app()
