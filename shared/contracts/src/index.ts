import type { Workspace } from "@max/types";

/**
 * Contracts that define the boundaries between frontend, backend and AI engine.
 * These shapes are frozen before parallel development (ARCHITECTURE.md §7.2).
 */

/** Sync envelope for every synced record. */
export interface RecordEnvelope {
  id: string;
  workspaceId: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** Authenticated session (frontend <-> backend). */
export interface AuthSession {
  userId: string;
  email: string | null;
  activeWorkspace: Workspace | null;
}

/** AI coach request/response (desktop <-> ai-engine). */
export interface AiCoachRequest {
  workspaceId: string;
  prompt: string;
}

export interface AiCoachResponse {
  text: string;
  model: string;
}

/** Local AI model runtime availability probe (frontend <-> backend <-> ai-engine). */
export interface AiCoachModelStatus {
  available: boolean;
  ollamaBaseUrl: string;
  configuredModel: string;
  installedModels: string[];
  modelPresent: boolean;
  reason: string | null;
}

export interface AiCoachObservedSummary {
  todayIso: string;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  dueTodayTasks: number;
  overdueTasks: number;
  overdueTaskTitles: string[];
  dueTodayTaskTitles: string[];
  activeGoals: number;
  completedGoals: number;
  goalSummaries: Array<{
    title: string;
    status: string;
    progressPercent: number;
    targetDate: string | null;
  }>;
  activeHabits: number;
  habitConsistencyPercent: number;
  topHabitStreak: number;
  completedFocusSessions: number;
  totalFocusMinutes: number;
  dailyFocusMinutes: number;
  weeklyFocusMinutes: number;
  observedPatterns: string[];
}

export type AiCoachIntent =
  | "general_conversation"
  | "identity_question"
  | "max_product_question"
  | "workspace_data_question"
  | "productivity_recommendation"
  | "task_action"
  | "goal_action"
  | "habit_action"
  | "calendar_action"
  | "navigation_action"
  | "focus_question"
  | "ambiguous_or_unsupported";

export type AiCoachActionTool =
  | "create_task"
  | "update_task"
  | "complete_task"
  | "reopen_task"
  | "delete_task"
  | "create_goal"
  | "update_goal"
  | "create_habit"
  | "update_habit"
  | "complete_habit_today"
  | "undo_habit_today"
  | "create_calendar_event"
  | "navigate_to_module";

export interface AiCoachHistoryMessage {
  role: "user" | "assistant";
  content: string;
  intent?: AiCoachIntent;
  referencedTaskIds?: string[];
  referencedGoalIds?: string[];
  referencedHabitIds?: string[];
  referencedEventIds?: string[];
}

export interface AiCoachPlannedAction {
  tool: AiCoachActionTool;
  summary: string;
  params: Record<string, unknown>;
}

export interface AiCoachExecutedActionResult {
  tool: AiCoachActionTool;
  status: "succeeded" | "failed";
  summary: string;
  recordId?: string;
  error?: string;
}

export interface AiCoachUserProfileContext {
  uid: string;
  displayName?: string | null;
  email?: string | null;
}

export interface AiCoachOrchestrationRequest {
  workspaceId: string;
  conversationId?: string;
  prompt: string;
  todayIso: string;
  userProfile?: AiCoachUserProfileContext;
  history?: AiCoachHistoryMessage[];
  snapshot: {
    tasks: Array<{
      id: string;
      title: string;
      description?: string;
      status: string;
      priority: string;
      category: string;
      tags?: string[];
      dueDate: string | null;
      dueTime?: string | null;
      goalId?: string | null;
    }>;
    goals: Array<{
      id: string;
      title: string;
      description?: string;
      status: string;
      priority: string;
      category?: string;
      progressPercent: number;
      targetDate: string | null;
      milestoneCount?: number;
      completedMilestoneCount?: number;
    }>;
    habits: Array<{
      id: string;
      title: string;
      category?: string;
      frequency: string;
      status: string;
      dailyTarget?: number;
      todayCount?: number;
      completedToday?: boolean;
      currentStreak: number;
      bestStreak: number;
      weeklyRate: number;
    }>;
    focusSessions: Array<{
      id: string;
      mode: string;
      status: string;
      durationMinutes: number;
      date: string;
      taskId?: string | null;
      taskTitle?: string;
      notes?: string;
    }>;
    calendarEvents?: Array<{
      id: string;
      title: string;
      description?: string;
      date: string;
      endDate?: string;
      allDay?: boolean;
      startTime?: string | null;
      endTime?: string | null;
      linkedTaskId?: string | null;
      linkedGoalId?: string | null;
    }>;
  };
}

export interface AiCoachOrchestrationResponse {
  status: "ok" | "model_unavailable" | "needs_clarification" | "action_ready";
  generatedWithAi: boolean;
  model: string;
  unavailableReason: string | null;
  observed: AiCoachObservedSummary;
  aiGuidance: string;
  suggestedPriorities: string[];
  intent?: AiCoachIntent;
  clarificationQuestion?: string | null;
  plannedActions?: AiCoachPlannedAction[];
  referencedEntityIds?: {
    tasks?: string[];
    goals?: string[];
    habits?: string[];
    events?: string[];
  };
  showObservedSnapshot?: boolean;
}

export interface AiCoachExecutionFeedbackRequest {
  workspaceId: string;
  prompt: string;
  todayIso: string;
  executedActions: AiCoachExecutedActionResult[];
}

export interface AiCoachExecutionFeedbackResponse {
  generatedWithAi: boolean;
  model: string;
  aiGuidance: string;
}

/** Desktop <-> Rust IPC bridge: native health probe. */
export interface HealthStatus {
  status: string;
  version: string;
}

/** Standard API error body. */
export interface ApiError {
  code: string;
  message: string;
}
