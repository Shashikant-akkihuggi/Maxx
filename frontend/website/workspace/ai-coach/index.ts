export { AiCoachView } from "./components/AiCoachView";
export { useAiCoach } from "./hooks/useAiCoach";
export {
  buildCoachSnapshot,
  computeClientObservedSummary,
  getBackendBaseUrl,
  probeAiCoachStatus,
  requestAiCoachGuidance,
} from "./services/ai-coach.service";
export type {
  AiCoachModelStatus,
  AiCoachObservedSummary,
  AiCoachOrchestrationRequest,
  AiCoachOrchestrationResponse,
  AiCoachTurn,
} from "./types/ai-coach.types";

