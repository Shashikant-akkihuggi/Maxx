import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  WORKSPACE_THEMES,
  getNextWorkspaceThemeId,
  getWorkspaceTheme,
  type WorkspaceThemeId,
} from "@max/ui";

import { WorkspaceThemeContext } from "@/workspace/context/workspace-theme-context";
import {
  loadWorkspacePreferences,
  saveWorkspacePreferences,
} from "@/workspace/services/workspace-preferences.service";
import type { WorkspaceThemeContextValue } from "@/workspace/types/workspace.types";

export interface WorkspaceThemeProviderProps {
  uid?: string | null;
  children: ReactNode;
}

/**
 * Owns the active workspace visual theme, cycles through all five themes
 * sequentially, persists selection across reloads, and applies the CSS theme
 * attribute to the workspace root without touching dashboard/module state.
 */
export function WorkspaceThemeProvider({ uid, children }: WorkspaceThemeProviderProps) {
  const [themeId, setThemeIdState] = useState<WorkspaceThemeId>(
    () => loadWorkspacePreferences(uid).themeId,
  );

  // Sync if signed-in uid becomes available after initial mount.
  useEffect(() => {
    setThemeIdState(loadWorkspacePreferences(uid).themeId);
  }, [uid]);

  useEffect(() => {
    const root = document.documentElement;
    const def = getWorkspaceTheme(themeId);
    root.setAttribute("data-workspace-theme", themeId);
    if (def.colorScheme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    return () => {
      root.removeAttribute("data-workspace-theme");
      root.classList.remove("dark");
    };
  }, [themeId]);

  const setThemeId = useCallback(
    (nextId: WorkspaceThemeId) => {
      setThemeIdState(nextId);
      const current = loadWorkspacePreferences(uid);
      saveWorkspacePreferences({ ...current, themeId: nextId }, uid);
    },
    [uid],
  );

  const cycleTheme = useCallback(() => {
    setThemeIdState((prev) => {
      const next = getNextWorkspaceThemeId(prev);
      const current = loadWorkspacePreferences(uid);
      saveWorkspacePreferences({ ...current, themeId: next }, uid);
      return next;
    });
  }, [uid]);

  const value = useMemo<WorkspaceThemeContextValue>(() => {
    const theme = getWorkspaceTheme(themeId);
    const index = WORKSPACE_THEMES.findIndex((item) => item.id === themeId);
    return {
      themeId,
      theme,
      themeIndex: index >= 0 ? index : 0,
      totalThemes: WORKSPACE_THEMES.length,
      setThemeId,
      cycleTheme,
    };
  }, [themeId, setThemeId, cycleTheme]);

  return (
    <WorkspaceThemeContext.Provider value={value}>{children}</WorkspaceThemeContext.Provider>
  );
}

