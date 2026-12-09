import { createContext } from "react";

import type { AuthContextValue } from "@/authentication/types/auth.types";

export const AuthContext = createContext<AuthContextValue | null>(null);

