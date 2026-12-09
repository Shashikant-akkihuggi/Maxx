export { HabitsView } from "./components/HabitsView";
export { HabitCard } from "./components/HabitCard";
export { HabitCalendarHeatmap } from "./components/HabitCalendarHeatmap";
export { HabitFormModal } from "./components/HabitFormModal";
export { useHabits } from "./hooks/useHabits";
export {
  buildHabitCompletionDocId,
  completeHabitForDate,
  createUserHabit,
  deleteUserHabit,
  mapHabitError,
  subscribeToHabitCompletions,
  subscribeToUserHabits,
  undoHabitCompletionForDate,
  updateUserHabit,
  validateHabitInput,
} from "./services/habit.service";
export {
  buildMonthlyHabitHeatmap,
  computeHabitMetrics,
  computeHabitStats,
  formatIsoCalendarDate,
  getIsoWeekday,
  getWeekStartMondayIso,
  isHabitScheduledOnDate,
  parseIsoCalendarDate,
  shiftIsoCalendarDate,
} from "./utils/habit-streaks";
export type {
  Habit,
  HabitCompletion,
  HabitFrequency,
  HabitHeatmapDay,
  HabitInput,
  HabitMetrics,
  HabitStats,
  HabitStatus,
} from "./types/habit.types";

