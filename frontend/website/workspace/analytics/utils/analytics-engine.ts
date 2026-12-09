import type {
  DailyActivityPoint,
  PeriodTrendPoint,
  ProductivityAnalyticsReport,
} from "@/workspace/analytics/types/analytics.types";
import type { FocusSession } from "@/workspace/focus/types/focus.types";
import { computeFocusStats } from "@/workspace/focus/utils/focus-timer";
import type { Goal } from "@/workspace/goals/types/goal.types";
import { computeGoalStats } from "@/workspace/goals/utils/goal-progress";
import type { Habit, HabitCompletion } from "@/workspace/habits/types/habit.types";
import {
  buildCompletionMapForHabit,
  computeHabitStats,
  formatIsoCalendarDate,
  getWeekStartMondayIso,
  isHabitScheduledOnDate,
  parseIsoCalendarDate,
  shiftIsoCalendarDate,
} from "@/workspace/habits/utils/habit-streaks";
import type { Task } from "@/workspace/tasks/types/task.types";
import { computeTaskStats, getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

function toLocalDateIso(date: Date | null): string | null {
  if (!date) return null;
  return formatIsoCalendarDate(date);
}

function computeMonthlyHabitConsistency(
  habits: readonly Habit[],
  completions: readonly HabitCompletion[],
  todayIso: string,
): number {
  const active = habits.filter((h) => h.status === "active");
  if (active.length === 0) return 0;

  let scheduledSlots = 0;
  let completedSlots = 0;

  for (const habit of active) {
    const map = buildCompletionMapForHabit(habit.id, completions);
    for (let offset = 29; offset >= 0; offset--) {
      const dayIso = shiftIsoCalendarDate(todayIso, -offset);
      if (isHabitScheduledOnDate(habit, dayIso)) {
        scheduledSlots += 1;
        if ((map.get(dayIso) ?? 0) >= habit.dailyTarget) {
          completedSlots += 1;
        }
      }
    }
  }

  return scheduledSlots > 0 ? Math.round((completedSlots / scheduledSlots) * 100) : 0;
}

/**
 * Computes complete workspace analytics strictly from real Firestore records.
 * Returns zeroed metrics and empty trend bars whenever no records exist.
 */
export function computeProductivityAnalytics(params: {
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  habitCompletions: readonly HabitCompletion[];
  focusSessions: readonly FocusSession[];
  todayIso?: string;
}): ProductivityAnalyticsReport {
  const {
    tasks,
    goals,
    habits,
    habitCompletions,
    focusSessions,
    todayIso = getLocalTodayIso(),
  } = params;

  const taskStats = computeTaskStats(tasks, todayIso);
  const taskCompletionRate =
    taskStats.total > 0 ? Math.round((taskStats.completed / taskStats.total) * 100) : 0;

  const goalStats = computeGoalStats(goals, tasks, todayIso);
  const milestoneCompletionRate =
    goalStats.totalMilestones > 0
      ? Math.round((goalStats.completedMilestones / goalStats.totalMilestones) * 100)
      : 0;

  const habitStats = computeHabitStats(habits, habitCompletions, todayIso);
  const monthlyConsistency = computeMonthlyHabitConsistency(habits, habitCompletions, todayIso);

  const focusStats = computeFocusStats(focusSessions, todayIso);

  // Build quick lookup maps by local YYYY-MM-DD
  const completedTaskDateByDay = new Map<string, number>();
  for (const task of tasks) {
    if (task.status !== "completed") continue;
    const dIso = toLocalDateIso(task.completedAt) ?? task.dueDate;
    if (!dIso) continue;
    completedTaskDateByDay.set(dIso, (completedTaskDateByDay.get(dIso) ?? 0) + 1);
  }

  const habitCompletedByDay = new Map<string, number>();
  const habitById = new Map(habits.map((h) => [h.id, h]));
  for (const c of habitCompletions) {
    const habit = habitById.get(c.habitId);
    const target = habit?.dailyTarget ?? 1;
    if (c.count >= target) {
      habitCompletedByDay.set(c.date, (habitCompletedByDay.get(c.date) ?? 0) + 1);
    }
  }

  const focusMinutesByDay = new Map<string, number>();
  for (const session of focusSessions) {
    if (session.mode !== "focus" || session.status !== "completed") continue;
    const mins = Math.round(session.completedDurationSeconds / 60);
    focusMinutesByDay.set(session.date, (focusMinutesByDay.get(session.date) ?? 0) + mins);
  }

  // Last 7 days daily activity
  const dailyActivity7d: DailyActivityPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dIso = shiftIsoCalendarDate(todayIso, -offset);
    const dObj = parseIsoCalendarDate(dIso);
    dailyActivity7d.push({
      dateIso: dIso,
      label: dObj.toLocaleDateString(undefined, { weekday: "short" }),
      tasksCompleted: completedTaskDateByDay.get(dIso) ?? 0,
      habitsCompleted: habitCompletedByDay.get(dIso) ?? 0,
      focusMinutes: focusMinutesByDay.get(dIso) ?? 0,
    });
  }

  // Last 6 weeks trends
  const currentWeekMonday = getWeekStartMondayIso(todayIso);
  const weeklyTrends6w: PeriodTrendPoint[] = [];
  for (let w = 5; w >= 0; w--) {
    const wkStart = shiftIsoCalendarDate(currentWeekMonday, -w * 7);
    let tasksCompleted = 0;
    let habitsCompleted = 0;
    let focusMinutes = 0;
    for (let i = 0; i < 7; i++) {
      const d = shiftIsoCalendarDate(wkStart, i);
      tasksCompleted += completedTaskDateByDay.get(d) ?? 0;
      habitsCompleted += habitCompletedByDay.get(d) ?? 0;
      focusMinutes += focusMinutesByDay.get(d) ?? 0;
    }
    weeklyTrends6w.push({
      key: wkStart,
      label: wkStart.slice(5),
      tasksCompleted,
      habitsCompleted,
      focusMinutes,
    });
  }

  // Last 4 months trends
  const anchor = parseIsoCalendarDate(todayIso);
  const monthlyTrends4m: PeriodTrendPoint[] = [];
  for (let mOffset = 3; mOffset >= 0; mOffset--) {
    const mDate = new Date(anchor.getFullYear(), anchor.getMonth() - mOffset, 1);
    const ym = `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, "0")}`;
    let tasksCompleted = 0;
    let habitsCompleted = 0;
    let focusMinutes = 0;

    for (const [dIso, count] of completedTaskDateByDay.entries()) {
      if (dIso.startsWith(ym)) tasksCompleted += count;
    }
    for (const [dIso, count] of habitCompletedByDay.entries()) {
      if (dIso.startsWith(ym)) habitsCompleted += count;
    }
    for (const [dIso, mins] of focusMinutesByDay.entries()) {
      if (dIso.startsWith(ym)) focusMinutes += mins;
    }

    monthlyTrends4m.push({
      key: ym,
      label: mDate.toLocaleDateString(undefined, { month: "short" }),
      tasksCompleted,
      habitsCompleted,
      focusMinutes,
    });
  }

  const hasAnyRecords =
    tasks.length > 0 ||
    goals.length > 0 ||
    habits.length > 0 ||
    habitCompletions.length > 0 ||
    focusSessions.length > 0;

  return {
    hasAnyRecords,
    tasks: {
      total: taskStats.total,
      completed: taskStats.completed,
      pending: taskStats.pending,
      overdue: taskStats.overdue,
      completionRate: taskCompletionRate,
    },
    goals: {
      total: goalStats.total,
      active: goalStats.active,
      completed: goalStats.completed,
      averageProgress: goalStats.averageProgress,
      totalMilestones: goalStats.totalMilestones,
      completedMilestones: goalStats.completedMilestones,
      milestoneCompletionRate,
    },
    habits: {
      activeHabits: habitStats.activeHabits,
      habitCompletionRate: habitStats.weeklyConsistencyPercent,
      topCurrentStreak: habitStats.topCurrentStreak,
      bestStreak: habitStats.bestStreak,
      weeklyConsistency: habitStats.weeklyConsistencyPercent,
      monthlyConsistency,
    },
    focus: {
      totalFocusMinutes: focusStats.totalFocusMinutes,
      dailyFocusMinutes: focusStats.dailyFocusMinutes,
      weeklyFocusMinutes: focusStats.weeklyFocusMinutes,
      completedSessions: focusStats.totalCompletedSessions,
      averageSessionMinutes: focusStats.averageSessionMinutes,
    },
    dailyActivity7d,
    weeklyTrends6w,
    monthlyTrends4m,
  };
}

