export { AiCoachView } from "./components/AiCoachView";
export { MarkdownText } from "./components/MarkdownText";
export { buildHistoryFromTurns, useAiCoach } from "./hooks/useAiCoach";
export {
  buildCoachSnapshot,
  computeClientObservedSummary,
  getBackendBaseUrl,
  probeAiCoachStatus,
  reportAiActionExecution,
  requestAiCoachGuidance,
} from "./services/ai-coach.service";
export {
  executeCoachPlannedActions,
  type CoachActionExecutors,
} from "./services/coach-actions.service";
export {
  resolveNavigationCommand,
  type NavigationResolution,
} from "./utils/navigation-intent";
export type {
  AiCoachActionTool,
  AiCoachExecutedActionResult,
  AiCoachHistoryMessage,
  AiCoachIntent,
  AiCoachExecutionFeedbackRequest,
  AiCoachExecutionFeedbackResponse,
  AiCoachModelStatus,
  AiCoachObservedSummary,
  AiCoachOrchestrationRequest,
  AiCoachOrchestrationResponse,
  AiCoachPlannedAction,
  AiCoachTurn,
} from "./types/ai-coach.types";
