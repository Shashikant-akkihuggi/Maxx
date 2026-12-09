import { createContext, useContext, useEffect, useMemo } from "react";
import type { ReactNode } from "react";

import {
  DEFAULT_WORKSPACE_THEME_ID,
  getWorkspaceTheme,
  type WorkspaceThemeId,
} from "./workspace-themes";

export type ThemeName = "marketing" | "workspace";
export type ColorScheme = "light" | "dark";

/** Builds the root class string for a theme + color scheme combination. */
export function themeClassName(theme: ThemeName, scheme: ColorScheme = "light"): string {
  return scheme === "dark" ? `theme-${theme} dark` : `theme-${theme}`;
}

export interface ThemeContextValue {
  theme: ThemeName;
  scheme: ColorScheme;
  workspaceTheme?: WorkspaceThemeId;
}

const ThemeContext = createContext<ThemeContextValue>({ theme: "workspace", scheme: "light" });

export interface ThemeProviderProps {
  theme: ThemeName;
  scheme?: ColorScheme;
  workspaceTheme?: WorkspaceThemeId;
  children: ReactNode;
}

/**
 * Applies a MAX theme to the document root. The website uses `marketing`, the
 * desktop/app workspace uses `workspace` with optional `workspaceTheme` tokens.
 */
export function ThemeProvider({
  theme,
  scheme = "light",
  workspaceTheme,
  children,
}: ThemeProviderProps) {
  const effectiveScheme =
    theme === "workspace" && workspaceTheme
      ? getWorkspaceTheme(workspaceTheme).colorScheme
      : scheme;

  useEffect(() => {
    const root = document.documentElement;
    const classes = themeClassName(theme, effectiveScheme).split(" ");
    root.classList.add(...classes);
    if (theme === "workspace") {
      root.setAttribute("data-workspace-theme", workspaceTheme ?? DEFAULT_WORKSPACE_THEME_ID);
    } else {
      root.removeAttribute("data-workspace-theme");
    }
    return () => {
      root.classList.remove(...classes);
      root.removeAttribute("data-workspace-theme");
    };
  }, [theme, effectiveScheme, workspaceTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, scheme: effectiveScheme, workspaceTheme }),
    [theme, effectiveScheme, workspaceTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
