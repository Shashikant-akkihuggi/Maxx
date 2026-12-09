/**
 * Centralized definitions for MAX's five workspace visual themes.
 * Kept separate from UI components so both the web and desktop applications
 * share one authoritative theme registry.
 */

export type WorkspaceThemeId =
  | "obsidian-crimson"
  | "forest-canopy"
  | "silver-daylight"
  | "midnight-steel"
  | "ember-noir";

export interface WorkspaceThemeDefinition {
  id: WorkspaceThemeId;
  name: string;
  tagline: string;
  colorScheme: "dark" | "light";
  /** Preview hex swatches for UI indicators (background, surface, accent, chart). */
  swatches: {
    background: string;
    surface: string;
    accent: string;
    highlight: string;
  };
}

export const WORKSPACE_THEMES: readonly WorkspaceThemeDefinition[] = [
  {
    id: "obsidian-crimson",
    name: "Obsidian Crimson",
    tagline: "Charcoal & signature crimson",
    colorScheme: "dark",
    swatches: {
      background: "#171717",
      surface: "#1D201E",
      accent: "#A31C1B",
      highlight: "#F5F3EF",
    },
  },
  {
    id: "forest-canopy",
    name: "Forest Canopy",
    tagline: "Deep forest green & emerald",
    colorScheme: "dark",
    swatches: {
      background: "#06110C",
      surface: "#0D2218",
      accent: "#289662",
      highlight: "#F5F3EF",
    },
  },
  {
    id: "silver-daylight",
    name: "Silver Daylight",
    tagline: "Crisp silver-white & crimson",
    colorScheme: "light",
    swatches: {
      background: "#F5F3EF",
      surface: "#FFFFFF",
      accent: "#A31C1B",
      highlight: "#171717",
    },
  },
  {
    id: "midnight-steel",
    name: "Midnight Steel",
    tagline: "Cool slate & steel cyan",
    colorScheme: "dark",
    swatches: {
      background: "#0D1117",
      surface: "#17202C",
      accent: "#0EA5E9",
      highlight: "#F1F5F9",
    },
  },
  {
    id: "ember-noir",
    name: "Ember Noir",
    tagline: "Warm espresso & ember red",
    colorScheme: "dark",
    swatches: {
      background: "#141010",
      surface: "#241C1B",
      accent: "#D9483B",
      highlight: "#F5F3EF",
    },
  },
] as const;

export const DEFAULT_WORKSPACE_THEME_ID: WorkspaceThemeId = "obsidian-crimson";

export function isWorkspaceThemeId(value: unknown): value is WorkspaceThemeId {
  return (
    typeof value === "string" && WORKSPACE_THEMES.some((theme) => theme.id === value)
  );
}

export function getWorkspaceTheme(id: WorkspaceThemeId): WorkspaceThemeDefinition {
  return WORKSPACE_THEMES.find((theme) => theme.id === id) ?? WORKSPACE_THEMES[0];
}

export function getNextWorkspaceThemeId(currentId: WorkspaceThemeId): WorkspaceThemeId {
  const index = WORKSPACE_THEMES.findIndex((theme) => theme.id === currentId);
  const nextIndex = index === -1 ? 0 : (index + 1) % WORKSPACE_THEMES.length;
  return WORKSPACE_THEMES[nextIndex].id;
}

export type ProfileThemePresetId =
  | "developer"
  | "student"
  | "professional"
  | "entrepreneur"
  | "personal"
  | "blank-neutral";

export type WorkspaceTypographyToken = "sans" | "mono" | "academic" | "geometric";
export type WorkspaceRadiusToken = "sharp" | "balanced" | "rounded";
export type WorkspaceDensityToken = "compact" | "comfortable" | "spacious";

export interface ProfileThemePresetSpec {
  id: ProfileThemePresetId;
  name: string;
  tagline: string;
  colorScheme: "dark" | "light";
  backgroundColor: string;
  secondaryBackground: string;
  surfaceColor: string;
  textColor: string;
  mutedTextColor: string;
  accentColor: string;
  secondaryAccent: string;
  sidebarBackground: string;
  borderColor: string;
  typography: WorkspaceTypographyToken;
  radius: WorkspaceRadiusToken;
  density: WorkspaceDensityToken;
}

