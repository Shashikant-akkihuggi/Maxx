import type {
  FocusMode,
  FocusSession,
  FocusStats,
  FocusTimerConfig,
} from "@/workspace/focus/types/focus.types";
import { getWeekStartMondayIso, shiftIsoCalendarDate } from "@/workspace/habits/utils/habit-streaks";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export const DEFAULT_FOCUS_CONFIG: FocusTimerConfig = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
};

/**
 * Timestamp-based calculation so background tabs and browser refreshes never drift.
 */
export function computeFocusElapsedSeconds(
  session: Pick<
    FocusSession,
    "status" | "startedAtMs" | "pausedAtMs" | "accumulatedPausedMs" | "plannedDurationSeconds" | "completedDurationSeconds"
  >,
  nowMs: number = Date.now(),
): number {
  if (session.status === "completed") {
    return session.completedDurationSeconds;
  }
  if (session.status === "cancelled") {
    return session.completedDurationSeconds;
  }

  const endMs =
    session.status === "paused" && session.pausedAtMs !== null
      ? session.pausedAtMs
      : nowMs;
  const activeMs = Math.max(0, endMs - session.startedAtMs - session.accumulatedPausedMs);
  return Math.min(session.plannedDurationSeconds, Math.floor(activeMs / 1000));
}

export function computeFocusRemainingSeconds(
  session: Pick<
    FocusSession,
    "status" | "startedAtMs" | "pausedAtMs" | "accumulatedPausedMs" | "plannedDurationSeconds" | "completedDurationSeconds"
  >,
  nowMs: number = Date.now(),
): number {
  if (session.status === "completed" || session.status === "cancelled") return 0;
  const endMs =
    session.status === "paused" && session.pausedAtMs !== null
      ? session.pausedAtMs
      : nowMs;
  const elapsedMs = Math.max(0, endMs - session.startedAtMs - session.accumulatedPausedMs);
  const remainingMs = Math.max(0, session.plannedDurationSeconds * 1000 - elapsedMs);
  return Math.ceil(remainingMs / 1000);
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function getModeDurationMinutes(config: FocusTimerConfig, mode: FocusMode): number {
  switch (mode) {
    case "focus":
      return config.focusMinutes;
    case "short_break":
      return config.shortBreakMinutes;
    case "long_break":
      return config.longBreakMinutes;
  }
}

export function computeFocusStats(
  sessions: readonly FocusSession[],
  todayIso: string = getLocalTodayIso(),
): FocusStats {
  const weekStart = getWeekStartMondayIso(todayIso);
  const weekEnd = shiftIsoCalendarDate(weekStart, 6);

  const completedFocus = sessions.filter(
    (s) => s.mode === "focus" && s.status === "completed",
  );

  let totalSeconds = 0;
  let dailySeconds = 0;
  let weeklySeconds = 0;

  for (const s of completedFocus) {
    totalSeconds += s.completedDurationSeconds;
    if (s.date === todayIso) dailySeconds += s.completedDurationSeconds;
    if (s.date >= weekStart && s.date <= weekEnd) weeklySeconds += s.completedDurationSeconds;
  }

  const totalCompletedSessions = completedFocus.length;
  const totalFocusMinutes = Math.round(totalSeconds / 60);
  const dailyFocusMinutes = Math.round(dailySeconds / 60);
  const weeklyFocusMinutes = Math.round(weeklySeconds / 60);
  const averageSessionMinutes =
    totalCompletedSessions > 0 ? Math.round(totalFocusMinutes / totalCompletedSessions) : 0;

  return {
    totalCompletedSessions,
    totalFocusMinutes,
    dailyFocusMinutes,
    weeklyFocusMinutes,
    averageSessionMinutes,
  };
}

