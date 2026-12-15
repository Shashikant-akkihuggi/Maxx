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

export type VoiceInputLanguage = "auto" | "en" | "hi" | "kn";
export type VoiceResponseLanguage = "same" | "en" | "hi" | "kn";
export type VoiceLanguageCode = "en" | "hi" | "kn";
export type VoiceSpeechSpeed = "slow" | "normal" | "fast";

export interface VoiceOption {
  id: string;
  label: string;
  provider: string;
  languages: VoiceLanguageCode[];
  gender: string;
}

export interface VoiceStatusResponse {
  stt: {
    available: boolean;
    engine: string;
    model: string;
    cliPresent: boolean;
    modelPresent: boolean;
    ffmpegAvailable: boolean;
    supportedLanguages: VoiceInputLanguage[];
  };
  tts: {
    available: boolean;
    providers: string[];
    supportedLanguages: VoiceLanguageCode[];
    voices: VoiceOption[];
  };
}

export interface VoiceTranscribeResponse {
  text: string;
  detectedLanguage: VoiceLanguageCode;
  requestedLanguage: VoiceInputLanguage;
  languageUncertain: boolean;
  transcriptUncertain: boolean;
  model: string;
  audioDurationMs: number;
  latencyMs: number;
}

export type AiCoachInteractionMode = "text" | "voice";

export interface VoiceSynthesizeRequest {
  workspaceId: string;
  text: string;
  language?: VoiceLanguageCode;
  voice?: string;
  speed?: VoiceSpeechSpeed;
}

export interface VoicePreferences {
  inputLanguage: VoiceInputLanguage;
  responseLanguage: VoiceResponseLanguage;
  speechSpeed: VoiceSpeechSpeed;
  voiceId: string;
  autoSpeakResponses: boolean;
}

export interface AiCoachOrchestrationRequest {
  workspaceId: string;
  conversationId?: string;
  prompt: string;
  todayIso: string;
  inputLanguage?: VoiceInputLanguage;
  responseLanguage?: VoiceResponseLanguage;
  speechUncertain?: boolean;
  interactionMode?: AiCoachInteractionMode;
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
  responseLanguage?: VoiceLanguageCode;
}

export interface AiCoachExecutionFeedbackRequest {
  workspaceId: string;
  prompt: string;
  todayIso: string;
  inputLanguage?: VoiceInputLanguage;
  responseLanguage?: VoiceResponseLanguage;
  interactionMode?: AiCoachInteractionMode;
  executedActions: AiCoachExecutedActionResult[];
}

export interface VoiceChatStreamRequest extends AiCoachOrchestrationRequest {
  voice?: string;
  speed?: VoiceSpeechSpeed;
  autoSpeak?: boolean;
}

export type VoiceStreamEvent =
  | { type: "meta"; payload: Omit<AiCoachOrchestrationResponse, "aiGuidance"> & { aiGuidance?: string } }
  | { type: "immediate"; payload: AiCoachOrchestrationResponse }
  | { type: "text_delta"; delta: string }
  | { type: "sentence_ready"; index: number; text: string; language: VoiceLanguageCode; sentenceMs: number }
  | {
      type: "audio_chunk";
      index: number;
      text: string;
      language: VoiceLanguageCode;
      voice: string;
      provider: string;
      durationMs: number;
      synthMs: number;
      wavBase64: string;
    }
  | { type: "audio_error"; index: number; code: string; message: string }
  | {
      type: "done";
      payload: AiCoachOrchestrationResponse;
      metrics?: { llmTtftMs?: number; llmFirstSentenceMs?: number; llmTotalMs?: number };
    };

export interface AiCoachExecutionFeedbackResponse {
  generatedWithAi: boolean;
  model: string;
  aiGuidance: string;
  responseLanguage?: VoiceLanguageCode;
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