export const PROFILE_THEME_PRESETS: readonly ProfileThemePresetSpec[] = [
  {
    id: "developer",
    name: "Developer Terminal",
    tagline: "Dark graphite surfaces, terminal green & electric blue, monospace discipline.",
    colorScheme: "dark",
    backgroundColor: "#111315",
    secondaryBackground: "#15181C",
    surfaceColor: "#181B20",
    textColor: "#E6EDF3",
    mutedTextColor: "#8B949E",
    accentColor: "#22C55E",
    secondaryAccent: "#38BDF8",
    sidebarBackground: "#0D0F12",
    borderColor: "#262C36",
    typography: "mono",
    radius: "sharp",
    density: "compact",
  },
  {
    id: "student",
    name: "Academic Paper",
    tagline: "Warm paper canvas, deep academic indigo sidebar, clear study typography.",
    colorScheme: "light",
    backgroundColor: "#FAF7F2",
    secondaryBackground: "#F3EFE6",
    surfaceColor: "#FFFFFF",
    textColor: "#1E293B",
    mutedTextColor: "#5B6478",
    accentColor: "#4F46E5",
    secondaryAccent: "#7C3AED",
    sidebarBackground: "#1E1B4B",
    borderColor: "#E1DACD",
    typography: "academic",
    radius: "balanced",
    density: "comfortable",
  },
  {
    id: "professional",
    name: "Executive Slate",
    tagline: "Minimal slate & crisp white surfaces with authoritative corporate blue.",
    colorScheme: "light",
    backgroundColor: "#F8FAFC",
    secondaryBackground: "#F1F5F9",
    surfaceColor: "#FFFFFF",
    textColor: "#0F172A",
    mutedTextColor: "#5E6D82",
    accentColor: "#1D4ED8",
    secondaryAccent: "#0284C7",
    sidebarBackground: "#FFFFFF",
    borderColor: "#CBD5E1",
    typography: "sans",
    radius: "balanced",
    density: "compact",
  },
  {
    id: "entrepreneur",
    name: "Venture Command",
    tagline: "Deep midnight navy, high-signal orange & purple metrics presentation.",
    colorScheme: "dark",
    backgroundColor: "#0B1120",
    secondaryBackground: "#10182C",
    surfaceColor: "#131C31",
    textColor: "#F8FAFC",
    mutedTextColor: "#A5B4CF",
    accentColor: "#F97316",
    secondaryAccent: "#8B5CF6",
    sidebarBackground: "#080D1A",
    borderColor: "#24314A",
    typography: "geometric",
    radius: "balanced",
    density: "compact",
  },
  {
    id: "personal",
    name: "Calm Sage",
    tagline: "Soft cream, sage foliage, and muted earth tones with spacious breathing room.",
    colorScheme: "light",
    backgroundColor: "#F4F7F4",
    secondaryBackground: "#EBF1EC",
    surfaceColor: "#FFFFFF",
    textColor: "#1F2D24",
    mutedTextColor: "#54655A",
    accentColor: "#4D7C5D",
    secondaryAccent: "#B46938",
    sidebarBackground: "#E8EFE9",
    borderColor: "#CEDAD0",
    typography: "sans",
    radius: "rounded",
    density: "spacious",
  },
  {
    id: "blank-neutral",
    name: "Blank Neutral",
    tagline: "Clean neutral charcoal foundation ready for full custom styling.",
    colorScheme: "dark",
    backgroundColor: "#171717",
    secondaryBackground: "#1D1D1D",
    surfaceColor: "#212121",
    textColor: "#F5F3EF",
    mutedTextColor: "#A3A3A3",
    accentColor: "#71717A",
    secondaryAccent: "#A1A1AA",
    sidebarBackground: "#121212",
    borderColor: "#333333",
    typography: "sans",
    radius: "balanced",
    density: "comfortable",
  },
];

export type AnyWorkspaceThemeId = WorkspaceThemeId | ProfileThemePresetId;

export function isProfileThemePresetId(value: unknown): value is ProfileThemePresetId {
  return (
    typeof value === "string" && PROFILE_THEME_PRESETS.some((preset) => preset.id === value)
  );
}

export function isAnyWorkspaceThemeId(value: unknown): value is AnyWorkspaceThemeId {
  return isWorkspaceThemeId(value) || isProfileThemePresetId(value);
}

export function getProfileThemePreset(id: string): ProfileThemePresetSpec {
  return (
    PROFILE_THEME_PRESETS.find((preset) => preset.id === id) ??
    PROFILE_THEME_PRESETS[PROFILE_THEME_PRESETS.length - 1]
  );
}

