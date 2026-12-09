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

