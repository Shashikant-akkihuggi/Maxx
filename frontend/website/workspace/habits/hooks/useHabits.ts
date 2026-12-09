import { useCallback, useEffect, useMemo, useState } from "react";

import {
  completeHabitForDate,
  createUserHabit,
  deleteUserHabit,
  mapHabitError,
  subscribeToHabitCompletions,
  subscribeToUserHabits,
  undoHabitCompletionForDate,
  updateUserHabit,
} from "@/workspace/habits/services/habit.service";
import type {
  Habit,
  HabitCompletion,
  HabitInput,
  HabitMetrics,
  HabitStats,
} from "@/workspace/habits/types/habit.types";
import { computeHabitMetrics, computeHabitStats } from "@/workspace/habits/utils/habit-streaks";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface UseHabitsResult {
  habits: Habit[];
  completions: HabitCompletion[];
  metricsByHabit: Map<string, HabitMetrics>;
  stats: HabitStats;
  loading: boolean;
  mutating: boolean;
  error: string | null;
  clearError: () => void;
  retry: () => void;
  createHabit: (input: HabitInput) => Promise<void>;
  updateHabit: (habitId: string, input: HabitInput) => Promise<void>;
  deleteHabit: (habitId: string) => Promise<void>;
  completeForDate: (habit: Habit, dateIso?: string) => Promise<void>;
  undoForDate: (habitId: string, dateIso?: string) => Promise<void>;
}

export function useHabits(uid: string | null): UseHabitsResult {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [completions, setCompletions] = useState<HabitCompletion[]>([]);
  const [habitsLoaded, setHabitsLoaded] = useState(false);
  const [completionsLoaded, setCompletionsLoaded] = useState(false);
  const [mutatingCount, setMutatingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!uid) {
      setHabits([]);
      setCompletions([]);
      setHabitsLoaded(true);
      setCompletionsLoaded(true);
      setError(null);
      return;
    }

    setHabitsLoaded(false);
    setCompletionsLoaded(false);
    setError(null);

    const unsubHabits = subscribeToUserHabits(
      uid,
      (next) => {
        setHabits(next);
        setHabitsLoaded(true);
      },
      (msg) => {
        setHabitsLoaded(true);
        setError(msg);
      },
    );

    const unsubCompletions = subscribeToHabitCompletions(
      uid,
      (next) => {
        setCompletions(next);
        setCompletionsLoaded(true);
      },
      (msg) => {
        setCompletionsLoaded(true);
        setError(msg);
      },
    );

    return () => {
      unsubHabits();
      unsubCompletions();
    };
  }, [uid, revision]);

  const runMutation = useCallback(async (action: () => Promise<void>) => {
    setMutatingCount((c) => c + 1);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(mapHabitError(err));
      throw err;
    } finally {
      setMutatingCount((c) => Math.max(0, c - 1));
    }
  }, []);

  const createHabit = useCallback(
    async (input: HabitInput) => {
      if (!uid) throw new Error("Sign in to create habits.");
      await runMutation(async () => {
        await createUserHabit(uid, input);
      });
    },
    [uid, runMutation],
  );

  const updateHabit = useCallback(
    async (habitId: string, input: HabitInput) => {
      if (!uid) throw new Error("Sign in to update habits.");
      await runMutation(() => updateUserHabit(uid, habitId, input));
    },
    [uid, runMutation],
  );

  const deleteHabit = useCallback(
    async (habitId: string) => {
      if (!uid) throw new Error("Sign in to delete habits.");
      await runMutation(() => deleteUserHabit(uid, habitId));
    },
    [uid, runMutation],
  );

  const completeForDate = useCallback(
    async (habit: Habit, dateIso: string = getLocalTodayIso()) => {
      if (!uid) throw new Error("Sign in to complete habits.");
      await runMutation(() => completeHabitForDate(uid, habit, dateIso));
    },
    [uid, runMutation],
  );

  const undoForDate = useCallback(
    async (habitId: string, dateIso: string = getLocalTodayIso()) => {
      if (!uid) throw new Error("Sign in to undo habit completion.");
      await runMutation(() => undoHabitCompletionForDate(uid, habitId, dateIso, true));
    },
    [uid, runMutation],
  );

  const todayIso = getLocalTodayIso();
  const metricsByHabit = useMemo(() => {
    const map = new Map<string, HabitMetrics>();
    for (const habit of habits) {
      map.set(habit.id, computeHabitMetrics(habit, completions, todayIso));
    }
    return map;
  }, [habits, completions, todayIso]);

  const stats = useMemo(
    () => computeHabitStats(habits, completions, todayIso),
    [habits, completions, todayIso],
  );

  return {
    habits,
    completions,
    metricsByHabit,
    stats,
    loading: Boolean(uid) && (!habitsLoaded || !completionsLoaded),
    mutating: mutatingCount > 0,
    error,
    clearError: () => setError(null),
    retry: () => setRevision((r) => r + 1),
    createHabit,
    updateHabit,
    deleteHabit,
    completeForDate,
    undoForDate,
  };
}

