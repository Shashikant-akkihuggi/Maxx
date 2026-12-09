import { Button, Input, cn } from "@max/ui";

import type {
  TaskFilterState,
  TaskPriority,
  TaskSortBy,
  TaskStats,
  TaskStatus,
  TaskViewFilter,
} from "@/workspace/tasks/types/task.types";

export interface TaskToolbarProps {
  filters: TaskFilterState;
  stats: TaskStats;
  upcomingCount: number;
  categories: string[];
  onChangeFilters: (next: Partial<TaskFilterState>) => void;
  onResetFilters: () => void;
  onNewTask: () => void;
}

const SELECT_CLASS =
  "h-8 rounded-md border border-input bg-[hsl(var(--input-background,var(--card)))] px-2.5 text-xs text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function TaskToolbar({
  filters,
  stats,
  upcomingCount,
  categories,
  onChangeFilters,
  onResetFilters,
  onNewTask,
}: TaskToolbarProps) {
  const views: Array<{ id: TaskViewFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: stats.total },
    { id: "today", label: "Today", count: stats.dueToday },
    { id: "upcoming", label: "Upcoming", count: upcomingCount },
    { id: "overdue", label: "Overdue", count: stats.overdue },
    { id: "completed", label: "Completed", count: stats.completed },
  ];

  const hasSecondaryFilters =
    filters.priority !== "all" ||
    filters.status !== "all" ||
    filters.category !== "all" ||
    filters.search.trim().length > 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Task views"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1"
        >
          {views.map((view) => {
            const active = filters.view === view.id;
            return (
              <button
                key={view.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`task-view-${view.id}`}
                onClick={() => onChangeFilters({ view: view.id })}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <span>{view.label}</span>
                <span
                  className={cn(
                    "rounded px-1 text-[10px] tabular-nums",
                    active ? "bg-black/20 text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  {view.count}
                </span>
              </button>
            );
          })}
        </div>

        <Button
          type="button"
          size="sm"
          data-testid="new-task-button"
          onClick={onNewTask}
          className="shrink-0"
        >
          New task
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[180px] flex-1 sm:max-w-xs">
          <Input
            type="search"
            aria-label="Search tasks by title"
            data-testid="task-search-input"
            placeholder="Search by title…"
            value={filters.search}
            onChange={(event) => onChangeFilters({ search: event.target.value })}
            className="h-8 text-xs"
          />
        </div>

        <select
          aria-label="Filter by priority"
          data-testid="task-priority-filter"
          value={filters.priority}
          onChange={(event) =>
            onChangeFilters({ priority: event.target.value as TaskPriority | "all" })
          }
          className={SELECT_CLASS}
        >
          <option value="all">All priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <select
          aria-label="Filter by status"
          data-testid="task-status-filter"
          value={filters.status}
          onChange={(event) =>
            onChangeFilters({ status: event.target.value as TaskStatus | "all" })
          }
          className={SELECT_CLASS}
        >
          <option value="all">All statuses</option>
          <option value="todo">To Do</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
        </select>

        <select
          aria-label="Filter by category"
          data-testid="task-category-filter"
          value={filters.category}
          onChange={(event) => onChangeFilters({ category: event.target.value })}
          className={SELECT_CLASS}
        >
          <option value="all">All categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort tasks"
          data-testid="task-sort-select"
          value={filters.sortBy}
          onChange={(event) => onChangeFilters({ sortBy: event.target.value as TaskSortBy })}
          className={SELECT_CLASS}
        >
          <option value="dueDate">Sort: Due date</option>
          <option value="priority">Sort: Priority</option>
          <option value="createdAt">Sort: Recently created</option>
        </select>

        {hasSecondaryFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onResetFilters}
            className="h-8 px-2.5 text-xs text-muted-foreground"
          >
            Reset
          </Button>
        )}
      </div>
    </div>
  );
}

