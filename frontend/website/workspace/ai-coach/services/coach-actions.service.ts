import type {
  AiCoachExecutedActionResult,
  AiCoachPlannedAction,
} from "@/workspace/ai-coach/types/ai-coach.types";
import type { CalendarEventInput } from "@/workspace/calendar/types/calendar.types";
import type { Goal, GoalInput } from "@/workspace/goals/types/goal.types";
import { mapGoalError } from "@/workspace/goals/services/goal.service";
import type { Habit, HabitInput } from "@/workspace/habits/types/habit.types";
import { mapHabitError } from "@/workspace/habits/services/habit.service";
import type { Task, TaskInput } from "@/workspace/tasks/types/task.types";
import { mapTaskError } from "@/workspace/tasks/services/task.service";
import { WORKSPACE_MODULES } from "@/workspace/data/modules";
import { mapCalendarError } from "@/workspace/calendar/services/calendar.service";
import type { WorkspaceModuleId } from "@/workspace/types/workspace.types";

export interface CoachActionExecutors {
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  createTask: (input: TaskInput) => Promise<string>;
  updateTask: (taskId: string, input: TaskInput) => Promise<void>;
  toggleTaskComplete: (task: Task) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  createGoal: (input: GoalInput) => Promise<string>;
  updateGoal: (goalId: string, input: GoalInput) => Promise<void>;
  createHabit: (input: HabitInput) => Promise<string>;
  updateHabit: (habitId: string, input: HabitInput) => Promise<void>;
  completeHabitForDate: (habit: Habit, dateIso?: string) => Promise<void>;
  undoHabitForDate: (habitId: string, dateIso?: string) => Promise<void>;
  createCalendarEvent: (input: CalendarEventInput) => Promise<string>;
  navigateToModule?: (moduleId: WorkspaceModuleId) => void;
}

/**
 * Executes backend-validated tool actions against the real existing Firestore
 * workspace hooks/services. Only confirms success after real service resolution.
 */
