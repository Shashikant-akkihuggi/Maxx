import { useCallback, useEffect, useState } from "react";

import type {
  AdvancedAiAnalysisResponse,
  AdvancedAiSuggestedMilestoneTask,
} from "@max/contracts";

import {
  AdvancedAiApiError,
  requestAdvancedAiAnalysis,
  updateAdvancedAiStrategyStatus,
} from "@/workspace/advanced-ai/services/advanced-ai.service";
import type { TaskInput } from "@/workspace/tasks/types/task.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface UseAdvancedAiResult {
  report: AdvancedAiAnalysisResponse | null;
  loading: boolean;
  error: string | null;
  premiumDenied: boolean;
  focusGoalId: string | null;
  updatingStrategyId: string | null;
  creatingTaskTitle: string | null;
  createdTaskTitles: string[];
  setFocusGoalId: (goalId: string | null) => void;
  runAnalysis: (options?: {
    prompt?: string;
    focusGoalId?: string | null;
    saveStrategySnapshot?: boolean;
  }) => Promise<void>;
  updateStrategy: (strategyId: string, status: "applied" | "evaluated") => Promise<void>;
  createSuggestedTask: (suggested: AdvancedAiSuggestedMilestoneTask) => Promise<boolean>;
}

export function useAdvancedAi(params: {
  uid: string | null;
  workspaceId: string;
  enabled: boolean;
  createTask: (input: TaskInput) => Promise<string>;
}): UseAdvancedAiResult {
  const { uid, workspaceId, enabled, createTask } = params;
  const [report, setReport] = useState<AdvancedAiAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [premiumDenied, setPremiumDenied] = useState(false);
  const [focusGoalId, setFocusGoalId] = useState<string | null>(null);
  const [updatingStrategyId, setUpdatingStrategyId] = useState<string | null>(null);
  const [creatingTaskTitle, setCreatingTaskTitle] = useState<string | null>(null);
  const [createdTaskTitles, setCreatedTaskTitles] = useState<string[]>([]);

  useEffect(() => {
    setReport(null);
    setError(null);
    setPremiumDenied(false);
    setCreatedTaskTitles([]);
  }, [uid, enabled]);

  const runAnalysis = useCallback(
    async (options?: {
      prompt?: string;
      focusGoalId?: string | null;
      saveStrategySnapshot?: boolean;
    }) => {
      if (!uid || !enabled) return;
      setLoading(true);
      setError(null);
      setPremiumDenied(false);
      try {
        const nextReport = await requestAdvancedAiAnalysis({
          workspaceId,
          todayIso: getLocalTodayIso(),
          prompt: options?.prompt,
          focusGoalId: options?.focusGoalId ?? focusGoalId,
          saveStrategySnapshot: options?.saveStrategySnapshot ?? true,
        });
        setReport(nextReport);
      } catch (err) {
        if (err instanceof AdvancedAiApiError && (err.status === 403 || err.code === "PREMIUM_REQUIRED")) {
          setPremiumDenied(true);
          setReport(null);
          setError(err.message);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to run Advanced AI analysis right now.",
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [uid, enabled, workspaceId, focusGoalId],
  );

  useEffect(() => {
    if (uid && enabled) {
      void runAnalysis({ saveStrategySnapshot: true });
    }
  }, [uid, enabled, workspaceId, runAnalysis]);

  const updateStrategy = useCallback(
    async (strategyId: string, nextStatus: "applied" | "evaluated") => {
      if (!uid || !enabled) return;
      setUpdatingStrategyId(strategyId);
      try {
        const res = await updateAdvancedAiStrategyStatus(strategyId, {
          status: nextStatus,
          todayIso: getLocalTodayIso(),
        });
        setReport((prev) => {
          if (!prev) return prev;
          const replaceItem = (list: typeof prev.personalizedStrategy.currentRecommendations) =>
            list.map((item) => (item.id === strategyId ? res.strategy : item));
          const inHistory = prev.personalizedStrategy.effectivenessHistory.some(
            (item) => item.id === strategyId,
          );
          return {
            ...prev,
            personalizedStrategy: {
              ...prev.personalizedStrategy,
              currentRecommendations: replaceItem(prev.personalizedStrategy.currentRecommendations),
              effectivenessHistory: inHistory
                ? replaceItem(prev.personalizedStrategy.effectivenessHistory)
                : [res.strategy, ...prev.personalizedStrategy.effectivenessHistory],
            },
          };
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to update strategy status.");
      } finally {
        setUpdatingStrategyId(null);
      }
    },
    [uid, enabled],
  );

  const createSuggestedTask = useCallback(
    async (suggested: AdvancedAiSuggestedMilestoneTask): Promise<boolean> => {
      setCreatingTaskTitle(suggested.title);
      try {
        await createTask({
          title: suggested.title,
          description: suggested.rationale,
          status: "todo",
          priority: suggested.priority,
          category: "Goal Plan",
          tags: ["advanced-ai"],
          dueDate: suggested.dueDate,
          dueTime: null,
          goalId: suggested.goalId,
        });
        setCreatedTaskTitles((prev) => [...prev, suggested.title]);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to add task to workspace.");
        return false;
      } finally {
        setCreatingTaskTitle(null);
      }
    },
    [createTask],
  );

  return {
    report,
    loading,
    error,
    premiumDenied,
    focusGoalId,
    updatingStrategyId,
    creatingTaskTitle,
    createdTaskTitles,
    setFocusGoalId,
    runAnalysis,
    updateStrategy,
    createSuggestedTask,
  };
}

