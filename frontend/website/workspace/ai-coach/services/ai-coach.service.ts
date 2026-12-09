import type {
  AiCoachModelStatus,
  AiCoachObservedSummary,
  AiCoachOrchestrationRequest,
  AiCoachOrchestrationResponse,
} from "@max/contracts";

import { getFirebaseAuth } from "@/lib/firebase";
import type { FocusSession } from "@/workspace/focus/types/focus.types";
import { computeFocusStats } from "@/workspace/focus/utils/focus-timer";
import type { Goal } from "@/workspace/goals/types/goal.types";
import { computeGoalProgress } from "@/workspace/goals/utils/goal-progress";
import type { Habit, HabitMetrics } from "@/workspace/habits/types/habit.types";
import type { Task } from "@/workspace/tasks/types/task.types";
import { isTaskDueToday, isTaskOverdue } from "@/workspace/tasks/utils/task-filters";

export function getBackendBaseUrl(): string {
  const raw = import.meta.env.VITE_API_BASE_URL;
  return typeof raw === "string" && raw.trim().length > 0
    ? raw.trim().replace(/\/+$/, "")
    : "http://localhost:8000";
}

export function buildCoachSnapshot(params: {
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  metricsByHabit: Map<string, HabitMetrics>;
  focusSessions: readonly FocusSession[];
  todayIso: string;
}): AiCoachOrchestrationRequest["snapshot"] {
  const { tasks, goals, habits, metricsByHabit, focusSessions } = params;

  return {
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      category: t.category,
      dueDate: t.dueDate,
      goalId: t.goalId,
    })),
    goals: goals.map((g) => {
      const linked = tasks.filter((t) => t.goalId === g.id);
      const breakdown = computeGoalProgress(g, linked);
      return {
        id: g.id,
        title: g.title,
        status: g.status,
        priority: g.priority,
        progressPercent: breakdown.overallPercent,
        targetDate: g.targetDate,
      };
    }),
    habits: habits.map((h) => {
      const m = metricsByHabit.get(h.id);
      return {
        id: h.id,
        title: h.title,
        frequency: h.frequency,
        status: h.status,
        currentStreak: m?.currentStreak ?? 0,
        bestStreak: m?.bestStreak ?? 0,
        weeklyRate: m?.weeklyRatePercent ?? 0,
      };
    }),
    focusSessions: focusSessions.map((s) => ({
      id: s.id,
      mode: s.mode,
      status: s.status,
      durationMinutes: Math.round(s.completedDurationSeconds / 60),
      date: s.date,
      taskId: s.taskId,
    })),
  };
}

/**
 * Deterministic client-side observed summary matching `ai-engine` logic,
 * strictly grounded in real Firestore records (never invents AI text).
 */
