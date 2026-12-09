"""MAX backend API entrypoint.

Thin by design (ARCHITECTURE.md D5 / R1): Firebase token verification and AI
orchestration only — product data lives in the desktop's local store, so there is
no duplicated CRUD surface here.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routers import ai_coach, health

API_VERSION = "0.2.0"

ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "tauri://localhost",
    "http://tauri.localhost",
]


def create_app() -> FastAPI:
    """Build and configure the FastAPI application."""
    app = FastAPI(title="MAX API", version=API_VERSION)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(health.router)
    app.include_router(ai_coach.router)
    return app


app = create_app()
