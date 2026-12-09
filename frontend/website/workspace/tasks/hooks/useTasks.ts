import { useCallback, useEffect, useMemo, useState } from "react";

import {
  createUserTask,
  deleteUserTask,
  mapTaskError,
  subscribeToUserTasks,
  toggleUserTaskCompletion,
  updateUserTask,
} from "@/workspace/tasks/services/task.service";
import type { Task, TaskInput, TaskStats } from "@/workspace/tasks/types/task.types";
import {
  computeTaskStats,
  extractTaskCategories,
  getLocalTodayIso,
} from "@/workspace/tasks/utils/task-filters";

export interface UseTasksResult {
  tasks: Task[];
  stats: TaskStats;
  categories: string[];
  loading: boolean;
  mutating: boolean;
  error: string | null;
  clearError: () => void;
  retry: () => void;
  createTask: (input: TaskInput) => Promise<void>;
  updateTask: (taskId: string, input: TaskInput) => Promise<void>;
  toggleComplete: (task: Task) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
}

/**
 * Real-time Firestore task state hook scoped to the signed-in user `uid`.
 * Shared between WorkspaceDashboard and TasksView so only one subscription runs.
 */
export function useTasks(uid: string | null): UseTasksResult {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [mutatingCount, setMutatingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [subscriptionRevision, setSubscriptionRevision] = useState(0);

  useEffect(() => {
    if (!uid) {
      setTasks([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToUserTasks(
      uid,
      (nextTasks) => {
        setTasks(nextTasks);
        setLoading(false);
        setError(null);
      },
      (message) => {
        setLoading(false);
        setError(message);
      },
    );

    return () => {
      unsubscribe();
    };
  }, [uid, subscriptionRevision]);

  const runMutation = useCallback(async (action: () => Promise<void>) => {
    setMutatingCount((count) => count + 1);
    setError(null);
    try {
      await action();
    } catch (err) {
      const message = mapTaskError(err);
      setError(message);
      throw err;
    } finally {
      setMutatingCount((count) => Math.max(0, count - 1));
    }
  }, []);

  const createTask = useCallback(
    async (input: TaskInput) => {
      if (!uid) throw new Error("Sign in to create tasks.");
      await runMutation(async () => {
        await createUserTask(uid, input);
      });
    },
    [uid, runMutation],
  );

  const updateTask = useCallback(
    async (taskId: string, input: TaskInput) => {
      if (!uid) throw new Error("Sign in to update tasks.");
      await runMutation(() => updateUserTask(uid, taskId, input));
    },
    [uid, runMutation],
  );

  const toggleComplete = useCallback(
    async (task: Task) => {
      if (!uid) throw new Error("Sign in to update tasks.");
      await runMutation(() => toggleUserTaskCompletion(uid, task));
    },
    [uid, runMutation],
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (!uid) throw new Error("Sign in to delete tasks.");
      await runMutation(() => deleteUserTask(uid, taskId));
    },
    [uid, runMutation],
  );

  const clearError = useCallback(() => setError(null), []);
  const retry = useCallback(() => setSubscriptionRevision((rev) => rev + 1), []);

  const todayIso = getLocalTodayIso();
  const stats = useMemo(() => computeTaskStats(tasks, todayIso), [tasks, todayIso]);
  const categories = useMemo(() => extractTaskCategories(tasks), [tasks]);

  return {
    tasks,
    stats,
    categories,
    loading,
    mutating: mutatingCount > 0,
    error,
    clearError,
    retry,
    createTask,
    updateTask,
    toggleComplete,
    deleteTask,
  };
}

