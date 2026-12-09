import type { GoalPriority, GoalProgressMode, GoalStatus } from "@max/types";

export type { GoalPriority, GoalProgressMode, GoalStatus };

export interface GoalMilestone {
  id: string;
  title: string;
  completed: boolean;
  completedAt: string | null;
}

/** Client representation of a goal stored under `users/{ownerId}/goals/{id}`. */
export interface Goal {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  category: string;
  startDate: string | null;
  targetDate: string | null;
  status: GoalStatus;
  priority: GoalPriority;
  targetValue: number;
  currentValue: number;
  unit: string;
  progressMode: GoalProgressMode;
  milestones: GoalMilestone[];
  createdAt: Date | null;
  updatedAt: Date | null;
  completedAt: Date | null;
}

export interface GoalInput {
  title: string;
  description: string;
  category: string;
  startDate: string | null;
  targetDate: string | null;
  status: GoalStatus;
  priority: GoalPriority;
  targetValue: number;
  currentValue: number;
  unit: string;
  progressMode: GoalProgressMode;
  milestones: GoalMilestone[];
}

export interface GoalProgressBreakdown {
  overallPercent: number;
  manualPercent: number;
  tasksPercent: number | null;
  linkedTaskCount: number;
  completedLinkedTaskCount: number;
  milestonesPercent: number | null;
  milestoneCount: number;
  completedMilestoneCount: number;
  daysRemaining: number | null;
  isOverdue: boolean;
}

export interface GoalStats {
  total: number;
  active: number;
  completed: number;
  paused: number;
  notStarted: number;
  overdue: number;
  averageProgress: number;
  totalMilestones: number;
  completedMilestones: number;
}

export type GoalViewFilter = "all" | "active" | "completed" | "overdue";

