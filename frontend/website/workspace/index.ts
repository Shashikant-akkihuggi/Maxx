export { WorkspacePage } from "./pages/WorkspacePage";
export { WorkspaceOnboardingPage } from "./pages/WorkspaceOnboardingPage";
export { WorkspaceThemeProvider } from "./context/WorkspaceThemeProvider";
export { useWorkspaceTheme } from "./hooks/useWorkspaceTheme";
export { useWorkspaceSession } from "./hooks/useWorkspaceSession";
export { WORKSPACE_MODULES, getWorkspaceModule } from "./data/modules";
export * from "./tasks";
export * from "./goals";
export * from "./habits";
export * from "./focus";
export * from "./calendar";
export * from "./analytics";
export * from "./ai-coach";
export type {
  CustomWorkspaceConfigInput,
  DashboardWidgetId,
  FeatureModuleId,
  UserWorkspaceRecord,
  WorkspaceModuleId,
  WorkspaceModuleMeta,
  WorkspacePageConfig,
  WorkspacePreferences,
  WorkspaceSessionStatus,
  WorkspaceSetupMode,
  WorkspaceSidebarConfig,
  WorkspaceThemeConfig,
  WorkspaceThemeContextValue,
  WorkspaceWidgetPlacement,
  WorkspaceWidgetSize,
} from "./types/workspace.types";

