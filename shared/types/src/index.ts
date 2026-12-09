/**
 * Shared domain types used across frontend, backend and AI engine.
 * Communication shapes live in @max/contracts.
 */

export type WorkspaceKind = "prebuilt" | "custom";

export type WorkspaceProfileType =
  | "student"
  | "professional"
  | "developer"
  | "entrepreneur"
  | "personal"
  | "blank";

export type WorkspaceSetupMode = "manual" | "auto";

export type WorkspaceStatus = "active" | "archived";

export type WorkspaceLayoutMode = "standard" | "compact" | "focus";

export type WorkspaceWidgetSize = "sm" | "md" | "lg";

export interface WorkspaceWidgetPlacement {
  id: string;
  size: WorkspaceWidgetSize;
  order: number;
  sectionId?: string;
}

export type WorkspaceTypographyPreset = "sans" | "mono" | "academic" | "geometric";

export type WorkspaceRadiusPreset = "sharp" | "balanced" | "rounded";

export type WorkspaceDensityPreset = "compact" | "comfortable" | "spacious";

export interface WorkspaceThemeConfig {
  themeId: string;
  presetId?: string;
  accentColor?: string;
  secondaryAccent?: string;
  backgroundColor?: string;
  surfaceColor?: string;
  textColor?: string;
  colorScheme?: "dark" | "light";
  typography?: WorkspaceTypographyPreset;
  radius?: WorkspaceRadiusPreset;
  density?: WorkspaceDensityPreset;
  isHybrid?: boolean;
  contributingProfiles?: WorkspaceProfileType[];
}

export interface WorkspaceSidebarConfig {
  showGroups: boolean;
  compact: boolean;
  pinnedModuleIds: string[];
}

export interface WorkspacePageConfig {
  id: string;
  title: string;
  layout: WorkspaceLayoutMode;
  widgetIds: string[];
}

export interface WorkspaceSectionConfig {
  id: string;
  title: string;
  order: number;
  collapsed?: boolean;
}

export interface WorkspaceAutomationConfig {
  aiAssistance: boolean;
  smartReminders: boolean;
  taskSuggestions: boolean;
  automaticPlanning: boolean;
  productivitySummaries: boolean;
}

export interface WorkspaceModuleAssignment {
  moduleId: string;
  enabled: boolean;
  displayOrder: number;
  contributedBy: WorkspaceProfileType[];
  customCategory?: string;
}

export interface WorkspaceIntegrationsConfig {
  githubUsername?: string;
  githubRepo?: string;
}

export interface Workspace {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  icon?: string;
  kind: WorkspaceKind;
  selectedProfiles?: WorkspaceProfileType[];
  setupMode?: WorkspaceSetupMode;
  status?: WorkspaceStatus;
  isDefault?: boolean;
  enabledModules?: string[];
  moduleConfigs?: WorkspaceModuleAssignment[];
  dashboardWidgets?: string[];
  widgetConfig?: WorkspaceWidgetPlacement[];
  customSections?: WorkspaceSectionConfig[];
  customCategories?: string[];
  layout?: WorkspaceLayoutMode;
  themeConfig?: WorkspaceThemeConfig;
  sidebarConfig?: WorkspaceSidebarConfig;
  automationConfig?: WorkspaceAutomationConfig;
  integrations?: WorkspaceIntegrationsConfig;
  pages?: WorkspacePageConfig[];
  setupCompleted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OnboardingState {
  onboardingCompleted: boolean;
  selectedWorkspaceType: WorkspaceKind | null;
  activeWorkspaceId: string | null;
  completedAt: string | null;
}

export type TaskStatus = "todo" | "in_progress" | "completed";

export type TaskPriority = "low" | "medium" | "high" | "urgent";

export type GoalStatus = "not_started" | "in_progress" | "completed" | "paused";

export type GoalPriority = "low" | "medium" | "high" | "urgent";

export type GoalProgressMode = "manual" | "tasks" | "milestones";

export type HabitFrequency = "daily" | "weekdays" | "custom";

export type HabitStatus = "active" | "archived";

export type FocusMode = "focus" | "short_break" | "long_break";

export type FocusSessionStatus = "running" | "paused" | "completed" | "cancelled";

export type CalendarViewMode = "month" | "week" | "day";
