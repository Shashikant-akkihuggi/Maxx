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

export interface AiCoachOrchestrationRequest {
  workspaceId: string;
  prompt: string;
  todayIso: string;
  snapshot: {
    tasks: Array<{
      id: string;
      title: string;
      status: string;
      priority: string;
      category: string;
      dueDate: string | null;
      goalId?: string | null;
    }>;
    goals: Array<{
      id: string;
      title: string;
      status: string;
      priority: string;
      progressPercent: number;
      targetDate: string | null;
    }>;
    habits: Array<{
      id: string;
      title: string;
      frequency: string;
      status: string;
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
    }>;
  };
}

export interface AiCoachOrchestrationResponse {
  status: "ok" | "model_unavailable";
  generatedWithAi: boolean;
  model: string;
  unavailableReason: string | null;
  observed: AiCoachObservedSummary;
  aiGuidance: string;
  suggestedPriorities: string[];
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
