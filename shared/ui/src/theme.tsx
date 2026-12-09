import { createContext, useContext, useEffect, useMemo } from "react";
import type { ReactNode } from "react";

export type ThemeName = "marketing" | "workspace";
export type ColorScheme = "light" | "dark";

/** Builds the root class string for a theme + color scheme combination. */
export function themeClassName(theme: ThemeName, scheme: ColorScheme = "light"): string {
  return scheme === "dark" ? `theme-${theme} dark` : `theme-${theme}`;
}

export interface ThemeContextValue {
  theme: ThemeName;
  scheme: ColorScheme;
}

const ThemeContext = createContext<ThemeContextValue>({ theme: "workspace", scheme: "light" });

export interface ThemeProviderProps {
  theme: ThemeName;
  scheme?: ColorScheme;
  children: ReactNode;
}

/**
 * Applies a MAX theme to the document root. The website uses `marketing`, the
 * desktop workspace uses `workspace` — both share @max/ui's token set but stay
 * visually distinct.
 */
export function ThemeProvider({ theme, scheme = "light", children }: ThemeProviderProps) {
  useEffect(() => {
    const root = document.documentElement;
    const classes = themeClassName(theme, scheme).split(" ");
    root.classList.add(...classes);
    return () => root.classList.remove(...classes);
  }, [theme, scheme]);

  const value = useMemo<ThemeContextValue>(() => ({ theme, scheme }), [theme, scheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
