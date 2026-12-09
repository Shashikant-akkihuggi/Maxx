import type { HabitFrequency, HabitStatus } from "@max/types";

export type { HabitFrequency, HabitStatus };

/** Client representation of a habit stored under `users/{ownerId}/habits/{id}`. */
export interface Habit {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  category: string;
  frequency: HabitFrequency;
  /** 0 = Sun .. 6 = Sat; populated for `weekdays` frequency. */
  targetDaysOfWeek: number[];
  /** Completions expected per week (7 for daily, days.length for weekdays, 1-7 for custom). */
  weeklyTarget: number;
  /** Completions expected per scheduled day (default 1). */
  dailyTarget: number;
  startDate: string;
  status: HabitStatus;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface HabitInput {
  title: string;
  description: string;
  category: string;
  frequency: HabitFrequency;
  targetDaysOfWeek: number[];
  weeklyTarget: number;
  dailyTarget: number;
  startDate: string;
  status: HabitStatus;
}

/** Single completion record stored at `users/{ownerId}/habit-completions/{habitId}_{date}`. */
export interface HabitCompletion {
  id: string;
  ownerId: string;
  habitId: string;
  date: string;
  count: number;
  notes: string;
  completedAt: Date | null;
  updatedAt: Date | null;
}

export interface HabitMetrics {
  habitId: string;
  isScheduledToday: boolean;
  todayCount: number;
  completedToday: boolean;
  currentStreak: number;
  bestStreak: number;
  streakUnit: "days" | "weeks";
  weeklyCompletedCount: number;
  weeklyTargetCount: number;
  weeklyRatePercent: number;
  totalCompletions: number;
}

export interface HabitStats {
  totalHabits: number;
  activeHabits: number;
  archivedHabits: number;
  scheduledToday: number;
  completedToday: number;
  topCurrentStreak: number;
  bestStreak: number;
  weeklyConsistencyPercent: number;
}

export interface HabitHeatmapDay {
  dateIso: string;
  dayOfMonth: number;
  count: number;
  dailyTarget: number;
  completed: boolean;
  scheduled: boolean;
  beforeStart: boolean;
  isFuture: boolean;
}

