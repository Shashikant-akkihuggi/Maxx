import type {
  Task,
  TaskFilterState,
  TaskPriority,
  TaskStats,
} from "@/workspace/tasks/types/task.types";

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/** Returns today's local calendar date formatted as `YYYY-MM-DD`. */
export function getLocalTodayIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isTaskOverdue(task: Task, todayIso: string = getLocalTodayIso()): boolean {
  return task.status !== "completed" && task.dueDate !== null && task.dueDate < todayIso;
}

export function isTaskDueToday(task: Task, todayIso: string = getLocalTodayIso()): boolean {
  return task.dueDate === todayIso;
}

export function isTaskUpcoming(task: Task, todayIso: string = getLocalTodayIso()): boolean {
  return task.status !== "completed" && task.dueDate !== null && task.dueDate > todayIso;
}

/** Derives real aggregate task statistics directly from Firestore task records. */
export function computeTaskStats(
  tasks: readonly Task[],
  todayIso: string = getLocalTodayIso(),
): TaskStats {
  let completed = 0;
  let pending = 0;
  let overdue = 0;
  let dueToday = 0;

  for (const task of tasks) {
    if (task.status === "completed") {
      completed += 1;
    } else {
      pending += 1;
      if (task.dueDate !== null) {
        if (task.dueDate < todayIso) overdue += 1;
        else if (task.dueDate === todayIso) dueToday += 1;
      }
    }
  }

  return {
    total: tasks.length,
    completed,
    pending,
    overdue,
    dueToday,
  };
}

/** Returns sorted unique non-empty category names across the user's tasks. */
export function extractTaskCategories(tasks: readonly Task[]): string[] {
  const set = new Set<string>();
  for (const task of tasks) {
    if (task.category.trim().length > 0) {
      set.add(task.category.trim());
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function compareDatesNullable(a: Task, b: Task): number {
  if (a.dueDate === null && b.dueDate === null) return 0;
  if (a.dueDate === null) return 1;
  if (b.dueDate === null) return -1;
  const dateCmp = a.dueDate.localeCompare(b.dueDate);
  if (dateCmp !== 0) return dateCmp;

  if (a.dueTime === null && b.dueTime === null) return 0;
  if (a.dueTime === null) return 1;
  if (b.dueTime === null) return -1;
  return a.dueTime.localeCompare(b.dueTime);
}

function compareCreatedDesc(a: Task, b: Task): number {
  const timeA = a.createdAt ? a.createdAt.getTime() : Number.MAX_SAFE_INTEGER;
  const timeB = b.createdAt ? b.createdAt.getTime() : Number.MAX_SAFE_INTEGER;
  return timeB - timeA;
}

/** Applies view, priority, status, category, title search, and sort order. */
export function filterAndSortTasks(
  tasks: readonly Task[],
  filters: TaskFilterState,
  todayIso: string = getLocalTodayIso(),
): Task[] {
  const query = filters.search.trim().toLowerCase();

  const filtered = tasks.filter((task) => {
    switch (filters.view) {
      case "today":
        if (!isTaskDueToday(task, todayIso)) return false;
        break;
      case "upcoming":
        if (!isTaskUpcoming(task, todayIso)) return false;
        break;
      case "overdue":
        if (!isTaskOverdue(task, todayIso)) return false;
        break;
      case "completed":
        if (task.status !== "completed") return false;
        break;
      case "all":
        break;
    }

    if (filters.priority !== "all" && task.priority !== filters.priority) {
      return false;
    }

    if (filters.status !== "all" && task.status !== filters.status) {
      return false;
    }

    if (filters.category !== "all" && task.category !== filters.category) {
      return false;
    }

    if (query.length > 0 && !task.title.toLowerCase().includes(query)) {
      return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case "dueDate": {
        const dueCmp = compareDatesNullable(a, b);
        if (dueCmp !== 0) return dueCmp;
        const prioCmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        return prioCmp !== 0 ? prioCmp : compareCreatedDesc(a, b);
      }
      case "priority": {
        const prioCmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (prioCmp !== 0) return prioCmp;
        const dueCmp = compareDatesNullable(a, b);
        return dueCmp !== 0 ? dueCmp : compareCreatedDesc(a, b);
      }
      case "createdAt":
      default:
        return compareCreatedDesc(a, b);
    }
  });
}

/** Formats a `YYYY-MM-DD` string and optional `HH:mm` for crisp display. */
export function formatTaskDueLabel(
  dueDate: string | null,
  dueTime: string | null,
  todayIso: string = getLocalTodayIso(),
): string | null {
  if (!dueDate) return null;

  let datePart: string;
  if (dueDate === todayIso) {
    datePart = "Today";
  } else {
    const [year, month, day] = dueDate.split("-").map(Number);
    const dateObj = new Date(year, month - 1, day);
    datePart = dateObj.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: year !== new Date().getFullYear() ? "numeric" : undefined,
    });
  }

  return dueTime ? `${datePart} · ${dueTime}` : datePart;
}

