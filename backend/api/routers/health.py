"""Health probe. Shape mirrors the ``HealthStatus`` contract in @max/contracts."""

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["health"])


class HealthStatus(BaseModel):
    status: str
    version: str


@router.get("/health", response_model=HealthStatus)
def get_health() -> HealthStatus:
    """Liveness probe used by the desktop client and CI smoke checks."""
    return HealthStatus(status="ok", version="0.1.0")
