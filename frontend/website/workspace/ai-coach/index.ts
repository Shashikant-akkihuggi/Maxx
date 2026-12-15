export { AiCoachView } from "./components/AiCoachView";
export { MarkdownText } from "./components/MarkdownText";
export { VoiceControlsBar } from "./components/VoiceControlsBar";
export { buildHistoryFromTurns, useAiCoach } from "./hooks/useAiCoach";
export { useVoiceConversation } from "./hooks/useVoiceConversation";
export {
  buildCoachSnapshot,
  computeClientObservedSummary,
  getBackendBaseUrl,
  probeAiCoachStatus,
  probeVoiceStatus,
  reportAiActionExecution,
  requestAiCoachGuidance,
  streamVoiceChat,
  synthesizeVoiceSpeech,
  transcribeVoiceAudio,
} from "./services/ai-coach.service";
export {
  DEFAULT_VOICE_PREFERENCES,
  loadVoicePreferences,
  saveVoicePreferences,
} from "./services/voice-prefs.service";
export {
  executeCoachPlannedActions,
  type CoachActionExecutors,
} from "./services/coach-actions.service";
export { OrderedAudioQueue, base64WavToBlob } from "./utils/audio-queue";
export {
  resolveNavigationCommand,
  type NavigationResolution,
} from "./utils/navigation-intent";
export type {
  AiCoachActionTool,
  AiCoachExecutedActionResult,
  AiCoachHistoryMessage,
  AiCoachIntent,
  AiCoachInteractionMode,
  AiCoachExecutionFeedbackRequest,
  AiCoachExecutionFeedbackResponse,
  AiCoachModelStatus,
  AiCoachObservedSummary,
  AiCoachOrchestrationRequest,
  AiCoachOrchestrationResponse,
  AiCoachPlannedAction,
  AiCoachTurn,
  VoiceChatStreamRequest,
  VoiceInputLanguage,
  VoiceLanguageCode,
  VoiceOption,
  VoicePreferences,
  VoiceResponseLanguage,
  VoiceSpeechSpeed,
  VoiceStatusResponse,
  VoiceStreamEvent,
} from "./types/ai-coach.types";
