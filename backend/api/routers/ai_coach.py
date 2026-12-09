"""AI Productivity Coach API endpoints mirroring `@max/contracts`."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from authentication.firebase_auth import require_firebase_user
from services.ai_coach_service import get_ai_model_status, run_ai_coach_analysis

router = APIRouter(prefix="/ai-coach", tags=["ai-coach"])


class TaskSnapshotItem(BaseModel):
    id: str
    title: str
    status: str
    priority: str
    category: str = ""
    dueDate: str | None = None
    goalId: str | None = None


class GoalSnapshotItem(BaseModel):
    id: str
    title: str
    status: str
    priority: str
    progressPercent: int = Field(ge=0, le=100)
    targetDate: str | None = None


class HabitSnapshotItem(BaseModel):
    id: str
    title: str
    frequency: str
    status: str
    currentStreak: int = 0
    bestStreak: int = 0
    weeklyRate: int = 0


class FocusSnapshotItem(BaseModel):
    id: str
    mode: str
    status: str
    durationMinutes: int = 0
    date: str
    taskId: str | None = None


class CoachSnapshotPayload(BaseModel):
    tasks: list[TaskSnapshotItem] = Field(default_factory=list)
    goals: list[GoalSnapshotItem] = Field(default_factory=list)
    habits: list[HabitSnapshotItem] = Field(default_factory=list)
    focusSessions: list[FocusSnapshotItem] = Field(default_factory=list)


class AiCoachOrchestrationRequest(BaseModel):
    workspaceId: str
    prompt: str = Field(min_length=1, max_length=1200)
    todayIso: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    snapshot: CoachSnapshotPayload


class AiCoachModelStatus(BaseModel):
    available: bool
    ollamaBaseUrl: str
    configuredModel: str
    installedModels: list[str]
    modelPresent: bool
    reason: str | None = None


class GoalObservedSummary(BaseModel):
    title: str
    status: str
    progressPercent: int
    targetDate: str | None = None


class AiCoachObservedSummary(BaseModel):
    todayIso: str
    totalTasks: int
    completedTasks: int
    pendingTasks: int
    dueTodayTasks: int
    overdueTasks: int
    overdueTaskTitles: list[str]
    dueTodayTaskTitles: list[str]
    activeGoals: int
    completedGoals: int
    goalSummaries: list[GoalObservedSummary]
    activeHabits: int
    habitConsistencyPercent: int
    topHabitStreak: int
    completedFocusSessions: int
    totalFocusMinutes: int
    dailyFocusMinutes: int
    weeklyFocusMinutes: int
    observedPatterns: list[str]


class AiCoachOrchestrationResponse(BaseModel):
    status: Literal["ok", "model_unavailable"]
    generatedWithAi: bool
    model: str
    unavailableReason: str | None = None
    observed: AiCoachObservedSummary
    aiGuidance: str
    suggestedPriorities: list[str]


@router.get("/status", response_model=AiCoachModelStatus)
def get_coach_status() -> dict[str, object]:
    """Report real local Ollama + configured Gemma model readiness."""
    return get_ai_model_status()


@router.post("/analyze", response_model=AiCoachOrchestrationResponse)
def analyze_productivity(
    payload: AiCoachOrchestrationRequest,
    _uid: str = Depends(require_firebase_user),
) -> dict[str, object]:
    """Run grounded analysis + local Ollama coaching for the signed-in user."""
    return run_ai_coach_analysis(
        prompt=payload.prompt,
        snapshot=payload.snapshot.model_dump(),
        today_iso=payload.todayIso,
    )

