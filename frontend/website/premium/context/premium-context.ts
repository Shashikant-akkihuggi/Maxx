import { createContext } from "react";

import type { PremiumContextValue } from "@/premium/types/premium.types";

/** React context for the app-wide Premium entitlement. */
export const PremiumContext = createContext<PremiumContextValue | null>(null);
