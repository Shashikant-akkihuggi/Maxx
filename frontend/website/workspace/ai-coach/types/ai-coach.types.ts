export type {
  AiCoachModelStatus,
  AiCoachObservedSummary,
  AiCoachOrchestrationRequest,
  AiCoachOrchestrationResponse,
} from "@max/contracts";

import type { AiCoachObservedSummary } from "@max/contracts";

export interface AiCoachTurn {
  id: string;
  prompt: string;
  createdAtIso: string;
  status: "ok" | "model_unavailable" | "backend_unreachable";
  generatedWithAi: boolean;
  model: string;
  unavailableReason: string | null;
  observed: AiCoachObservedSummary;
  aiGuidance: string;
  suggestedPriorities: string[];
}

