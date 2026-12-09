import { useContext } from "react";

import { RouterContext } from "./router-context";
import type { RouterContextValue } from "./router-context";

export function useRouter(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) {
    throw new Error("useRouter must be used within a RouterProvider.");
  }
  return ctx;
}

