import { useContext } from "react";

import { AuthContext } from "@/authentication/context/auth-context";
import type { AuthContextValue } from "@/authentication/types/auth.types";

/** Accesses the current authentication state and auth actions from `AuthProvider`. */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}

