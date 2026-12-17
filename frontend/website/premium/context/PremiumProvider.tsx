import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { isPremiumActive, type UserSubscription } from "@max/types";

import { useAuth } from "@/authentication";
import { PremiumContext } from "@/premium/context/premium-context";
import {
  fetchBackendSubscription,
  getPremiumSubscriptionOnce,
  subscribeToUserSubscription,
} from "@/premium/services/premium.service";
import type { PremiumContextValue, PremiumLoadStatus } from "@/premium/types/premium.types";

/**
 * Application-wide Premium entitlement provider.
 *
 * Synchronizes `users/{uid}/subscription/current` from BOTH the authoritative
 * MAX backend (`GET /premium/entitlement`) and the real-time Firestore listener.
 * Intentionally decoupled from workspace state: switching, creating, duplicating,
 * archiving or restoring a workspace never creates, resets or removes Premium.
 */
export function PremiumProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const [subscription, setSubscription] = useState<UserSubscription | null>(null);
  const [status, setStatus] = useState<PremiumLoadStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const activeUidRef = useRef<string | null>(uid);
  const backendVerifiedRef = useRef(false);
  const snapshotReadyRef = useRef(false);

  useEffect(() => {
    activeUidRef.current = uid;
    backendVerifiedRef.current = false;
    snapshotReadyRef.current = false;

    if (!uid) {
      setSubscription(null);
      setStatus("idle");
      setError(null);
      return;
    }

    setSubscription(null);
    setStatus("loading");
    setError(null);

    let active = true;

    // 1. Authoritative backend entitlement read (never blocked by client Firestore cache/rules).
    void fetchBackendSubscription()
      .then((next) => {
        if (!active || activeUidRef.current !== uid) return;
        backendVerifiedRef.current = true;
        setSubscription(next);
        setStatus("ready");
        setError(null);
      })
      .catch((err) => {
        if (!active || activeUidRef.current !== uid) return;
        // Only surface error if the real-time Firestore listener also fails or hasn't succeeded.
        if (!snapshotReadyRef.current) {
          setError(err instanceof Error ? err.message : "Unable to verify Premium status.");
        }
      });

    // 2. Real-time Firestore listener for instant push updates when rules allow client reads.
    const unsubscribe = subscribeToUserSubscription(
      uid,
      (next) => {
        if (!active || activeUidRef.current !== uid) return;
        snapshotReadyRef.current = true;
        setSubscription((prev) => {
          // Never let a stale client cache/free snapshot clobber an active backend entitlement
          // without re-checking the authoritative backend endpoint.
          if (isPremiumActive(prev) && !isPremiumActive(next)) {
            void fetchBackendSubscription()
              .then((verified) => {
                if (active && activeUidRef.current === uid) {
                  setSubscription(verified);
                }
              })
              .catch(() => {
                /* keep existing verified state on transient backend error */
              });
            return prev;
          }
          return next;
        });
        setStatus("ready");
        setError(null);
      },
      (message) => {
        if (!active || activeUidRef.current !== uid) return;
        // Do not overwrite an active backend-verified entitlement with a Firestore listener error.
        if (backendVerifiedRef.current) return;
        setError(message);
        setStatus("error");
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid]);

  const refresh = useCallback(async () => {
    if (!uid) return;
    try {
      const next = await getPremiumSubscriptionOnce(uid);
      if (activeUidRef.current !== uid) return;
      backendVerifiedRef.current = true;
      setSubscription(next);
      setStatus("ready");
      setError(null);
    } catch (err) {
      if (activeUidRef.current !== uid) return;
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