export async function executeCoachPlannedActions(
  plannedActions: readonly AiCoachPlannedAction[],
  executors: CoachActionExecutors,
): Promise<{
  results: AiCoachExecutedActionResult[];
  createdRefs: { tasks: string[]; goals: string[]; habits: string[]; events: string[] };
  messageMarkdown: string;
}> {
  const results: AiCoachExecutedActionResult[] = [];
  const createdRefs = {
    tasks: [] as string[],
    goals: [] as string[],
    habits: [] as string[],
    events: [] as string[],
  };

  for (const action of plannedActions) {
    const p = action.params;
    try {
      switch (action.tool) {
        case "create_task": {
          const id = await executors.createTask({
            title: String(p.title ?? ""),
            description: String(p.description ?? ""),
            status: (p.status as TaskInput["status"]) ?? "todo",
            priority: (p.priority as TaskInput["priority"]) ?? "medium",
            category: String(p.category ?? ""),
            tags: Array.isArray(p.tags) ? (p.tags as string[]) : [],
            dueDate: p.dueDate ? String(p.dueDate) : null,
            dueTime: p.dueTime ? String(p.dueTime) : null,
            goalId: p.goalId ? String(p.goalId) : null,
          });
          if (id) createdRefs.tasks.push(id);
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: id });
          break;
        }

        case "update_task": {
          const taskId = String(p.taskId ?? "");
          const existing = executors.tasks.find((t) => t.id === taskId);
          if (!existing) throw new Error("Task could not be found in your workspace.");
          await executors.updateTask(taskId, {
            title: existing.title,
            description: existing.description,
            status: (p.status as TaskInput["status"]) ?? existing.status,
            priority: (p.priority as TaskInput["priority"]) ?? existing.priority,
            category: typeof p.category === "string" ? p.category : existing.category,
            tags: existing.tags,
            dueDate: "dueDate" in p ? (p.dueDate ? String(p.dueDate) : null) : existing.dueDate,
            dueTime: existing.dueTime,
            goalId: existing.goalId,
          });
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: taskId });
          break;
        }

        case "complete_task":
        case "reopen_task": {
          const taskId = String(p.taskId ?? "");
          const existing = executors.tasks.find((t) => t.id === taskId);
          if (!existing) throw new Error("Task could not be found in your workspace.");
          const wantComplete = action.tool === "complete_task";
          if ((existing.status === "completed") !== wantComplete) {
            await executors.toggleTaskComplete(existing);
          }
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: taskId });
          break;
        }

        case "delete_task": {
          const taskId = String(p.taskId ?? "");
          await executors.deleteTask(taskId);
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: taskId });
          break;
        }

        case "create_goal": {
          const id = await executors.createGoal({
            title: String(p.title ?? ""),
            description: String(p.description ?? ""),
            category: String(p.category ?? ""),
            startDate: p.startDate ? String(p.startDate) : null,
            targetDate: p.targetDate ? String(p.targetDate) : null,
            status: (p.status as GoalInput["status"]) ?? "in_progress",
            priority: (p.priority as GoalInput["priority"]) ?? "medium",
            targetValue: Number(p.targetValue ?? 100),
            currentValue: Number(p.currentValue ?? 0),
            unit: String(p.unit ?? "%"),
            progressMode: (p.progressMode as GoalInput["progressMode"]) ?? "manual",
            milestones: [],
          });
          if (id) createdRefs.goals.push(id);
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: id });
          break;
        }

        case "update_goal": {
          const goalId = String(p.goalId ?? "");
          const existing = executors.goals.find((g) => g.id === goalId);
          if (!existing) throw new Error("Goal could not be found in your workspace.");
          await executors.updateGoal(goalId, {
            title: existing.title,
            description: existing.description,
            category: existing.category,
            startDate: existing.startDate,
            targetDate: "targetDate" in p ? (p.targetDate ? String(p.targetDate) : null) : existing.targetDate,
            status: (p.status as GoalInput["status"]) ?? existing.status,
            priority: existing.priority,
            targetValue: existing.targetValue,
            currentValue:
              typeof p.currentValue === "number" ? p.currentValue : existing.currentValue,
            unit: existing.unit,
            progressMode: existing.progressMode,
            milestones: existing.milestones,
          });
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: goalId });
          break;
        }

        case "create_habit": {
          const id = await executors.createHabit({
            title: String(p.title ?? ""),
            description: String(p.description ?? ""),
            category: String(p.category ?? ""),
            frequency: (p.frequency as HabitInput["frequency"]) ?? "daily",
            targetDaysOfWeek: Array.isArray(p.targetDaysOfWeek)
              ? (p.targetDaysOfWeek as number[])
              : [0, 1, 2, 3, 4, 5, 6],
            weeklyTarget: Number(p.weeklyTarget ?? 7),
            dailyTarget: Number(p.dailyTarget ?? 1),
            startDate: String(p.startDate ?? ""),
            status: "active",
          });
          if (id) createdRefs.habits.push(id);
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: id });
          break;
        }

        case "update_habit": {
          const habitId = String(p.habitId ?? "");
          const existing = executors.habits.find((h) => h.id === habitId);
          if (!existing) throw new Error("Habit could not be found in your workspace.");
          await executors.updateHabit(habitId, {
            title: existing.title,
            description: existing.description,
            category: existing.category,
            frequency: existing.frequency,
            targetDaysOfWeek: existing.targetDaysOfWeek,
            weeklyTarget: existing.weeklyTarget,
            dailyTarget: existing.dailyTarget,
            startDate: existing.startDate,
            status: (p.status as HabitInput["status"]) ?? existing.status,
          });
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: habitId });
          break;
        }

        case "complete_habit_today": {
          const habitId = String(p.habitId ?? "");
          const existing = executors.habits.find((h) => h.id === habitId);
          if (!existing) throw new Error("Habit could not be found in your workspace.");
          await executors.completeHabitForDate(existing, p.dateIso ? String(p.dateIso) : undefined);
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: habitId });
          break;
        }

        case "undo_habit_today": {
          const habitId = String(p.habitId ?? "");
          await executors.undoHabitForDate(habitId, p.dateIso ? String(p.dateIso) : undefined);
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: habitId });
          break;
        }

        case "create_calendar_event": {
          const id = await executors.createCalendarEvent({
            title: String(p.title ?? ""),
            description: String(p.description ?? ""),
            date: String(p.date ?? ""),
            endDate: String(p.endDate ?? p.date ?? ""),
            allDay: Boolean(p.allDay ?? true),
            startTime: p.startTime ? String(p.startTime) : null,
            endTime: p.endTime ? String(p.endTime) : null,
            linkedTaskId: p.linkedTaskId ? String(p.linkedTaskId) : null,
            linkedGoalId: p.linkedGoalId ? String(p.linkedGoalId) : null,
          });
          if (id) createdRefs.events.push(id);
          results.push({ tool: action.tool, status: "succeeded", summary: action.summary, recordId: id });
          break;
        }

        case "navigate_to_module": {
          const moduleId = String(p.moduleId ?? "") as WorkspaceModuleId;
          const meta = WORKSPACE_MODULES.find((m) => m.id === moduleId);
          if (!meta) throw new Error(`Unsupported workspace module: ${moduleId}`);
          if (!executors.navigateToModule) {
            throw new Error("Workspace navigation handler is not connected.");
          }
          executors.navigateToModule(meta.id);
          results.push({
            tool: action.tool,
            status: "succeeded",
            summary: `Opening ${meta.label}...`,
          });
          break;
        }
      }
    } catch (err) {
      let friendly = err instanceof Error ? err.message : "Action failed.";
      if (action.tool.includes("task")) friendly = mapTaskError(err);
      else if (action.tool.includes("goal")) friendly = mapGoalError(err);
      else if (action.tool.includes("habit")) friendly = mapHabitError(err);
      else if (action.tool.includes("calendar")) friendly = mapCalendarError(err);

      results.push({
        tool: action.tool,
        status: "failed",
        summary: action.summary,
        error: friendly,
      });
    }
  }

  const succeeded = results.filter((r) => r.status === "succeeded");
  const failed = results.filter((r) => r.status === "failed");

  const lines: string[] = [];
  if (succeeded.length > 0) {
    lines.push("Completed in your workspace:");
    for (const s of succeeded) lines.push(`- **${s.summary}**`);
  }
  if (failed.length > 0) {
    lines.push(succeeded.length > 0 ? "\nFailed actions:" : "Could not complete the requested action:");
    for (const f of failed) lines.push(`- ${f.summary}: ${f.error}`);
  }

  return {
    results,
    createdRefs,
    messageMarkdown: lines.join("\n"),
  };
}

