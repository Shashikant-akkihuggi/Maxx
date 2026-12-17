"""MAX backend API entrypoint.

Thin by design (ARCHITECTURE.md D5 / R1): Firebase token verification and AI
orchestration only — product data lives in the desktop's local store, so there is
no duplicated CRUD surface here.
"""

from contextlib import asynccontextmanager
import logging
import os
import threading

from fastapi import APIRouter, FastAPI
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


def _allowed_origins() -> list[str]:
    origins = list(ALLOWED_ORIGINS)
    extra_raw = os.getenv("MAX_CORS_ORIGINS", "").strip()
    for item in extra_raw.split(","):
        cleaned = item.strip().rstrip("/")
        if cleaned and cleaned not in origins:
            origins.append(cleaned)
    for vercel_env in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
        host = os.getenv(vercel_env, "").strip().removeprefix("https://").removeprefix("http://").rstrip("/")
        if host:
            https_origin = f"https://{host}"
            if https_origin not in origins:
                origins.append(https_origin)
    return origins


_ROUTERS = (
    health.router,
    email_verification.router,
    ai_coach.router,
    advanced_ai.router,
    premium.router,
    premium_payments.router,
    admin_payments.router,
    voice.router,
)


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

    skip_warmup = (
        os.getenv("MAX_SKIP_VOICE_WARMUP", "").strip() == "1"
        or os.getenv("VERCEL", "").strip() == "1"
        or bool(os.getenv("AI_ENGINE_URL", "").strip())
    )
    if not skip_warmup:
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
        allow_origins=_allowed_origins(),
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
    api_router = APIRouter(prefix="/api")
    for subrouter in _ROUTERS:
        app.include_router(subrouter)
        api_router.include_router(subrouter)
    app.include_router(api_router)
    return app


app = create_app()
