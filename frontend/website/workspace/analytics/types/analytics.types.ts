export type AnalyticsTimeframe = "daily" | "weekly" | "monthly";

export interface DailyActivityPoint {
  dateIso: string;
  label: string;
  tasksCompleted: number;
  habitsCompleted: number;
  focusMinutes: number;
}

export interface PeriodTrendPoint {
  key: string;
  label: string;
  tasksCompleted: number;
  habitsCompleted: number;
  focusMinutes: number;
}

export interface ProductivityAnalyticsReport {
  hasAnyRecords: boolean;
  tasks: {
    total: number;
    completed: number;
    pending: number;
    overdue: number;
    completionRate: number;
  };
  goals: {
    total: number;
    active: number;
    completed: number;
    averageProgress: number;
    totalMilestones: number;
    completedMilestones: number;
    milestoneCompletionRate: number;
  };
  habits: {
    activeHabits: number;
    habitCompletionRate: number;
    topCurrentStreak: number;
    bestStreak: number;
    weeklyConsistency: number;
    monthlyConsistency: number;
  };
  focus: {
    totalFocusMinutes: number;
    dailyFocusMinutes: number;
    weeklyFocusMinutes: number;
    completedSessions: number;
    averageSessionMinutes: number;
  };
  dailyActivity7d: DailyActivityPoint[];
  weeklyTrends6w: PeriodTrendPoint[];
  monthlyTrends4m: PeriodTrendPoint[];
}

