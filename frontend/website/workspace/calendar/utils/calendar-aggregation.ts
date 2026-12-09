import type {
  CalendarEvent,
  CalendarItem,
  CalendarViewMode,
} from "@/workspace/calendar/types/calendar.types";
import type { FocusSession } from "@/workspace/focus/types/focus.types";
import type { Goal } from "@/workspace/goals/types/goal.types";
import type { Habit, HabitCompletion } from "@/workspace/habits/types/habit.types";
import {
  formatIsoCalendarDate,
  getWeekStartMondayIso,
  isHabitScheduledOnDate,
  parseIsoCalendarDate,
  shiftIsoCalendarDate,
} from "@/workspace/habits/utils/habit-streaks";
import type { Task } from "@/workspace/tasks/types/task.types";

/**
 * Generates a 35 or 42-day Monday-start month calendar grid cleanly using local calendar dates.
 */
export function getMonthGridDates(anchorIso: string): string[] {
  const anchor = parseIsoCalendarDate(anchorIso);
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const firstWeekdayMon = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(
    anchor.getFullYear(),
    anchor.getMonth(),
    1 - firstWeekdayMon,
  );
  const daysInMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
  const totalCells = firstWeekdayMon + daysInMonth > 35 ? 42 : 35;

  return Array.from({ length: totalCells }, (_, i) => {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    return formatIsoCalendarDate(d);
  });
}

export function getWeekDates(anchorIso: string): string[] {
  const monday = getWeekStartMondayIso(anchorIso);
  return Array.from({ length: 7 }, (_, i) => shiftIsoCalendarDate(monday, i));
}

export function shiftAnchorDate(
  anchorIso: string,
  mode: CalendarViewMode,
  direction: -1 | 1,
): string {
  const d = parseIsoCalendarDate(anchorIso);
  if (mode === "month") {
    return formatIsoCalendarDate(new Date(d.getFullYear(), d.getMonth() + direction, 1));
  }
  if (mode === "week") {
    return shiftIsoCalendarDate(anchorIso, direction * 7);
  }
  return shiftIsoCalendarDate(anchorIso, direction);
}

/**
 * Projects Tasks, Goals, Habits, Focus Sessions, and Calendar Events into a unified
 * item map keyed by `YYYY-MM-DD` without duplicating source Firestore documents.
 */
export function buildCalendarItemsByDate(params: {
  rangeDates: readonly string[];
  events: readonly CalendarEvent[];
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  habitCompletions: readonly HabitCompletion[];
  focusSessions: readonly FocusSession[];
}): Map<string, CalendarItem[]> {
  const {
    rangeDates,
    events,
    tasks,
    goals,
    habits,
    habitCompletions,
    focusSessions,
  } = params;

  const byDate = new Map<string, CalendarItem[]>();
  for (const d of rangeDates) {
    byDate.set(d, []);
  }
  if (rangeDates.length === 0) return byDate;

  const rangeStart = rangeDates[0];
  const rangeEnd = rangeDates[rangeDates.length - 1];

  const completionLookup = new Map<string, number>();
  for (const c of habitCompletions) {
    completionLookup.set(`${c.habitId}_${c.date}`, c.count);
  }

  // 1. Custom Calendar Events (including multi-day)
  for (const ev of events) {
    if (ev.endDate < rangeStart || ev.date > rangeEnd) continue;
    const timeLabel = ev.allDay
      ? "All day"
      : ev.startTime && ev.endTime
        ? `${ev.startTime}–${ev.endTime}`
        : ev.startTime ?? "Timed";
    for (const d of rangeDates) {
      if (d >= ev.date && d <= ev.endDate) {
        byDate.get(d)?.push({
          id: `event-${ev.id}-${d}`,
          kind: "event",
          date: ev.date,
          endDate: ev.endDate,
          title: ev.title,
          subtitle: ev.description || "Calendar event",
          timeLabel,
          allDay: ev.allDay,
          startTime: ev.startTime,
          sourceEvent: ev,
        });
      }
    }
  }

  // 2. Tasks with dueDate
  for (const task of tasks) {
    if (!task.dueDate || task.dueDate < rangeStart || task.dueDate > rangeEnd) continue;
    byDate.get(task.dueDate)?.push({
      id: `task-${task.id}`,
      kind: "task",
      date: task.dueDate,
      endDate: task.dueDate,
      title: task.title,
      subtitle: `Task · ${task.priority}`,
      timeLabel: task.dueTime ?? "Due",
      allDay: !task.dueTime,
      startTime: task.dueTime,
      completed: task.status === "completed",
      sourceTask: task,
    });
  }

  // 3. Goal deadlines
  for (const goal of goals) {
    if (!goal.targetDate || goal.targetDate < rangeStart || goal.targetDate > rangeEnd) continue;
    byDate.get(goal.targetDate)?.push({
      id: `goal-${goal.id}`,
      kind: "goal",
      date: goal.targetDate,
      endDate: goal.targetDate,
      title: goal.title,
      subtitle: `Goal deadline · ${goal.status.replace("_", " ")}`,
      timeLabel: "Deadline",
      allDay: true,
      startTime: null,
      completed: goal.status === "completed",
      sourceGoal: goal,
    });
  }

  // 4. Active Habit schedules projected dynamically onto visible range
  const activeHabits = habits.filter((h) => h.status === "active");
  for (const dateIso of rangeDates) {
    for (const habit of activeHabits) {
      if (!isHabitScheduledOnDate(habit, dateIso)) continue;
      const doneCount = completionLookup.get(`${habit.id}_${dateIso}`) ?? 0;
      const completed = doneCount >= habit.dailyTarget;
      byDate.get(dateIso)?.push({
        id: `habit-${habit.id}-${dateIso}`,
        kind: "habit",
        date: dateIso,
        endDate: dateIso,
        title: habit.title,
        subtitle: completed ? "Habit completed" : "Scheduled habit",
        timeLabel: `${doneCount}/${habit.dailyTarget}`,
        allDay: true,
        startTime: null,
        completed,
        sourceHabit: habit,
      });
    }
  }

  // 5. Completed Focus Sessions
  for (const session of focusSessions) {
    if (session.status !== "completed" || session.date < rangeStart || session.date > rangeEnd) {
      continue;
    }
    const mins = Math.max(1, Math.round(session.completedDurationSeconds / 60));
    const startDate = new Date(session.startedAtMs);
    const hh = String(startDate.getHours()).padStart(2, "0");
    const mm = String(startDate.getMinutes()).padStart(2, "0");
    byDate.get(session.date)?.push({
      id: `focus-${session.id}`,
      kind: "focus",
      date: session.date,
      endDate: session.date,
      title: session.taskTitle ? `Focus: ${session.taskTitle}` : `Focus block (${mins}m)`,
      subtitle: `${session.mode.replace("_", " ")} · ${mins} min`,
      timeLabel: `${hh}:${mm} (${mins}m)`,
      allDay: false,
      startTime: `${hh}:${mm}`,
      completed: true,
      sourceFocus: session,
    });
  }

  // Sort items chronologically within each day (all-day items first, then timed by HH:mm)
  for (const items of byDate.values()) {
    items.sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
      return a.kind.localeCompare(b.kind);
    });
  }

  return byDate;
}

