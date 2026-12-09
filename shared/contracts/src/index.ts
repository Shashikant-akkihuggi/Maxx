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
