import { useCallback, useEffect, useMemo, useState } from "react";

import {
  buildCoachSnapshot,
  computeClientObservedSummary,
  getCurrentUserIdToken,
  probeAiCoachStatus,
  requestAiCoachGuidance,
} from "@/workspace/ai-coach/services/ai-coach.service";
import type {
  AiCoachModelStatus,
  AiCoachObservedSummary,
  AiCoachTurn,
} from "@/workspace/ai-coach/types/ai-coach.types";
import type { FocusSession } from "@/workspace/focus/types/focus.types";
import type { Goal } from "@/workspace/goals/types/goal.types";
import type { Habit, HabitMetrics } from "@/workspace/habits/types/habit.types";
import type { Task } from "@/workspace/tasks/types/task.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface UseAiCoachResult {
  backendReachable: boolean;
  modelStatus: AiCoachModelStatus | null;
  statusError: string | null;
  checkingStatus: boolean;
  observed: AiCoachObservedSummary;
  turns: AiCoachTurn[];
  submitting: boolean;
  refreshStatus: () => Promise<void>;
  askCoach: (prompt: string) => Promise<void>;
}

export function useAiCoach(params: {
  uid: string | null;
  workspaceId: string;
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  metricsByHabit: Map<string, HabitMetrics>;
  focusSessions: readonly FocusSession[];
}): UseAiCoachResult {
  const { uid, workspaceId, tasks, goals, habits, metricsByHabit, focusSessions } = params;

  const [backendReachable, setBackendReachable] = useState(false);
  const [modelStatus, setModelStatus] = useState<AiCoachModelStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [turns, setTurns] = useState<AiCoachTurn[]>([]);

  const todayIso = getLocalTodayIso();

  const observed = useMemo(
    () =>
      computeClientObservedSummary({
        tasks,
        goals,
        habits,
        metricsByHabit,
        focusSessions,
        todayIso,
      }),
    [tasks, goals, habits, metricsByHabit, focusSessions, todayIso],
  );

  const refreshStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const probe = await probeAiCoachStatus();
      setBackendReachable(probe.backendReachable);
      setModelStatus(probe.modelStatus);
      setStatusError(probe.error);
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const askCoach = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt || submitting) return;

      setSubmitting(true);
      const createdAtIso = new Date().toISOString();
      const id = `turn_${Date.now()}`;

      try {
        const idToken = uid ? await getCurrentUserIdToken() : null;
        if (!uid || !idToken) {
          setTurns((prev) => [
            {
              id,
              prompt,
              createdAtIso,
              status: "backend_unreachable",
              generatedWithAi: false,
              model: modelStatus?.configuredModel ?? "qwen2.5:1.5b",
              unavailableReason: "Sign in to request AI coaching.",
              observed,
              aiGuidance: "",
              suggestedPriorities: [],
            },
            ...prev,
          ]);
          return;
        }

        const snapshot = buildCoachSnapshot({
          tasks,
          goals,
          habits,
          metricsByHabit,
          focusSessions,
          todayIso,
        });

        const result = await requestAiCoachGuidance({
          idToken,
          request: {
            workspaceId,
            prompt,
            todayIso,
            snapshot,
          },
        });

        if (!result.reachable) {
          setTurns((prev) => [
            {
              id,
              prompt,
              createdAtIso,
              status: "backend_unreachable",
              generatedWithAi: false,
              model: modelStatus?.configuredModel ?? "qwen2.5:1.5b",
              unavailableReason: result.error,
              observed,
              aiGuidance: "",
              suggestedPriorities: [],
            },
            ...prev,
          ]);
          return;
        }

        const data = result.data;
        setBackendReachable(true);
        setTurns((prev) => [
          {
            id,
            prompt,
            createdAtIso,
            status: data.status,
            generatedWithAi: data.generatedWithAi,
            model: data.model,
            unavailableReason: data.unavailableReason,
            observed: data.observed,
            aiGuidance: data.aiGuidance,
            suggestedPriorities: data.suggestedPriorities,
          },
          ...prev,
        ]);
      } finally {
        setSubmitting(false);
      }
    },
    [
      submitting,
      uid,
      workspaceId,
      tasks,
      goals,
      habits,
      metricsByHabit,
      focusSessions,
      todayIso,
      observed,
      modelStatus,
    ],
  );

  return {
    backendReachable,
    modelStatus,
    statusError,
    checkingStatus,
    observed,
    turns,
    submitting,
    refreshStatus,
    askCoach,
  };
}
