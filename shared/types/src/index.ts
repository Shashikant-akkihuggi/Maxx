/**
 * Shared domain types used across frontend, backend and AI engine.
 * Communication shapes live in @max/contracts.
 */

export type WorkspaceKind = "prebuilt" | "custom";

export interface Workspace {
  id: string;
  ownerId: string;
  name: string;
  kind: WorkspaceKind;
  createdAt: string;
  updatedAt: string;
}
