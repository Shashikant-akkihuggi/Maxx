/**
 * Shared domain types used across frontend, backend and AI engine.
 * Communication shapes live in @max/contracts.
 */

export type WorkspaceKind = "prebuilt" | "custom";

export interface Workspace {
  id: string;
  ownerId: string;
  name: string;
  kind: WorkspaceKind;
  createdAt: string;
  updatedAt: string;
}

export type TaskStatus = "todo" | "in_progress" | "completed";

export type TaskPriority = "low" | "medium" | "high" | "urgent";

export type GoalStatus = "not_started" | "in_progress" | "completed" | "paused";

export type GoalPriority = "low" | "medium" | "high" | "urgent";

export type GoalProgressMode = "manual" | "tasks" | "milestones";

export type HabitFrequency = "daily" | "weekdays" | "custom";

export type HabitStatus = "active" | "archived";

export type FocusMode = "focus" | "short_break" | "long_break";

export type FocusSessionStatus = "running" | "paused" | "completed" | "cancelled";

export type CalendarViewMode = "month" | "week" | "day";
