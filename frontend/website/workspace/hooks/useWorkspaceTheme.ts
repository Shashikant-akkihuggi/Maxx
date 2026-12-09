import { useContext } from "react";

import { WorkspaceThemeContext } from "@/workspace/context/workspace-theme-context";
import type { WorkspaceThemeContextValue } from "@/workspace/types/workspace.types";

export function useWorkspaceTheme(): WorkspaceThemeContextValue {
  const ctx = useContext(WorkspaceThemeContext);
  if (!ctx) {
    throw new Error("useWorkspaceTheme must be used within a WorkspaceThemeProvider.");
  }
  return ctx;
}

