import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  DEFAULT_WORKSPACE_THEME_ID,
  WORKSPACE_THEMES,
  getNextWorkspaceThemeId,
  getProfileThemePreset,
  getWorkspaceTheme,
  isProfileThemePresetId,
  isWorkspaceThemeId,
} from "@max/ui";
import type { WorkspaceThemeId } from "@max/ui";
import type { WorkspaceKind, WorkspaceThemeConfig } from "@max/types";

import { WorkspaceThemeContext } from "@/workspace/context/workspace-theme-context";
import {
  loadSavedWorkspaceTheme,
  loadWorkspacePreferences,
  loadWorkspaceThemePreference,
  saveWorkspacePreferences,
  saveWorkspaceThemePreference,
} from "@/workspace/services/workspace-preferences.service";
import {
  MANAGED_THEME_CSS_VAR_KEYS,
  buildThemeCssVariables,
  resolveThemePalette,
} from "@/workspace/utils/profile-themes";

export interface WorkspaceThemeProviderProps {
  uid?: string | null;
  workspaceId?: string | null;
  workspaceKind?: WorkspaceKind;
  workspaceThemeConfig?: WorkspaceThemeConfig | null;
  onPersistThemeChange?: (nextConfig: WorkspaceThemeConfig) => void;
  children: ReactNode;
}

function getThemeLabel(config: WorkspaceThemeConfig): string {
  if (config.isHybrid) return "Hybrid Theme";
  if (isProfileThemePresetId(config.themeId)) {
    return getProfileThemePreset(config.themeId).name;
  }
  if (isWorkspaceThemeId(config.themeId)) {
    return getWorkspaceTheme(config.themeId).name;
  }
  return "Custom Theme";
}

/**
 * Provides independent workspace theme state synchronized cleanly per workspaceId:
 * - Custom workspaces apply their own persisted `workspaceThemeConfig` & CSS tokens.
 * - Prebuilt workspaces retain Pull-Cord cycling across the 5 MAX themes.
 * - Switching or editing one workspace never leaks into another workspace.
 */
export function WorkspaceThemeProvider({
  uid,
  workspaceId,
  workspaceKind = "prebuilt",
  workspaceThemeConfig = null,
  onPersistThemeChange,
  children,
}: WorkspaceThemeProviderProps) {
  const resolveInitialConfig = useCallback((): WorkspaceThemeConfig => {
    if (workspaceThemeConfig) return workspaceThemeConfig;
    if (workspaceId) {
      const scoped = loadWorkspaceThemePreference(uid, workspaceId);
      if (scoped) return scoped;
    }
    return { themeId: loadSavedWorkspaceTheme(uid) };
  }, [uid, workspaceId, workspaceThemeConfig]);

  const [activeThemeConfig, setActiveThemeConfig] = useState<WorkspaceThemeConfig>(() =>
    resolveInitialConfig(),
  );

  useEffect(() => {
    setActiveThemeConfig(resolveInitialConfig());
  }, [resolveInitialConfig]);

  const palette = useMemo(() => resolveThemePalette(activeThemeConfig), [activeThemeConfig]);
  const cssVars = useMemo(() => buildThemeCssVariables(activeThemeConfig), [activeThemeConfig]);

  const prebuiltThemeId: WorkspaceThemeId = isWorkspaceThemeId(activeThemeConfig.themeId)
    ? activeThemeConfig.themeId
    : DEFAULT_WORKSPACE_THEME_ID;
  const theme = useMemo(() => getWorkspaceTheme(prebuiltThemeId), [prebuiltThemeId]);
  const themeIndex = Math.max(
    0,
    WORKSPACE_THEMES.findIndex((item) => item.id === prebuiltThemeId),
  );
  const isPrebuiltTheme =
    isWorkspaceThemeId(activeThemeConfig.themeId) &&
    !activeThemeConfig.backgroundColor &&
    !activeThemeConfig.surfaceColor;
  const activeThemeLabel = useMemo(() => getThemeLabel(activeThemeConfig), [activeThemeConfig]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.workspaceTheme = activeThemeConfig.themeId || prebuiltThemeId;
    root.dataset.workspaceDensity = palette.density;

    if (palette.colorScheme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }

    for (const key of MANAGED_THEME_CSS_VAR_KEYS) {
      const value = cssVars[key];
      if (value) {
        root.style.setProperty(key, value);
      } else {
        root.style.removeProperty(key);
      }
    }

    return () => {
      delete root.dataset.workspaceTheme;
      delete root.dataset.workspaceDensity;
      root.classList.remove("dark");
      for (const key of MANAGED_THEME_CSS_VAR_KEYS) {
        root.style.removeProperty(key);
      }
    };
  }, [activeThemeConfig.themeId, prebuiltThemeId, palette.colorScheme, palette.density, cssVars]);

  const setThemeId = useCallback(
    (nextId: WorkspaceThemeId) => {
      const nextPrebuilt = getWorkspaceTheme(nextId);
      const nextConfig: WorkspaceThemeConfig = {
        themeId: nextId,
        colorScheme: nextPrebuilt.colorScheme,
        accentColor: nextPrebuilt.swatches.accent,
      };
      setActiveThemeConfig(nextConfig);

      if (workspaceId) {
        saveWorkspaceThemePreference(uid, workspaceId, nextConfig);
      }
      if (workspaceKind === "prebuilt") {
        const currentPrefs = loadWorkspacePreferences(uid);
        saveWorkspacePreferences({ name: currentPrefs.name, themeId: nextId }, uid);
      }
      onPersistThemeChange?.(nextConfig);
    },
    [uid, workspaceId, workspaceKind, onPersistThemeChange],
  );

  const cycleTheme = useCallback(() => {
    const nextId = getNextWorkspaceThemeId(prebuiltThemeId);
    setThemeId(nextId);
  }, [prebuiltThemeId, setThemeId]);

  const value = useMemo(
    () => ({
      themeId: prebuiltThemeId,
      theme,
      themeIndex,
      totalThemes: WORKSPACE_THEMES.length,
      activeThemeConfig,
      activeThemeLabel,
      cssVars,
      density: palette.density,
      isPrebuiltTheme,
      setThemeId,
      cycleTheme,
    }),
    [
      prebuiltThemeId,
      theme,
      themeIndex,
      activeThemeConfig,
      activeThemeLabel,
      cssVars,
      palette.density,
      isPrebuiltTheme,
      setThemeId,
      cycleTheme,
    ],
  );

  return <WorkspaceThemeContext.Provider value={value}>{children}</WorkspaceThemeContext.Provider>;
}
