export { WorkspacePage } from "./pages/WorkspacePage";
export { WorkspaceThemeProvider } from "./context/WorkspaceThemeProvider";
export { useWorkspaceTheme } from "./hooks/useWorkspaceTheme";
export { WORKSPACE_MODULES, getWorkspaceModule } from "./data/modules";
export * from "./tasks";
export * from "./goals";
export * from "./habits";
export * from "./focus";
export * from "./calendar";
export * from "./analytics";
export * from "./ai-coach";
export type {
  WorkspaceModuleId,
  WorkspaceModuleMeta,
  WorkspacePreferences,
  WorkspaceThemeContextValue,
} from "./types/workspace.types";

