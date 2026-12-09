import type {
  Habit,
  HabitCompletion,
  HabitHeatmapDay,
  HabitMetrics,
  HabitStats,
} from "@/workspace/habits/types/habit.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export function parseIsoCalendarDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function formatIsoCalendarDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftIsoCalendarDate(iso: string, deltaDays: number): string {
  const date = parseIsoCalendarDate(iso);
  date.setDate(date.getDate() + deltaDays);
  return formatIsoCalendarDate(date);
}

export function getIsoWeekday(iso: string): number {
  return parseIsoCalendarDate(iso).getDay();
}

/** Returns Sunday-Saturday or Monday-Sunday week bounds (Monday-start). */
export function getWeekStartMondayIso(iso: string): string {
  const d = parseIsoCalendarDate(iso);
  const day = d.getDay(); // 0=Sun..6=Sat
  const offset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offset);
  return formatIsoCalendarDate(d);
}

export function isHabitScheduledOnDate(habit: Habit, dateIso: string): boolean {
  if (dateIso < habit.startDate) return false;
  if (habit.frequency === "daily") return true;
  if (habit.frequency === "weekdays") {
    return habit.targetDaysOfWeek.includes(getIsoWeekday(dateIso));
  }
  return true;
}

export function buildCompletionMapForHabit(
  habitId: string,
  completions: readonly HabitCompletion[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of completions) {
    if (item.habitId !== habitId) continue;
    const prev = map.get(item.date) ?? 0;
    map.set(item.date, Math.max(prev, item.count));
  }
  return map;
}

/**
 * Computes frequency-aware current & best streaks directly from stored completion
 * records without generating synthetic completions.
 */
