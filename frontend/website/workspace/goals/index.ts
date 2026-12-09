export { GoalsView } from "./components/GoalsView";
export { GoalCard } from "./components/GoalCard";
export { GoalFormModal } from "./components/GoalFormModal";
export { useGoals } from "./hooks/useGoals";
export {
  createUserGoal,
  deleteUserGoal,
  mapGoalError,
  subscribeToUserGoals,
  updateUserGoal,
  validateGoalInput,
} from "./services/goal.service";
export {
  computeGoalProgress,
  computeGoalStats,
  extractGoalCategories,
  goalToInput,
} from "./utils/goal-progress";
export type {
  Goal,
  GoalInput,
  GoalMilestone,
  GoalPriority,
  GoalProgressBreakdown,
  GoalProgressMode,
  GoalStats,
  GoalStatus,
  GoalViewFilter,
} from "./types/goal.types";

