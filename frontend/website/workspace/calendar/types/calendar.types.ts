import type { CalendarViewMode } from "@max/types";

import type { FocusSession } from "@/workspace/focus/types/focus.types";
import type { Goal } from "@/workspace/goals/types/goal.types";
import type { Habit } from "@/workspace/habits/types/habit.types";
import type { Task } from "@/workspace/tasks/types/task.types";

export type { CalendarViewMode };

/** Custom event stored under `users/{ownerId}/calendar-events/{id}`. */
export interface CalendarEvent {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  date: string;
  endDate: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  linkedTaskId: string | null;
  linkedGoalId: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CalendarEventInput {
  title: string;
  description: string;
  date: string;
  endDate: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  linkedTaskId: string | null;
  linkedGoalId: string | null;
}

export type CalendarItemKind = "event" | "task" | "goal" | "habit" | "focus";

/** Unified ephemeral display item aggregated from real records without duplication. */
export interface CalendarItem {
  id: string;
  kind: CalendarItemKind;
  date: string;
  endDate: string;
  title: string;
  subtitle: string;
  timeLabel: string;
  allDay: boolean;
  startTime: string | null;
  completed?: boolean;
  sourceEvent?: CalendarEvent;
  sourceTask?: Task;
  sourceGoal?: Goal;
  sourceHabit?: Habit;
  sourceFocus?: FocusSession;
}

