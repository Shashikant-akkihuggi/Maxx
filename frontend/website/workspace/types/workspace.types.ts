import type { WorkspaceThemeId } from "@max/ui";

export type WorkspaceModuleId =
  | "dashboard"
  | "tasks"
  | "goals"
  | "habits"
  | "focus"
  | "calendar"
  | "analytics"
  | "ai-coach";

export type WorkspaceModuleGroup = "Overview" | "Workflow" | "Intelligence";

export interface WorkspaceModuleMeta {
  id: WorkspaceModuleId;
  label: string;
  group: WorkspaceModuleGroup;
  description: string;
  phaseNote: string;
  capabilities: readonly string[];
}

export interface WorkspacePreferences {
  name: string;
  themeId: WorkspaceThemeId;
}

export interface WorkspaceThemeContextValue {
  themeId: WorkspaceThemeId;
  theme: ReturnType<typeof import("@max/ui").getWorkspaceTheme>;
  themeIndex: number;
  totalThemes: number;
  setThemeId: (id: WorkspaceThemeId) => void;
  cycleTheme: () => void;
}
