import type { FocusMode, FocusSessionStatus } from "@max/types";

export type { FocusMode, FocusSessionStatus };

export interface FocusTimerConfig {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
}

/** Focus session record persisted under `users/{ownerId}/focus-sessions/{id}`. */
export interface FocusSession {
  id: string;
  ownerId: string;
  mode: FocusMode;
  status: FocusSessionStatus;
  plannedDurationSeconds: number;
  completedDurationSeconds: number;
  startedAtMs: number;
  pausedAtMs: number | null;
  accumulatedPausedMs: number;
  date: string;
  taskId: string | null;
  taskTitle: string;
  notes: string;
  createdAt: Date | null;
  updatedAt: Date | null;
  endedAt: Date | null;
}

export interface StartFocusSessionInput {
  mode: FocusMode;
  durationMinutes: number;
  taskId: string | null;
  taskTitle: string;
  notes: string;
}

export interface FocusStats {
  totalCompletedSessions: number;
  totalFocusMinutes: number;
  dailyFocusMinutes: number;
  weeklyFocusMinutes: number;
  averageSessionMinutes: number;
}

