import { useMemo } from "react";

import type { ProductivityAnalyticsReport } from "@/workspace/analytics/types/analytics.types";
import { computeProductivityAnalytics } from "@/workspace/analytics/utils/analytics-engine";
import type { FocusSession } from "@/workspace/focus/types/focus.types";
import type { Goal } from "@/workspace/goals/types/goal.types";
import type { Habit, HabitCompletion } from "@/workspace/habits/types/habit.types";
import type { Task } from "@/workspace/tasks/types/task.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export function useProductivityAnalytics(params: {
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  habitCompletions: readonly HabitCompletion[];
  focusSessions: readonly FocusSession[];
}): ProductivityAnalyticsReport {
  const { tasks, goals, habits, habitCompletions, focusSessions } = params;
  const todayIso = getLocalTodayIso();

  return useMemo(
    () =>
      computeProductivityAnalytics({
        tasks,
        goals,
        habits,
        habitCompletions,
        focusSessions,
        todayIso,
      }),
    [tasks, goals, habits, habitCompletions, focusSessions, todayIso],
  );
}

