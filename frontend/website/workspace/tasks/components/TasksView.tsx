import { useMemo, useState } from "react";

import { Button, EmptyState, Modal } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { WorkspaceModuleIcon } from "@/workspace/components/WorkspaceModuleIcon";
import { TaskFormModal } from "@/workspace/tasks/components/TaskFormModal";
import { TaskRow } from "@/workspace/tasks/components/TaskRow";
import { TaskToolbar } from "@/workspace/tasks/components/TaskToolbar";
import type { UseTasksResult } from "@/workspace/tasks/hooks/useTasks";
import type { Task, TaskFilterState, TaskInput } from "@/workspace/tasks/types/task.types";
import {
  filterAndSortTasks,
  getLocalTodayIso,
  isTaskUpcoming,
} from "@/workspace/tasks/utils/task-filters";

export interface TasksViewProps {
  taskState: UseTasksResult;
  goals?: Array<{ id: string; title: string }>;
  onBackToDashboard: () => void;
}

const DEFAULT_FILTERS: TaskFilterState = {
  view: "all",
  priority: "all",
  status: "all",
  category: "all",
  search: "",
  sortBy: "dueDate",
};

/**
 * Full-featured Tasks module view: CRUD modal, live Firestore updates,
 * views (All, Today, Upcoming, Overdue, Completed), filtering, sorting, and search.
 */
export function TasksView({ taskState, goals = [], onBackToDashboard }: TasksViewProps) {
  const goalTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of goals) map.set(g.id, g.title);
    return map;
  }, [goals]);

  const {
    tasks,
    stats,
    categories,
    loading,
    mutating,
    error,
    clearError,
    retry,
    createTask,
    updateTask,
    toggleComplete,
    deleteTask,
  } = taskState;

  const [filters, setFilters] = useState<TaskFilterState>(DEFAULT_FILTERS);
  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deletingTask, setDeletingTask] = useState<Task | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  const todayIso = getLocalTodayIso();

  const upcomingCount = useMemo(
    () => tasks.filter((task) => isTaskUpcoming(task, todayIso)).length,
    [tasks, todayIso],
  );

  const visibleTasks = useMemo(
    () => filterAndSortTasks(tasks, filters, todayIso),
    [tasks, filters, todayIso],
  );

  const handleChangeFilters = (patch: Partial<TaskFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleOpenCreate = () => {
    setEditingTask(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (task: Task) => {
    setEditingTask(task);
    setFormOpen(true);
  };

  const handleSaveTask = async (input: TaskInput) => {
    if (editingTask) {
      await updateTask(editingTask.id, input);
    } else {
      await createTask(input);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTask) return;
    setDeletePending(true);
    try {
      await deleteTask(deletingTask.id);
      setDeletingTask(null);
    } finally {
      setDeletePending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
            Back to Dashboard
          </button>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Tasks</h1>
          <p className="text-xs text-muted-foreground">
            {stats.pending} pending · {stats.dueToday} due today · {stats.overdue} overdue ·{" "}
            {stats.completed} completed
          </p>
        </div>
      </div>

      <TaskToolbar
        filters={filters}
        stats={stats}
        upcomingCount={upcomingCount}
        categories={categories}
        onChangeFilters={handleChangeFilters}
        onResetFilters={() =>
          setFilters((prev) => ({
            ...DEFAULT_FILTERS,
            view: prev.view,
          }))
        }
        onNewTask={handleOpenCreate}
      />

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-xs text-destructive"
        >
          <span>{error}</span>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={retry} className="h-7 text-xs">
              Retry
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={clearError} className="h-7 text-xs">
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-border bg-card">
          <SpeederLoader variant="section" label="Loading your tasks…" />
        </div>
      ) : visibleTasks.length === 0 ? (
        tasks.length === 0 ? (
          <EmptyState
            icon={<WorkspaceModuleIcon moduleId="tasks" className="h-5 w-5" />}
            title="No tasks yet"
            description="Create your first task to start organizing work with priorities, categories, and due dates."
            action={
              <Button type="button" size="sm" onClick={handleOpenCreate}>
                Create your first task
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<WorkspaceModuleIcon moduleId="tasks" className="h-5 w-5" />}
            title="No tasks match this view"
            description="Adjust your view tab, filters, or search query to see other tasks."
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setFilters(DEFAULT_FILTERS)}
              >
                Show all tasks
              </Button>
            }
          />
        )
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
          <div className="divide-y divide-border">
            {visibleTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                todayIso={todayIso}
                goalTitle={task.goalId ? (goalTitleMap.get(task.goalId) ?? null) : null}
                disabled={mutating}
                onToggleComplete={toggleComplete}
                onEdit={handleOpenEdit}
                onDelete={setDeletingTask}
              />
            ))}
          </div>
        </div>
      )}

      <TaskFormModal
        open={formOpen}
        initialTask={editingTask}
        existingCategories={categories}
        goals={goals}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSaveTask}
      />

      <Modal
        open={deletingTask !== null}
        onClose={deletePending ? undefined : () => setDeletingTask(null)}
        size="sm"
        title="Delete task"
        description={
          deletingTask
            ? `Are you sure you want to permanently delete "${deletingTask.title}"?`
            : undefined
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={deletePending}
              onClick={() => setDeletingTask(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={deletePending}
              data-testid="confirm-delete-task-button"
              onClick={handleConfirmDelete}
            >
              {deletePending ? "Deleting…" : "Delete task"}
            </Button>
          </>
        }
      />
    </div>
  );
}

