import { useContext } from "react";

import { PremiumContext } from "@/premium/context/premium-context";
import type { PremiumContextValue } from "@/premium/types/premium.types";

/** Access the app-wide Premium entitlement. Available in every workspace type. */
export function usePremium(): PremiumContextValue {
  const context = useContext(PremiumContext);
  if (!context) {
    throw new Error("usePremium must be used within a PremiumProvider.");
  }
  return context;
}
