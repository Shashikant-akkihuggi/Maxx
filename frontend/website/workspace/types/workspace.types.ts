import type {
  WorkspaceAutomationConfig,
  WorkspaceDensityPreset,
  WorkspaceIntegrationsConfig,
  WorkspaceKind,
  WorkspaceLayoutMode,
  WorkspaceModuleAssignment,
  WorkspacePageConfig,
  WorkspaceProfileType,
  WorkspaceRadiusPreset,
  WorkspaceSectionConfig,
  WorkspaceSetupMode,
  WorkspaceSidebarConfig,
  WorkspaceStatus,
  WorkspaceThemeConfig,
  WorkspaceTypographyPreset,
  WorkspaceWidgetPlacement,
  WorkspaceWidgetSize,
} from "@max/types";
import type { WorkspaceThemeId } from "@max/ui";

export type WorkspaceModuleId =
  | "dashboard"
  | "tasks"
  | "goals"
  | "habits"
  | "focus"
  | "calendar"
  | "analytics"
  | "ai-coach"
  | "advanced-ai";

export type FeatureModuleId = Exclude<WorkspaceModuleId, "dashboard">;

export type CustomModuleEngineKind =
  | "core-tasks"
  | "core-goals"
  | "core-habits"
  | "core-focus"
  | "core-calendar"
  | "core-analytics"
  | "core-ai-coach"
  | "notes"
  | "tracker"
  | "flashcards"
  | "ledger"
  | "github"
  | "custom";

export interface CustomModuleDefinition {
  id: string;
  label: string;
  description: string;
  category: "Shared" | "Academic" | "Professional" | "Developer" | "Entrepreneur" | "Personal" | "Custom";
  engine: CustomModuleEngineKind;
  coreModuleId?: FeatureModuleId;
  scopeGroup: "shared" | WorkspaceProfileType;
  profiles: readonly WorkspaceProfileType[];
  autoSelectEssential: boolean;
  defaultCategoryTag?: string;
}

export interface MergedModuleEntry {
  module: CustomModuleDefinition;
  contributedBy: WorkspaceProfileType[];
  enabled: boolean;
  isDuplicateMerged: boolean;
  displayOrder: number;
}

export interface ModuleMergeResult {
  mergedModules: MergedModuleEntry[];
  sharedModules: MergedModuleEntry[];
  profileSpecificModules: Partial<Record<WorkspaceProfileType, MergedModuleEntry[]>>;
  duplicateMergesDetected: Array<{
    moduleId: string;
    label: string;
    mergedFromProfiles: WorkspaceProfileType[];
  }>;
  suggestedWidgets: DashboardWidgetId[];
  suggestedCategories: string[];
}

export type DashboardWidgetId =
  | "summary"
  | "today-tasks"
  | "deadlines"
  | "habits-today"
  | "focus-timer"
  | "activity-chart"
  | "ai-coach"
  | "module-directory"
  | "profile-modules"
  | "notes-quick";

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

export interface UserWorkspaceRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  icon: string;
  kind: WorkspaceKind;
  selectedProfiles: WorkspaceProfileType[];
  setupMode?: WorkspaceSetupMode;
  status: WorkspaceStatus;
  isDefault: boolean;
  enabledModules: string[];
  moduleConfigs: WorkspaceModuleAssignment[];
  dashboardWidgets: DashboardWidgetId[];
  widgetConfig: WorkspaceWidgetPlacement[];
  customSections: WorkspaceSectionConfig[];
  customCategories: string[];
  layout: WorkspaceLayoutMode;
  themeConfig: WorkspaceThemeConfig;
  sidebarConfig: WorkspaceSidebarConfig;
  automationConfig: WorkspaceAutomationConfig;
  integrations: WorkspaceIntegrationsConfig;
  pages: WorkspacePageConfig[];
  setupCompleted: boolean;
}

export interface CustomWorkspaceConfigInput {
  name: string;
  description?: string;
  icon?: string;
  selectedProfiles?: WorkspaceProfileType[];
  setupMode?: WorkspaceSetupMode;
  enabledModules: string[];
  moduleConfigs?: WorkspaceModuleAssignment[];
  dashboardWidgets: DashboardWidgetId[];
  widgetConfig?: WorkspaceWidgetPlacement[];
  customSections?: WorkspaceSectionConfig[];
  customCategories?: string[];
  layout: WorkspaceLayoutMode;
  themeConfig?: WorkspaceThemeConfig;
  sidebarConfig?: WorkspaceSidebarConfig;
  automationConfig?: WorkspaceAutomationConfig;
  integrations?: WorkspaceIntegrationsConfig;
  pages?: WorkspacePageConfig[];
  setupCompleted: boolean;
}

export type WorkspaceItemEntryType = "note" | "tracker" | "ledger" | "flashcard";

export interface WorkspaceItemRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  moduleId: string;
  entryType: WorkspaceItemEntryType;
  title: string;
  content: string;
  status: string;
  priority: "low" | "medium" | "high" | "urgent" | null;
  category: string;
  dueDate: string | null;
  amount: number | null;
  entryKind: "revenue" | "expense" | null;
  progress: number | null;
  tags: string[];
  metadata: Record<string, string | number | boolean>;
  createdAtIso: string | null;
  updatedAtIso: string | null;
}

export interface WorkspaceItemInput {
  workspaceId: string;
  moduleId: string;
  entryType: WorkspaceItemEntryType;
  title: string;
  content?: string;
  status?: string;
  priority?: "low" | "medium" | "high" | "urgent" | null;
  category?: string;
  dueDate?: string | null;
  amount?: number | null;
  entryKind?: "revenue" | "expense" | null;
  progress?: number | null;
  tags?: string[];
  metadata?: Record<string, string | number | boolean>;
}

export type WorkspaceSessionStatus = "loading" | "needs_onboarding" | "ready" | "error";

export interface WorkspaceThemeContextValue {
  themeId: WorkspaceThemeId;
  theme: ReturnType<typeof import("@max/ui").getWorkspaceTheme>;
  themeIndex: number;
  totalThemes: number;
  activeThemeConfig: WorkspaceThemeConfig;
  activeThemeLabel: string;
  cssVars: Record<string, string>;
  density: WorkspaceDensityPreset;
  isPrebuiltTheme: boolean;
  setThemeId: (id: WorkspaceThemeId) => void;
  cycleTheme: () => void;
}

export type {
  WorkspaceAutomationConfig,
  WorkspaceDensityPreset,
  WorkspaceIntegrationsConfig,
  WorkspaceModuleAssignment,
  WorkspacePageConfig,
  WorkspaceProfileType,
  WorkspaceRadiusPreset,
  WorkspaceSectionConfig,
  WorkspaceSetupMode,
  WorkspaceSidebarConfig,
  WorkspaceStatus,
  WorkspaceThemeConfig,
  WorkspaceTypographyPreset,
  WorkspaceWidgetPlacement,
  WorkspaceWidgetSize,
};
