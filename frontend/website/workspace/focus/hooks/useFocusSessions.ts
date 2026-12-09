import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  cancelFocusSession,
  completeFocusSession,
  loadFocusConfig,
  mapFocusError,
  pauseFocusSession,
  resumeFocusSession,
  saveFocusConfig,
  startFocusSession,
  subscribeToFocusSessions,
  updateFocusSessionNotes,
} from "@/workspace/focus/services/focus.service";
import type {
  FocusSession,
  FocusStats,
  FocusTimerConfig,
  StartFocusSessionInput,
} from "@/workspace/focus/types/focus.types";
import {
  computeFocusRemainingSeconds,
  computeFocusStats,
} from "@/workspace/focus/utils/focus-timer";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface UseFocusSessionsResult {
  sessions: FocusSession[];
  activeSession: FocusSession | null;
  remainingSeconds: number;
  config: FocusTimerConfig;
  stats: FocusStats;
  loading: boolean;
  mutating: boolean;
  error: string | null;
  clearError: () => void;
  retry: () => void;
  updateConfig: (next: FocusTimerConfig) => void;
  startSession: (input: StartFocusSessionInput) => Promise<void>;
  pauseSession: () => Promise<void>;
  resumeSession: () => Promise<void>;
  completeNow: (notes?: string) => Promise<void>;
  resetSession: () => Promise<void>;
  saveNotes: (sessionId: string, notes: string) => Promise<void>;
}

export function useFocusSessions(uid: string | null): UseFocusSessionsResult {
  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [config, setConfig] = useState<FocusTimerConfig>(() => loadFocusConfig(uid));
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [mutatingCount, setMutatingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const completingIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setConfig(loadFocusConfig(uid));
  }, [uid]);

  useEffect(() => {
    if (!uid) {
      setSessions([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    const unsub = subscribeToFocusSessions(
      uid,
      (nextSessions) => {
        setSessions(nextSessions);
        setLoading(false);
        setError(null);
      },
      (msg) => {
        setLoading(false);
        setError(msg);
      },
    );
    return () => unsub();
  }, [uid, revision]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.status === "running" || s.status === "paused") ?? null,
    [sessions],
  );

  // Recalculate countdown from persisted timestamps on tick AND visibility restore
  useEffect(() => {
    if (!activeSession || activeSession.status !== "running") {
      setNowMs(Date.now());
      return;
    }

    const syncClock = () => setNowMs(Date.now());
    syncClock();

    const intervalId = window.setInterval(syncClock, 500);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") syncClock();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", syncClock);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", syncClock);
    };
  }, [activeSession]);

  const remainingSeconds = useMemo(() => {
    if (!activeSession) return 0;
    return computeFocusRemainingSeconds(activeSession, nowMs);
  }, [activeSession, nowMs]);

  // Auto-complete exactly once when countdown hits 0
  useEffect(() => {
    if (!uid || !activeSession || activeSession.status !== "running") return;
    if (remainingSeconds > 0) return;
    if (completingIdsRef.current.has(activeSession.id)) return;

    completingIdsRef.current.add(activeSession.id);
    completeFocusSession(uid, activeSession.id)
      .catch((err) => setError(mapFocusError(err)))
      .finally(() => {
        completingIdsRef.current.delete(activeSession.id);
      });
  }, [uid, activeSession, remainingSeconds]);

  const runMutation = useCallback(async (action: () => Promise<void>) => {
    setMutatingCount((c) => c + 1);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(mapFocusError(err));
      throw err;
    } finally {
      setMutatingCount((c) => Math.max(0, c - 1));
    }
  }, []);

  const startSession = useCallback(
    async (input: StartFocusSessionInput) => {
      if (!uid) throw new Error("Sign in to start focus sessions.");
      await runMutation(async () => {
        if (activeSession) {
          await cancelFocusSession(uid, activeSession);
        }
        await startFocusSession(uid, input);
      });
    },
    [uid, activeSession, runMutation],
  );

  const pauseSession = useCallback(async () => {
    if (!uid || !activeSession) return;
    await runMutation(() => pauseFocusSession(uid, activeSession));
  }, [uid, activeSession, runMutation]);

  const resumeSession = useCallback(async () => {
    if (!uid || !activeSession) return;
    await runMutation(() => resumeFocusSession(uid, activeSession));
  }, [uid, activeSession, runMutation]);

  const completeNow = useCallback(
    async (notes?: string) => {
      if (!uid || !activeSession) return;
      if (completingIdsRef.current.has(activeSession.id)) return;
      completingIdsRef.current.add(activeSession.id);
      try {
        await runMutation(async () => {
          await completeFocusSession(uid, activeSession.id, notes);
        });
      } finally {
        completingIdsRef.current.delete(activeSession.id);
      }
    },
    [uid, activeSession, runMutation],
  );

  const resetSession = useCallback(async () => {
    if (!uid || !activeSession) return;
    await runMutation(() => cancelFocusSession(uid, activeSession));
  }, [uid, activeSession, runMutation]);

  const saveNotes = useCallback(
    async (sessionId: string, notes: string) => {
      if (!uid) return;
      await runMutation(() => updateFocusSessionNotes(uid, sessionId, notes));
    },
    [uid, runMutation],
  );

  const updateConfig = useCallback(
    (next: FocusTimerConfig) => {
      setConfig(saveFocusConfig(uid, next));
    },
    [uid],
  );

  const todayIso = getLocalTodayIso();
  const stats = useMemo(() => computeFocusStats(sessions, todayIso), [sessions, todayIso]);

  return {
    sessions,
    activeSession,
    remainingSeconds,
    config,
    stats,
    loading,
    mutating: mutatingCount > 0,
    error,
    clearError: () => setError(null),
    retry: () => setRevision((r) => r + 1),
    updateConfig,
    startSession,
    pauseSession,
    resumeSession,
    completeNow,
    resetSession,
    saveNotes,
  };
}