export function computeHabitMetrics(
  habit: Habit,
  completions: readonly HabitCompletion[],
  todayIso: string = getLocalTodayIso(),
): HabitMetrics {
  const countByDate = buildCompletionMapForHabit(habit.id, completions);
  const isCompletedOn = (iso: string) => (countByDate.get(iso) ?? 0) >= habit.dailyTarget;

  const isScheduledToday = isHabitScheduledOnDate(habit, todayIso);
  const todayCount = countByDate.get(todayIso) ?? 0;
  const completedToday = todayCount >= habit.dailyTarget;

  let totalCompletions = 0;
  for (const cnt of countByDate.values()) {
    if (cnt >= habit.dailyTarget) totalCompletions += 1;
  }

  // Weekly progress for current Monday-Sunday week
  const weekStart = getWeekStartMondayIso(todayIso);
  const weekDates = Array.from({ length: 7 }, (_, i) => shiftIsoCalendarDate(weekStart, i));
  let weeklyCompletedCount = 0;
  let weeklyElapsedScheduled = 0;
  for (const d of weekDates) {
    if (isCompletedOn(d)) weeklyCompletedCount += 1;
    if (d <= todayIso && isHabitScheduledOnDate(habit, d)) {
      weeklyElapsedScheduled += 1;
    }
  }

  const weeklyTargetCount =
    habit.frequency === "custom"
      ? habit.weeklyTarget
      : Math.max(1, weeklyElapsedScheduled || habit.weeklyTarget);

  const weeklyRatePercent = Math.min(
    100,
    Math.round((weeklyCompletedCount / Math.max(1, weeklyTargetCount)) * 100),
  );

  // Streak computation per frequency model
  if (habit.frequency === "custom") {
    // Weekly compliance streak
    const completedDaysByWeek = new Map<string, number>();
    for (const [dateIso, cnt] of countByDate.entries()) {
      if (cnt < habit.dailyTarget || dateIso < habit.startDate || dateIso > todayIso) continue;
      const ws = getWeekStartMondayIso(dateIso);
      completedDaysByWeek.set(ws, (completedDaysByWeek.get(ws) ?? 0) + 1);
    }

    const firstWeek = getWeekStartMondayIso(habit.startDate <= todayIso ? habit.startDate : todayIso);
    const currentWeek = getWeekStartMondayIso(todayIso);

    // Walk forward from firstWeek to currentWeek for bestStreak
    let bestStreak = 0;
    let run = 0;
    let cursor = firstWeek;
    let safety = 0;
    while (cursor <= currentWeek && safety < 520) {
      const cnt = completedDaysByWeek.get(cursor) ?? 0;
      if (cnt >= habit.weeklyTarget) {
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else if (cursor !== currentWeek) {
        run = 0;
      }
      cursor = shiftIsoCalendarDate(cursor, 7);
      safety += 1;
    }

    // Current streak: count backwards from currentWeek (if current week not yet at target, start from previous week)
    let currentStreak = 0;
    let backCursor = currentWeek;
    if ((completedDaysByWeek.get(currentWeek) ?? 0) < habit.weeklyTarget) {
      backCursor = shiftIsoCalendarDate(currentWeek, -7);
    }
    safety = 0;
    while (backCursor >= firstWeek && safety < 520) {
      if ((completedDaysByWeek.get(backCursor) ?? 0) >= habit.weeklyTarget) {
        currentStreak += 1;
        backCursor = shiftIsoCalendarDate(backCursor, -7);
      } else {
        break;
      }
      safety += 1;
    }

    return {
      habitId: habit.id,
      isScheduledToday,
      todayCount,
      completedToday,
      currentStreak,
      bestStreak,
      streakUnit: "weeks",
      weeklyCompletedCount,
      weeklyTargetCount: habit.weeklyTarget,
      weeklyRatePercent,
      totalCompletions,
    };
  }

  // Daily or Selected Weekdays streak
  const earliestCompleted = Array.from(countByDate.keys()).sort()[0];
  const scanStart =
    earliestCompleted && earliestCompleted < habit.startDate ? earliestCompleted : habit.startDate;

  let bestStreak = 0;
  let running = 0;
  if (scanStart <= todayIso) {
    let cursor = scanStart;
    let safety = 0;
    while (cursor <= todayIso && safety < 2000) {
      const scheduled =
        habit.frequency === "daily" || habit.targetDaysOfWeek.includes(getIsoWeekday(cursor));
      if (isCompletedOn(cursor)) {
        running += 1;
        if (running > bestStreak) bestStreak = running;
      } else if (scheduled && cursor < todayIso) {
        running = 0;
      }
      cursor = shiftIsoCalendarDate(cursor, 1);
      safety += 1;
    }
  }

  let currentStreak = 0;
  if (scanStart <= todayIso) {
    let backCursor = todayIso;
    let safety = 0;
    while (backCursor >= scanStart && safety < 2000) {
      const scheduled =
        habit.frequency === "daily" || habit.targetDaysOfWeek.includes(getIsoWeekday(backCursor));
      if (isCompletedOn(backCursor)) {
        currentStreak += 1;
      } else if (scheduled && backCursor < todayIso) {
        break;
      } else if (scheduled && backCursor === todayIso) {
        // Today isn't completed yet — don't break yesterday's streak, continue scanning backward
      }
      backCursor = shiftIsoCalendarDate(backCursor, -1);
      safety += 1;
    }
  }

  return {
    habitId: habit.id,
    isScheduledToday,
    todayCount,
    completedToday,
    currentStreak,
    bestStreak,
    streakUnit: "days",
    weeklyCompletedCount,
    weeklyTargetCount:
      habit.frequency === "daily" ? 7 : Math.max(1, habit.targetDaysOfWeek.length),
    weeklyRatePercent,
    totalCompletions,
  };
}

export function buildMonthlyHabitHeatmap(
  habit: Habit,
  completions: readonly HabitCompletion[],
  year: number,
  monthZeroIndexed: number,
  todayIso: string = getLocalTodayIso(),
): HabitHeatmapDay[] {
  const countByDate = buildCompletionMapForHabit(habit.id, completions);
  const daysInMonth = new Date(year, monthZeroIndexed + 1, 0).getDate();
  const result: HabitHeatmapDay[] = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const dateIso = formatIsoCalendarDate(new Date(year, monthZeroIndexed, day));
    const count = countByDate.get(dateIso) ?? 0;
    const beforeStart = dateIso < habit.startDate;
    const isFuture = dateIso > todayIso;
    const scheduled =
      !beforeStart &&
      (habit.frequency === "daily" ||
        habit.frequency === "custom" ||
        habit.targetDaysOfWeek.includes(getIsoWeekday(dateIso)));

    result.push({
      dateIso,
      dayOfMonth: day,
      count,
      dailyTarget: habit.dailyTarget,
      completed: count >= habit.dailyTarget,
      scheduled,
      beforeStart,
      isFuture,
    });
  }

  return result;
}

export function computeHabitStats(
  habits: readonly Habit[],
  completions: readonly HabitCompletion[],
  todayIso: string = getLocalTodayIso(),
): HabitStats {
  const active = habits.filter((h) => h.status === "active");
  const archived = habits.filter((h) => h.status === "archived");

  let scheduledToday = 0;
  let completedToday = 0;
  let topCurrentStreak = 0;
  let bestStreak = 0;
  let rateSum = 0;

  for (const habit of active) {
    const m = computeHabitMetrics(habit, completions, todayIso);
    if (m.isScheduledToday) {
      scheduledToday += 1;
      if (m.completedToday) completedToday += 1;
    }
    if (m.currentStreak > topCurrentStreak) topCurrentStreak = m.currentStreak;
    if (m.bestStreak > bestStreak) bestStreak = m.bestStreak;
    rateSum += m.weeklyRatePercent;
  }

  return {
    totalHabits: habits.length,
    activeHabits: active.length,
    archivedHabits: archived.length,
    scheduledToday,
    completedToday,
    topCurrentStreak,
    bestStreak,
    weeklyConsistencyPercent: active.length > 0 ? Math.round(rateSum / active.length) : 0,
  };
}

