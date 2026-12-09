import type {
  Goal,
  GoalMilestone,
  GoalProgressBreakdown,
  GoalStats,
} from "@/workspace/goals/types/goal.types";
import type { Task } from "@/workspace/tasks/types/task.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

/**
 * Computes goal progress cleanly without double-counting:
 * `overallPercent` uses the goal's selected `progressMode` (falling back
 * cleanly if the chosen source has 0 linked tasks or milestones yet),
 * while manual, task, and milestone metrics remain separately inspectable.
 */
export function computeGoalProgress(
  goal: Goal,
  linkedTasks: readonly Task[],
  todayIso: string = getLocalTodayIso(),
): GoalProgressBreakdown {
  const manualPercent =
    goal.targetValue > 0 ? clampPercent((goal.currentValue / goal.targetValue) * 100) : 0;

  const linkedTaskCount = linkedTasks.length;
  const completedLinkedTaskCount = linkedTasks.filter((t) => t.status === "completed").length;
  const tasksPercent =
    linkedTaskCount > 0 ? clampPercent((completedLinkedTaskCount / linkedTaskCount) * 100) : null;

  const milestoneCount = goal.milestones.length;
  const completedMilestoneCount = goal.milestones.filter((m) => m.completed).length;
  const milestonesPercent =
    milestoneCount > 0
      ? clampPercent((completedMilestoneCount / milestoneCount) * 100)
      : null;

  let overallPercent: number;
  if (goal.status === "completed") {
    overallPercent = 100;
  } else if (goal.progressMode === "tasks") {
    overallPercent = tasksPercent ?? 0;
  } else if (goal.progressMode === "milestones") {
    overallPercent = milestonesPercent ?? 0;
  } else {
    overallPercent = manualPercent;
  }

  const daysRemaining = goal.targetDate ? diffDaysIso(todayIso, goal.targetDate) : null;
  const isOverdue =
    goal.status !== "completed" && goal.targetDate !== null && goal.targetDate < todayIso;

  return {
    overallPercent,
    manualPercent,
    tasksPercent,
    linkedTaskCount,
    completedLinkedTaskCount,
    milestonesPercent,
    milestoneCount,
    completedMilestoneCount,
    daysRemaining,
    isOverdue,
  };
}

export function extractGoalCategories(goals: readonly Goal[]): string[] {
  const set = new Set<string>();
  for (const goal of goals) {
    if (goal.category.trim()) set.add(goal.category.trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function computeGoalStats(
  goals: readonly Goal[],
  tasks: readonly Task[],
  todayIso: string = getLocalTodayIso(),
): GoalStats {
  let active = 0;
  let completed = 0;
  let paused = 0;
  let notStarted = 0;
  let overdue = 0;
  let progressSum = 0;
  let totalMilestones = 0;
  let completedMilestones = 0;

  for (const goal of goals) {
    const linked = tasks.filter((task) => task.goalId === goal.id);
    const breakdown = computeGoalProgress(goal, linked, todayIso);

    if (goal.status === "completed") completed += 1;
    else if (goal.status === "in_progress") active += 1;
    else if (goal.status === "paused") paused += 1;
    else notStarted += 1;

    if (breakdown.isOverdue) overdue += 1;
    progressSum += breakdown.overallPercent;
    totalMilestones += breakdown.milestoneCount;
    completedMilestones += breakdown.completedMilestoneCount;
  }

  return {
    total: goals.length,
    active,
    completed,
    paused,
    notStarted,
    overdue,
    averageProgress: goals.length > 0 ? Math.round(progressSum / goals.length) : 0,
    totalMilestones,
    completedMilestones,
  };
}

export function goalToInput(
  goal: Goal,
  overrides?: Partial<{
    milestones: GoalMilestone[];
    status: Goal["status"];
    currentValue: number;
  }>,
) {
  return {
    title: goal.title,
    description: goal.description,
    category: goal.category,
    startDate: goal.startDate,
    targetDate: goal.targetDate,
    status: overrides?.status ?? goal.status,
    priority: goal.priority,
    targetValue: goal.targetValue,
    currentValue: overrides?.currentValue ?? goal.currentValue,
    unit: goal.unit,
    progressMode: goal.progressMode,
    milestones: overrides?.milestones ?? goal.milestones,
  };
}

