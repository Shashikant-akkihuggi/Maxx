import { createContext } from "react";

import type { WorkspaceThemeContextValue } from "@/workspace/types/workspace.types";

export const WorkspaceThemeContext = createContext<WorkspaceThemeContextValue | null>(null);

