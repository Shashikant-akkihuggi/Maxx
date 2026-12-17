export type {
  AiCoachActionTool,
  AiCoachExecutedActionResult,
  AiCoachExecutionFeedbackRequest,
  AiCoachExecutionFeedbackResponse,
  AiCoachHistoryMessage,
  AiCoachIntent,
  AiCoachInteractionMode,
  AiCoachModelStatus,
  AiCoachObservedSummary,
  AiCoachOrchestrationRequest,
  AiCoachOrchestrationResponse,
  AiCoachPlannedAction,
  AiCoachUserProfileContext,
  AiCoachWorkspaceContext,
  VoiceChatStreamRequest,
  VoiceInputLanguage,
  VoiceLanguageCode,
  VoiceOption,
  VoicePreferences,
  VoiceResponseLanguage,
  VoiceSpeechSpeed,
  VoiceStatusResponse,
  VoiceStreamEvent,
} from "@max/contracts";

import type {
  AiCoachExecutedActionResult,
  AiCoachIntent,
  AiCoachObservedSummary,
  VoiceLanguageCode,
} from "@max/contracts";

export interface AiCoachTurn {
  id: string;
  prompt: string;
  createdAtIso: string;
  status:
    | "ok"
    | "model_unavailable"
    | "backend_unreachable"
    | "needs_clarification"
    | "action_ready";
  intent?: AiCoachIntent;
  generatedWithAi: boolean;
  model: string;
  unavailableReason: string | null;
  observed: AiCoachObservedSummary;
  aiGuidance: string;
  suggestedPriorities: string[];
  clarificationQuestion?: string | null;
  executedActions?: AiCoachExecutedActionResult[];
  referencedEntityIds?: {
    tasks?: string[];
    goals?: string[];
    habits?: string[];
    events?: string[];
  };
  showObservedSnapshot?: boolean;
  responseLanguage?: VoiceLanguageCode;
}

