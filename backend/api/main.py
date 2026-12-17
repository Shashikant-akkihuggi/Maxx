"""MAX backend API entrypoint.

Thin by design (ARCHITECTURE.md D5 / R1): Firebase token verification and AI
orchestration only — product data lives in the desktop's local store, so there is
no duplicated CRUD surface here.
"""

from contextlib import asynccontextmanager
import logging
import os
import threading

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routers import (
    admin_payments,
    advanced_ai,
    ai_coach,
    email_verification,
    health,
    premium,
    premium_payments,
    voice,
)
from services import local_env, payment_config
from services.voice_service import warmup_local_tts

API_VERSION = "0.2.0"

ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "tauri://localhost",
    "http://tauri.localhost",
]


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    # Load the local .env (repo-root or backend-local) before anything reads
    # configuration, then log a secret-free checkout-readiness line. The real
    # process environment always takes precedence over these files.
    local_env.load_local_env()
    uvicorn_logger = logging.getLogger("uvicorn")
    payment_config.log_checkout_startup_status(
        logging.getLogger("uvicorn.error") if uvicorn_logger.handlers else None
    )

    if os.getenv("MAX_SKIP_VOICE_WARMUP", "").strip() != "1":
        threading.Thread(
            target=warmup_local_tts,
            name="max-tts-warmup",
            daemon=True,
        ).start()
    yield


def create_app() -> FastAPI:
    """Build and configure the FastAPI application."""
    app = FastAPI(title="MAX API", version=API_VERSION, lifespan=_lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=[
            "X-Voice-Language",
            "X-Voice-Id",
            "X-Voice-Provider",
            "X-Audio-Duration-Ms",
            "X-Synthesis-Latency-Ms",
        ],
    )
    app.include_router(health.router)
    app.include_router(email_verification.router)
    app.include_router(ai_coach.router)
    app.include_router(advanced_ai.router)
    app.include_router(premium.router)
    app.include_router(premium_payments.router)
    app.include_router(admin_payments.router)
    app.include_router(voice.router)
    return app


app = create_app()
