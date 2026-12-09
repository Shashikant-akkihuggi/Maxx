import { useCallback, useEffect, useMemo, useState } from "react";

import {
  createUserGoal,
  deleteUserGoal,
  mapGoalError,
  subscribeToUserGoals,
  updateUserGoal,
} from "@/workspace/goals/services/goal.service";
import type {
  Goal,
  GoalInput,
  GoalMilestone,
  GoalStats,
} from "@/workspace/goals/types/goal.types";
import {
  computeGoalStats,
  extractGoalCategories,
  goalToInput,
} from "@/workspace/goals/utils/goal-progress";
import type { Task } from "@/workspace/tasks/types/task.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface UseGoalsResult {
  goals: Goal[];
  stats: GoalStats;
  categories: string[];
  loading: boolean;
  mutating: boolean;
  error: string | null;
  clearError: () => void;
  retry: () => void;
  createGoal: (input: GoalInput) => Promise<void>;
  updateGoal: (goalId: string, input: GoalInput) => Promise<void>;
  deleteGoal: (goalId: string) => Promise<void>;
  addMilestone: (goal: Goal, title: string) => Promise<void>;
  updateMilestone: (goal: Goal, milestoneId: string, title: string) => Promise<void>;
  toggleMilestone: (goal: Goal, milestoneId: string) => Promise<void>;
  deleteMilestone: (goal: Goal, milestoneId: string) => Promise<void>;
}

export function useGoals(uid: string | null, tasks: readonly Task[]): UseGoalsResult {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [mutatingCount, setMutatingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!uid) {
      setGoals([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    const unsub = subscribeToUserGoals(
      uid,
      (nextGoals) => {
        setGoals(nextGoals);
        setLoading(false);
        setError(null);
      },
      (message) => {
        setLoading(false);
        setError(message);
      },
    );
    return () => unsub();
  }, [uid, revision]);

  const runMutation = useCallback(async (action: () => Promise<void>) => {
    setMutatingCount((c) => c + 1);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(mapGoalError(err));
      throw err;
    } finally {
      setMutatingCount((c) => Math.max(0, c - 1));
    }
  }, []);

  const createGoal = useCallback(
    async (input: GoalInput) => {
      if (!uid) throw new Error("Sign in to create goals.");
      await runMutation(async () => {
        await createUserGoal(uid, input);
      });
    },
    [uid, runMutation],
  );

  const updateGoal = useCallback(
    async (goalId: string, input: GoalInput) => {
      if (!uid) throw new Error("Sign in to update goals.");
      await runMutation(() => updateUserGoal(uid, goalId, input));
    },
    [uid, runMutation],
  );

  const deleteGoal = useCallback(
    async (goalId: string) => {
      if (!uid) throw new Error("Sign in to delete goals.");
      await runMutation(() => deleteUserGoal(uid, goalId));
    },
    [uid, runMutation],
  );

  const saveMilestones = useCallback(
    async (goal: Goal, nextMilestones: GoalMilestone[]) => {
      if (!uid) throw new Error("Sign in to update milestones.");
      await runMutation(() =>
        updateUserGoal(uid, goal.id, goalToInput(goal, { milestones: nextMilestones })),
      );
    },
    [uid, runMutation],
  );

  const addMilestone = useCallback(
    async (goal: Goal, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      const milestone: GoalMilestone = {
        id:
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `ms_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: clean,
        completed: false,
        completedAt: null,
      };
      await saveMilestones(goal, [...goal.milestones, milestone]);
    },
    [saveMilestones],
  );

  const updateMilestone = useCallback(
    async (goal: Goal, milestoneId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      const next = goal.milestones.map((m) =>
        m.id === milestoneId ? { ...m, title: clean } : m,
      );
      await saveMilestones(goal, next);
    },
    [saveMilestones],
  );

  const toggleMilestone = useCallback(
    async (goal: Goal, milestoneId: string) => {
      const next = goal.milestones.map((m) => {
        if (m.id !== milestoneId) return m;
        const completed = !m.completed;
        return {
          ...m,
          completed,
          completedAt: completed ? new Date().toISOString() : null,
        };
      });
      await saveMilestones(goal, next);
    },
    [saveMilestones],
  );

  const deleteMilestone = useCallback(
    async (goal: Goal, milestoneId: string) => {
      await saveMilestones(
        goal,
        goal.milestones.filter((m) => m.id !== milestoneId),
      );
    },
    [saveMilestones],
  );

  const todayIso = getLocalTodayIso();
  const stats = useMemo(() => computeGoalStats(goals, tasks, todayIso), [goals, tasks, todayIso]);
  const categories = useMemo(() => extractGoalCategories(goals), [goals]);

  return {
    goals,
    stats,
    categories,
    loading,
    mutating: mutatingCount > 0,
    error,
    clearError: () => setError(null),
    retry: () => setRevision((r) => r + 1),
    createGoal,
    updateGoal,
    deleteGoal,
    addMilestone,
    updateMilestone,
    toggleMilestone,
    deleteMilestone,
  };
}

