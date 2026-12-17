import type {
  AdvancedAiAccessResponse,
  AdvancedAiAnalysisRequest,
  AdvancedAiAnalysisResponse,
  AdvancedAiStrategyStatusRequest,
  AdvancedAiStrategyStatusResponse,
} from "@max/contracts";

import { getBackendBaseUrl, getCurrentUserIdToken } from "@/workspace/ai-coach/services/ai-coach.service";

export class AdvancedAiApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "AdvancedAiApiError";
    this.status = status;
    this.code = code;
  }
}

async function parseErrorDetail(res: Response): Promise<{ code: string; message: string }> {
  try {
    const body = (await res.json()) as { detail?: { code?: string; message?: string } | string };
    if (body?.detail && typeof body.detail === "object") {
      return {
        code: body.detail.code || `HTTP_${res.status}`,
        message: body.detail.message || `Request failed (${res.status}).`,
      };
    }
    if (typeof body?.detail === "string") {
      return { code: `HTTP_${res.status}`, message: body.detail };
    }
  } catch {
    // ignore JSON parse failure
  }
  return { code: `HTTP_${res.status}`, message: `Request failed (${res.status}).` };
}

export async function fetchAdvancedAiAccess(): Promise<AdvancedAiAccessResponse> {
  const token = await getCurrentUserIdToken();
  if (!token) {
    throw new AdvancedAiApiError("Sign in to check Advanced AI access.", 401, "UNAUTHENTICATED");
  }
  const res = await fetch(`${getBackendBaseUrl()}/advanced-ai/access`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await parseErrorDetail(res);
    throw new AdvancedAiApiError(err.message, res.status, err.code);
  }
  return (await res.json()) as AdvancedAiAccessResponse;
}

export async function requestAdvancedAiAnalysis(
  payload: AdvancedAiAnalysisRequest,
): Promise<AdvancedAiAnalysisResponse> {
  const token = await getCurrentUserIdToken();
  if (!token) {
    throw new AdvancedAiApiError("Sign in to run Advanced AI analysis.", 401, "UNAUTHENTICATED");
  }
  const res = await fetch(`${getBackendBaseUrl()}/advanced-ai/analyze`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await parseErrorDetail(res);
    throw new AdvancedAiApiError(err.message, res.status, err.code);
  }
  return (await res.json()) as AdvancedAiAnalysisResponse;
}

export async function updateAdvancedAiStrategyStatus(
  strategyId: string,
  payload: AdvancedAiStrategyStatusRequest,
): Promise<AdvancedAiStrategyStatusResponse> {
  const token = await getCurrentUserIdToken();
  if (!token) {
    throw new AdvancedAiApiError("Sign in to update strategy status.", 401, "UNAUTHENTICATED");
  }
  const res = await fetch(
    `${getBackendBaseUrl()}/advanced-ai/strategies/${encodeURIComponent(strategyId)}/status`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    const err = await parseErrorDetail(res);
    throw new AdvancedAiApiError(err.message, res.status, err.code);
  }
  return (await res.json()) as AdvancedAiStrategyStatusResponse;
}

