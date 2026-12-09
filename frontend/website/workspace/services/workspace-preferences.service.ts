import { DEFAULT_WORKSPACE_THEME_ID, isWorkspaceThemeId } from "@max/ui";
import type { WorkspaceThemeId } from "@max/ui";

import type { WorkspacePreferences } from "@/workspace/types/workspace.types";

export const DEFAULT_WORKSPACE_NAME = "MAX Workspace";
export const MAX_WORKSPACE_NAME_LENGTH = 48;

const STORAGE_KEY_PREFIX = "max.workspace.preferences";

function getStorageKey(uid?: string | null): string {
  return uid ? `${STORAGE_KEY_PREFIX}.${uid}` : STORAGE_KEY_PREFIX;
}

export function sanitizeWorkspaceName(raw: string): string {
  const trimmed = raw.trim().slice(0, MAX_WORKSPACE_NAME_LENGTH);
  return trimmed.length > 0 ? trimmed : DEFAULT_WORKSPACE_NAME;
}

/**
 * Loads persisted workspace name and theme ID from localStorage without
 * touching authentication state or productivity data.
 */
export function loadWorkspacePreferences(uid?: string | null): WorkspacePreferences {
  const fallback: WorkspacePreferences = {
    name: DEFAULT_WORKSPACE_NAME,
    themeId: DEFAULT_WORKSPACE_THEME_ID,
  };

  if (typeof window === "undefined") return fallback;

  try {
    const raw = window.localStorage.getItem(getStorageKey(uid));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<WorkspacePreferences>;
    return {
      name: typeof parsed.name === "string" ? sanitizeWorkspaceName(parsed.name) : fallback.name,
      themeId: isWorkspaceThemeId(parsed.themeId) ? parsed.themeId : fallback.themeId,
    };
  } catch {
    return fallback;
  }
}

export function saveWorkspacePreferences(
  prefs: WorkspacePreferences,
  uid?: string | null,
): void {
  if (typeof window === "undefined") return;
  try {
    const normalized: WorkspacePreferences = {
      name: sanitizeWorkspaceName(prefs.name),
      themeId: isWorkspaceThemeId(prefs.themeId) ? prefs.themeId : DEFAULT_WORKSPACE_THEME_ID,
    };
    window.localStorage.setItem(getStorageKey(uid), JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private-mode restrictions gracefully.
  }
}

export function loadSavedWorkspaceTheme(uid?: string | null): WorkspaceThemeId {
  return loadWorkspacePreferences(uid).themeId;
}

