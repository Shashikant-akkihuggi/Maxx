import type { TaskPriority, TaskStatus } from "@max/types";

export type { TaskPriority, TaskStatus };

/** Client representation of a task persisted under `users/{ownerId}/tasks/{id}`. */
export interface Task {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: string;
  tags: string[];
  /** Local ISO calendar date (`YYYY-MM-DD`) or null if unscheduled. */
  dueDate: string | null;
  /** Optional 24-hour local time (`HH:mm`), only valid when `dueDate` is set. */
  dueTime: string | null;
  /** Optional parent goal id when linked to a goal. */
  goalId: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
  completedAt: Date | null;
}

/** Validated payload passed when creating or updating a task. */
export interface TaskInput {
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: string;
  tags: string[];
  dueDate: string | null;
  dueTime: string | null;
  goalId?: string | null;
}

export type TaskViewFilter = "all" | "today" | "upcoming" | "overdue" | "completed";

export type TaskSortBy = "dueDate" | "priority" | "createdAt";

export interface TaskFilterState {
  view: TaskViewFilter;
  priority: TaskPriority | "all";
  status: TaskStatus | "all";
  category: string;
  search: string;
  sortBy: TaskSortBy;
}

export interface TaskStats {
  total: number;
  completed: number;
  pending: number;
  overdue: number;
  dueToday: number;
}

