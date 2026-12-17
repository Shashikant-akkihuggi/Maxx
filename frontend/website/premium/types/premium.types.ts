import type { UserSubscription } from "@max/types";

export type { UserSubscription } from "@max/types";

export type PremiumLoadStatus = "idle" | "loading" | "ready" | "error";

/**
 * Application-wide Premium surface. Deliberately independent of workspace state:
 * the same entitlement is available in every workspace type and across devices.
 */
export interface PremiumContextValue {
  /** Canonical entitlement for the signed-in user (free baseline when absent). */
  subscription: UserSubscription | null;
  /** True only when the entitlement is an active paid plan. */
  isPremium: boolean;
  status: PremiumLoadStatus;
  error: string | null;
  /** Re-reads the entitlement document (authoritative one-shot fetch). */
  refresh: () => Promise<void>;
}
