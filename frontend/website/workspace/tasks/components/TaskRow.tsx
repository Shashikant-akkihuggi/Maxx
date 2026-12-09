import { Button, cn } from "@max/ui";

import { PriorityBadge, StatusBadge } from "@/workspace/tasks/components/TaskBadge";
import type { Task } from "@/workspace/tasks/types/task.types";
import { formatTaskDueLabel, isTaskOverdue } from "@/workspace/tasks/utils/task-filters";

export interface TaskRowProps {
  task: Task;
  todayIso: string;
  goalTitle?: string | null;
  disabled?: boolean;
  onToggleComplete: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
}

export function TaskRow({
  task,
  todayIso,
  goalTitle = null,
  disabled = false,
  onToggleComplete,
  onEdit,
  onDelete,
}: TaskRowProps) {
  const isCompleted = task.status === "completed";
  const overdue = isTaskOverdue(task, todayIso);
  const dueLabel = formatTaskDueLabel(task.dueDate, task.dueTime, todayIso);

  return (
    <div
      data-testid={`task-row-${task.id}`}
      className="group flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/35 sm:flex-row sm:items-start sm:justify-between"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggleComplete(task)}
          aria-label={
            isCompleted ? `Reopen task "${task.title}"` : `Mark task "${task.title}" complete`
          }
          aria-pressed={isCompleted}
          data-testid={`task-toggle-${task.id}`}
          className={cn(
            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
            isCompleted
              ? "border-primary bg-primary text-primary-foreground"
              : "border-input bg-[hsl(var(--input-background,var(--card)))] hover:border-primary",
          )}
        >
          {isCompleted && (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path d="M5 12.5 9.5 17 19 7" />
            </svg>
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "text-sm font-medium",
                isCompleted ? "text-muted-foreground line-through" : "text-foreground",
              )}
            >
              {task.title}
            </span>
            <PriorityBadge priority={task.priority} />
            <StatusBadge status={task.status} />
          </div>

          {task.description && (
            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {task.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-muted-foreground">
            {dueLabel && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-medium",
                  overdue
                    ? "border-destructive/50 bg-destructive/10 text-destructive"
                    : "border-border bg-background-secondary text-muted-foreground",
                )}
              >
                {overdue ? `Overdue · ${dueLabel}` : dueLabel}
              </span>
            )}

            {goalTitle && (
              <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-medium text-primary">
                Goal: {goalTitle}
              </span>
            )}

            {task.category && (
              <span className="rounded border border-border bg-background-secondary px-1.5 py-0.5 font-medium text-foreground">
                {task.category}
              </span>
            )}

            {task.tags.map((tag) => (
              <span
                key={tag}
                className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] text-muted-foreground"
              >
                #{tag}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 pl-8 sm:pl-0">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => onEdit(task)}
          data-testid={`task-edit-${task.id}`}
          className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
        >
          Edit
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => onDelete(task)}
          data-testid={`task-delete-${task.id}`}
          className="h-7 px-2.5 text-xs text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
        >
          Delete
        </Button>
      </div>
    </div>
  );
}

