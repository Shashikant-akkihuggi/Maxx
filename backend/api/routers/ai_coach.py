"""AI Productivity Coach API endpoints mirroring `@max/contracts`."""

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from authentication.firebase_auth import require_firebase_claims, require_firebase_user
from services.ai_coach_service import (
    confirm_ai_action_execution,
    get_ai_model_status,
    run_ai_coach_analysis,
)

router = APIRouter(prefix="/ai-coach", tags=["ai-coach"])


class TaskSnapshotItem(BaseModel):
    id: str
    title: str
    description: str = ""
    status: str
    priority: str
    category: str = ""
    tags: list[str] = Field(default_factory=list)
    dueDate: str | None = None
    dueTime: str | None = None
    goalId: str | None = None


class GoalSnapshotItem(BaseModel):
    id: str
    title: str
    description: str = ""
    status: str
    priority: str
    category: str = ""
    progressPercent: int = Field(ge=0, le=100)
    targetDate: str | None = None
    milestoneCount: int = 0
    completedMilestoneCount: int = 0


class HabitSnapshotItem(BaseModel):
    id: str
    title: str
    category: str = ""
    frequency: str
    status: str
    dailyTarget: int = 1
    todayCount: int = 0
    completedToday: bool = False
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
    taskTitle: str = ""
    notes: str = ""


class CalendarEventSnapshotItem(BaseModel):
    id: str
    title: str
    description: str = ""
    date: str
    endDate: str | None = None
    allDay: bool = True
    startTime: str | None = None
    endTime: str | None = None
    linkedTaskId: str | None = None
    linkedGoalId: str | None = None


class CoachSnapshotPayload(BaseModel):
    tasks: list[TaskSnapshotItem] = Field(default_factory=list)
    goals: list[GoalSnapshotItem] = Field(default_factory=list)
    habits: list[HabitSnapshotItem] = Field(default_factory=list)
    focusSessions: list[FocusSnapshotItem] = Field(default_factory=list)
    calendarEvents: list[CalendarEventSnapshotItem] = Field(default_factory=list)


class AiCoachHistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str
    intent: str | None = None
    referencedTaskIds: list[str] = Field(default_factory=list)
    referencedGoalIds: list[str] = Field(default_factory=list)
    referencedHabitIds: list[str] = Field(default_factory=list)
    referencedEventIds: list[str] = Field(default_factory=list)


class UserProfileContextPayload(BaseModel):
    uid: str
    displayName: str | None = None
    email: str | None = None


class WorkspaceContextPayload(BaseModel):
    workspaceId: str = Field(min_length=1, max_length=128)
    workspaceName: str = Field(min_length=1, max_length=128)
    workspaceKind: Literal["prebuilt", "custom"] = "prebuilt"
    selectedProfiles: list[str] = Field(default_factory=list, max_length=8)
    enabledModules: list[str] = Field(default_factory=list, max_length=64)


class AiCoachOrchestrationRequest(BaseModel):
    workspaceId: str
    workspaceContext: WorkspaceContextPayload | None = None
    conversationId: str | None = None
    prompt: str = Field(min_length=1, max_length=1200)
    todayIso: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    inputLanguage: Literal["auto", "en", "hi", "kn"] | None = None
    responseLanguage: Literal["same", "en", "hi", "kn"] | None = None
    speechUncertain: bool = False
    interactionMode: Literal["text", "voice"] = "text"
    userProfile: UserProfileContextPayload | None = None
    history: list[AiCoachHistoryMessage] = Field(default_factory=list)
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


class AiCoachPlannedAction(BaseModel):
    tool: str
    summary: str
    params: dict[str, Any] = Field(default_factory=dict)


class AiCoachOrchestrationResponse(BaseModel):
    status: Literal["ok", "model_unavailable", "needs_clarification", "action_ready"]
    generatedWithAi: bool
    model: str
    unavailableReason: str | None = None
    observed: AiCoachObservedSummary
    aiGuidance: str
    suggestedPriorities: list[str]
    intent: str | None = None
    clarificationQuestion: str | None = None
    plannedActions: list[AiCoachPlannedAction] = Field(default_factory=list)
    referencedEntityIds: dict[str, list[str]] = Field(default_factory=dict)
    showObservedSnapshot: bool = True
    responseLanguage: Literal["en", "hi", "kn"] | None = None


class AiCoachExecutedActionResult(BaseModel):
    tool: str
    status: Literal["succeeded", "failed"]
    summary: str
    recordId: str | None = None
    error: str | None = None


class AiCoachExecutionFeedbackRequest(BaseModel):
    workspaceId: str
    prompt: str = Field(min_length=1, max_length=1200)
    todayIso: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    inputLanguage: Literal["auto", "en", "hi", "kn"] | None = None
    responseLanguage: Literal["same", "en", "hi", "kn"] | None = None
    interactionMode: Literal["text", "voice"] = "text"
    executedActions: list[AiCoachExecutedActionResult] = Field(default_factory=list)


class AiCoachExecutionFeedbackResponse(BaseModel):
    generatedWithAi: bool
    model: str
    aiGuidance: str
    responseLanguage: Literal["en", "hi", "kn"] | None = None


@router.get("/status", response_model=AiCoachModelStatus)
def get_coach_status() -> dict[str, object]:
    """Report real local Ollama + configured model readiness."""
    return get_ai_model_status()


@router.post("/analyze", response_model=AiCoachOrchestrationResponse)
def analyze_productivity(
    payload: AiCoachOrchestrationRequest,
    auth_claims: dict[str, Any] = Depends(require_firebase_claims),
) -> dict[str, object]:
    """Run intent routing, grounded retrieval/actions, and Ollama coaching for the user."""
    token_uid = str(auth_claims["uid"])
    if payload.userProfile is not None and payload.userProfile.uid != token_uid:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": "Cannot access or submit another user's profile.",
            },
        )

    if payload.userProfile is not None:
        raw_name = payload.userProfile.displayName
        display_name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
        raw_email = payload.userProfile.email or auth_claims.get("email")
        email = raw_email.strip() if isinstance(raw_email, str) and raw_email.strip() else None
    else:
        display_name = auth_claims.get("displayName")
        email = auth_claims.get("email")

    user_context = {
        "uid": token_uid,
        "displayName": display_name,
        "email": email,
    }

    workspace_context = (
        payload.workspaceContext.model_dump()
        if payload.workspaceContext is not None
        else {"workspaceId": payload.workspaceId}
    )

    return run_ai_coach_analysis(
        prompt=payload.prompt,
        snapshot=payload.snapshot.model_dump(),
        today_iso=payload.todayIso,
        history=[item.model_dump() for item in payload.history],
        user_context=user_context,
        workspace_context=workspace_context,
        input_language=payload.inputLanguage,
        response_language=payload.responseLanguage,
        speech_uncertain=payload.speechUncertain,
        interaction_mode=payload.interactionMode,
    )


@router.post("/confirm", response_model=AiCoachExecutionFeedbackResponse)
def confirm_executed_actions(
    payload: AiCoachExecutionFeedbackRequest,
    _uid: str = Depends(require_firebase_user),
) -> dict[str, object]:
    """Receive real Firestore execution results and return verified AI confirmation."""
    return confirm_ai_action_execution(
        prompt=payload.prompt,
        executed_actions=[item.model_dump() for item in payload.executedActions],
        today_iso=payload.todayIso,
        input_language=payload.inputLanguage,
        response_language=payload.responseLanguage,
        interaction_mode=payload.interactionMode,
    )