export function computeClientObservedSummary(params: {
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  metricsByHabit: Map<string, HabitMetrics>;
  focusSessions: readonly FocusSession[];
  todayIso: string;
}): AiCoachObservedSummary {
  const { tasks, goals, habits, metricsByHabit, focusSessions, todayIso } = params;

  const pendingTasks = tasks.filter((t) => t.status !== "completed");
  const overdue = pendingTasks.filter((t) => isTaskOverdue(t, todayIso));
  const dueToday = pendingTasks.filter((t) => isTaskDueToday(t, todayIso));

  const activeGoals = goals.filter((g) => g.status === "in_progress" || g.status === "not_started");
  const completedGoals = goals.filter((g) => g.status === "completed");
  const goalSummaries = goals.slice(0, 8).map((g) => {
    const linked = tasks.filter((t) => t.goalId === g.id);
    return {
      title: g.title,
      status: g.status,
      progressPercent: computeGoalProgress(g, linked, todayIso).overallPercent,
      targetDate: g.targetDate,
    };
  });

  const activeHabits = habits.filter((h) => h.status === "active");
  const habitConsistencyPercent =
    activeHabits.length > 0
      ? Math.round(
          activeHabits.reduce(
            (sum, h) => sum + (metricsByHabit.get(h.id)?.weeklyRatePercent ?? 0),
            0,
          ) / activeHabits.length,
        )
      : 0;
  const topHabitStreak = activeHabits.reduce(
    (max, h) => Math.max(max, metricsByHabit.get(h.id)?.currentStreak ?? 0),
    0,
  );

  const focusStats = computeFocusStats(focusSessions, todayIso);

  const observedPatterns: string[] = [];
  if (overdue.length > 0) {
    observedPatterns.push(`${overdue.length} pending task(s) are past their due date.`);
  }
  if (dueToday.length > 0) {
    observedPatterns.push(`${dueToday.length} pending task(s) are due today (${todayIso}).`);
  }
  if (activeHabits.length > 0) {
    observedPatterns.push(
      `Weekly habit consistency is ${habitConsistencyPercent}% across ${activeHabits.length} active habit(s).`,
    );
  }
  if (focusStats.totalCompletedSessions > 0) {
    observedPatterns.push(
      `${focusStats.totalCompletedSessions} completed focus session(s) totaling ${focusStats.totalFocusMinutes} min.`,
    );
  }
  if (
    tasks.length === 0 &&
    goals.length === 0 &&
    habits.length === 0 &&
    focusSessions.length === 0
  ) {
    observedPatterns.push("No tasks, goals, habits, or focus sessions are recorded yet.");
  }

  return {
    todayIso,
    totalTasks: tasks.length,
    completedTasks: tasks.length - pendingTasks.length,
    pendingTasks: pendingTasks.length,
    dueTodayTasks: dueToday.length,
    overdueTasks: overdue.length,
    overdueTaskTitles: overdue.slice(0, 6).map((t) => t.title),
    dueTodayTaskTitles: dueToday.slice(0, 6).map((t) => t.title),
    activeGoals: activeGoals.length,
    completedGoals: completedGoals.length,
    goalSummaries,
    activeHabits: activeHabits.length,
    habitConsistencyPercent,
    topHabitStreak,
    completedFocusSessions: focusStats.totalCompletedSessions,
    totalFocusMinutes: focusStats.totalFocusMinutes,
    dailyFocusMinutes: focusStats.dailyFocusMinutes,
    weeklyFocusMinutes: focusStats.weeklyFocusMinutes,
    observedPatterns,
  };
}

export interface ProbeStatusResult {
  backendReachable: boolean;
  modelStatus: AiCoachModelStatus | null;
  error: string | null;
}

export async function probeAiCoachStatus(): Promise<ProbeStatusResult> {
  const baseUrl = getBackendBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/ai-coach/status`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return {
        backendReachable: true,
        modelStatus: null,
        error: `Backend API responded with status ${res.status}.`,
      };
    }
    const modelStatus = (await res.json()) as AiCoachModelStatus;
    return {
      backendReachable: true,
      modelStatus,
      error: null,
    };
  } catch {
    return {
      backendReachable: false,
      modelStatus: null,
      error: `MAX Backend API (${baseUrl}) is unreachable. Start FastAPI backend + Ollama to run AI inference.`,
    };
  }
}

export async function getCurrentUserIdToken(): Promise<string | null> {
  const currentUser = getFirebaseAuth().currentUser;
  if (!currentUser) return null;
  return currentUser.getIdToken();
}

export async function requestAiCoachGuidance(params: {
  idToken: string;
  request: AiCoachOrchestrationRequest;
}): Promise<
  | { reachable: true; data: AiCoachOrchestrationResponse }
  | { reachable: false; error: string }
> {
  const baseUrl = getBackendBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/ai-coach/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify(params.request),
    });

    if (!res.ok) {
      let msg = `Backend returned HTTP ${res.status}.`;
      try {
        const body = (await res.json()) as { detail?: { message?: string }; message?: string };
        msg = body.detail?.message ?? body.message ?? msg;
      } catch {
        // ignore JSON parse failure
      }
      return { reachable: false, error: msg };
    }

    const data = (await res.json()) as AiCoachOrchestrationResponse;
    return { reachable: true, data };
  } catch {
    return {
      reachable: false,
      error: `Unable to reach MAX Backend API at ${baseUrl}. AI coaching was not generated.`,
    };
  }
}
