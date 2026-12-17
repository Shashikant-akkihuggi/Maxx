import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { isPremiumActive, type UserSubscription } from "@max/types";

import { useAuth } from "@/authentication";
import { PremiumContext } from "@/premium/context/premium-context";
import {
  getPremiumSubscriptionOnce,
  subscribeToUserSubscription,
} from "@/premium/services/premium.service";
import type { PremiumContextValue, PremiumLoadStatus } from "@/premium/types/premium.types";

/**
 * Application-wide Premium entitlement provider.
 *
 * Reads `users/{uid}/subscription/current` for the signed-in Firebase user and
 * is intentionally decoupled from workspace state: switching, creating,
 * duplicating, archiving or restoring a workspace never creates, resets or
 * removes Premium. The same entitlement is returned on any authenticated device.
 */
export function PremiumProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const [subscription, setSubscription] = useState<UserSubscription | null>(null);
  const [status, setStatus] = useState<PremiumLoadStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      setSubscription(null);
      setStatus("idle");
      setError(null);
      return;
    }

    setStatus("loading");
    setError(null);

    const unsubscribe = subscribeToUserSubscription(
      uid,
      (next) => {
        setSubscription(next);
        setStatus("ready");
        setError(null);
      },
      (message) => {
        setError(message);
        setStatus("error");
      },
    );

    return () => {
      unsubscribe();
    };
  }, [uid]);

  const refresh = useCallback(async () => {
    if (!uid) return;
    try {
      const next = await getPremiumSubscriptionOnce(uid);
      setSubscription(next);
      setStatus("ready");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to refresh Premium status.");
      setStatus("error");
    }
  }, [uid]);

  const value = useMemo<PremiumContextValue>(
    () => ({
      subscription,
      isPremium: isPremiumActive(subscription),
      status,
      error,
      refresh,
    }),
    [subscription, status, error, refresh],
  );

  return <PremiumContext.Provider value={value}>{children}</PremiumContext.Provider>;
}
