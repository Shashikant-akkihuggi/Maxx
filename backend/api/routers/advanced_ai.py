"""Premium-gated Advanced AI endpoints under `/advanced-ai`."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from authentication.firebase_auth import require_firebase_claims
from services import advanced_ai_service, premium_service

router = APIRouter(prefix="/advanced-ai", tags=["advanced-ai"])


class AdvancedAiAccessResponse(BaseModel):
    hasAccess: bool
    plan: Literal["free", "premium"]
    status: Literal["pending", "active", "expired", "refunded", "revoked"]


class AdvancedAiAnalyzeRequest(BaseModel):
    workspaceId: str = Field(min_length=1, max_length=128)
    todayIso: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    prompt: str | None = Field(default=None, max_length=1200)
    focusGoalId: str | None = Field(default=None, max_length=128)
    saveStrategySnapshot: bool = True
    targetUid: str | None = Field(default=None, max_length=128)


class AdvancedAiStrategyStatusRequest(BaseModel):
    status: Literal["applied", "evaluated"]
    todayIso: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


@router.get("/access", response_model=AdvancedAiAccessResponse)
def get_advanced_ai_access(
    auth_claims: dict[str, Any] = Depends(require_firebase_claims),
) -> dict[str, Any]:
    """Return authoritative Premium access status for Advanced AI."""
    uid = str(auth_claims["uid"])
    try:
        subscription = premium_service.read_user_subscription(uid)
    except premium_service.PremiumStorageUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "PREMIUM_STORAGE_UNAVAILABLE",
                "message": str(exc),
            },
        ) from exc

    return {
        "hasAccess": premium_service.is_active_premium(subscription),
        "plan": subscription["plan"],
        "status": subscription["status"],
    }


@router.post("/analyze")
def analyze_advanced_intelligence(
    payload: AdvancedAiAnalyzeRequest,
    premium_user: dict[str, Any] = Depends(premium_service.require_active_premium_user),
) -> dict[str, Any]:
    """Run deep historical, cross-workspace, planning, predictive, and strategy AI."""
    token_uid = str(premium_user["uid"])
    if payload.targetUid is not None and payload.targetUid.strip() != token_uid:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": "Cannot access another user's productivity data.",
            },
        )

    _ = payload.workspaceId  # Workspace context accepted; analysis spans all workspaces owned by token_uid
    user_context = {
        "uid": token_uid,
        "displayName": premium_user.get("displayName"),
        "email": premium_user.get("email"),
    }

    try:
        return advanced_ai_service.run_advanced_ai_for_user(
            uid=token_uid,
            today_iso=payload.todayIso,
            user_prompt=payload.prompt,
            focus_goal_id=payload.focusGoalId,
            save_strategy_snapshot=payload.saveStrategySnapshot,
            user_context=user_context,
        )
    except premium_service.PremiumStorageUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "PREMIUM_STORAGE_UNAVAILABLE",
                "message": str(exc),
            },
        ) from exc


@router.post("/strategies/{strategy_id}/status")
def update_advanced_strategy_status(
    strategy_id: str,
    payload: AdvancedAiStrategyStatusRequest,
    premium_user: dict[str, Any] = Depends(premium_service.require_active_premium_user),
) -> dict[str, Any]:
    """Mark a personalized AI strategy applied or re-evaluate its effectiveness."""
    token_uid = str(premium_user["uid"])
    try:
        updated = advanced_ai_service.update_strategy_status(
            uid=token_uid,
            strategy_id=strategy_id,
            new_status=payload.status,
            today_iso=payload.todayIso,
        )
    except advanced_ai_service.StrategyNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "STRATEGY_NOT_FOUND",
                "message": str(exc),
            },
        ) from exc
    except premium_service.PremiumStorageUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "PREMIUM_STORAGE_UNAVAILABLE",
                "message": str(exc),
            },
        ) from exc

    return {"strategy": updated}

