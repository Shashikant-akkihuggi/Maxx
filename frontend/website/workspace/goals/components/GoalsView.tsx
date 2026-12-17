import { useMemo, useState } from "react";

import { Button, EmptyState, Input, Modal, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { WorkspaceModuleIcon } from "@/workspace/components/WorkspaceModuleIcon";
import { GoalCard } from "@/workspace/goals/components/GoalCard";
import { GoalFormModal } from "@/workspace/goals/components/GoalFormModal";
import type { UseGoalsResult } from "@/workspace/goals/hooks/useGoals";
import type { Goal, GoalInput, GoalViewFilter } from "@/workspace/goals/types/goal.types";
import { computeGoalProgress } from "@/workspace/goals/utils/goal-progress";
import { TaskFormModal } from "@/workspace/tasks/components/TaskFormModal";
import type { UseTasksResult } from "@/workspace/tasks/hooks/useTasks";
import type { Task, TaskInput } from "@/workspace/tasks/types/task.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface GoalsViewProps {
  goalState: UseGoalsResult;
  taskState: UseTasksResult;
  onBackToDashboard: () => void;
}

export function GoalsView({ goalState, taskState, onBackToDashboard }: GoalsViewProps) {
  const {
    goals,
    stats,
    categories,
    loading,
    mutating,
    error,
    clearError,
    retry,
    createGoal,
    updateGoal,
    deleteGoal,
    addMilestone,
    updateMilestone,
    toggleMilestone,
    deleteMilestone,
  } = goalState;

  const { tasks, categories: taskCategories, createTask, updateTask, toggleComplete } = taskState;

  const [view, setView] = useState<GoalViewFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [deletingGoal, setDeletingGoal] = useState<Goal | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [taskModalGoal, setTaskModalGoal] = useState<Goal | null>(null);

  const todayIso = getLocalTodayIso();

  const visibleGoals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals.filter((goal) => {
      const linked = tasks.filter((t) => t.goalId === goal.id);
      const breakdown = computeGoalProgress(goal, linked, todayIso);
      if (view === "active" && goal.status !== "in_progress" && goal.status !== "not_started") {
        return false;
      }
      if (view === "completed" && goal.status !== "completed") return false;
      if (view === "overdue" && !breakdown.isOverdue) return false;
      if (categoryFilter !== "all" && goal.category !== categoryFilter) return false;
      if (q && !goal.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [goals, tasks, view, categoryFilter, search, todayIso]);

  const unlinkedTasks = useMemo(() => tasks.filter((t) => !t.goalId), [tasks]);

  const handleSaveGoal = async (input: GoalInput) => {
    if (editingGoal) await updateGoal(editingGoal.id, input);
    else await createGoal(input);
  };

  const handleConfirmDelete = async () => {
    if (!deletingGoal) return;
    setDeletePending(true);
    try {
      await deleteGoal(deletingGoal.id);
      setDeletingGoal(null);
    } finally {
      setDeletePending(false);
    }
  };

  const handleLinkTask = async (goalId: string, task: Task) => {
    await updateTask(task.id, {
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      category: task.category,
      tags: task.tags,
      dueDate: task.dueDate,
      dueTime: task.dueTime,
      goalId,
    });
  };

  const handleUnlinkTask = async (task: Task) => {
    await updateTask(task.id, {
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      category: task.category,
      tags: task.tags,
      dueDate: task.dueDate,
      dueTime: task.dueTime,
      goalId: null,
    });
  };

  const handleCreateLinkedTask = async (input: TaskInput) => {
    await createTask({
      ...input,
      goalId: input.goalId ?? taskModalGoal?.id ?? null,
    });
  };

  const views: Array<{ id: GoalViewFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: stats.total },
    { id: "active", label: "Active", count: stats.active + stats.notStarted },
    { id: "completed", label: "Completion history", count: stats.completed },
    { id: "overdue", label: "Overdue", count: stats.overdue },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            ← Back to Dashboard
          </button>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Goals</h1>
          <p className="text-xs text-muted-foreground">
            {stats.active} active · {stats.completed} completed · {stats.averageProgress}% avg progress ·{" "}
            {stats.completedMilestones}/{stats.totalMilestones} milestones
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          data-testid="new-goal-button"
          onClick={() => {
            setEditingGoal(null);
            setFormOpen(true);
          }}
        >
          New goal
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Goal views"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1"
        >
          {views.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`goal-view-${item.id}`}
                onClick={() => setView(item.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <span>{item.label}</span>
                <span
                  className={cn(
                    "rounded px-1 text-[10px] tabular-nums",
                    active ? "bg-black/20 text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            aria-label="Search goals"
            placeholder="Search goals…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 w-44 text-xs"
          />
          {categories.length > 0 && (
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-8 rounded-md border border-input bg-[hsl(var(--input-background,var(--card)))] px-2.5 text-xs text-foreground"
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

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
          <SpeederLoader variant="section" label="Loading your goals…" />
        </div>
      ) : visibleGoals.length === 0 ? (
        goals.length === 0 ? (
          <EmptyState
            icon={<WorkspaceModuleIcon moduleId="goals" className="h-5 w-5" />}
            title="No goals yet"
            description="Create a measurable goal, break it into milestones, and link tasks without double-counting."
            action={
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingGoal(null);
                  setFormOpen(true);
                }}
              >
                Create your first goal
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<WorkspaceModuleIcon moduleId="goals" className="h-5 w-5" />}
            title="No goals match this view"
            description="Adjust your view filter or search query."
            action={
              <Button type="button" size="sm" variant="outline" onClick={() => setView("all")}>
                Show all goals
              </Button>
            }
          />
        )
      ) : (
        <div className="space-y-4">
          {visibleGoals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              linkedTasks={tasks.filter((t) => t.goalId === goal.id)}
              unlinkedTasks={unlinkedTasks}
              todayIso={todayIso}
              disabled={mutating}
              onEdit={(g) => {
                setEditingGoal(g);
                setFormOpen(true);
              }}
              onDelete={setDeletingGoal}
              onAddMilestone={addMilestone}
              onUpdateMilestone={updateMilestone}
              onToggleMilestone={toggleMilestone}
              onDeleteMilestone={deleteMilestone}
              onCreateTaskForGoal={(g) => setTaskModalGoal(g)}
              onLinkTask={handleLinkTask}
              onUnlinkTask={handleUnlinkTask}
              onToggleTask={toggleComplete}
            />
          ))}
        </div>
      )}

      <GoalFormModal
        open={formOpen}
        initialGoal={editingGoal}
        existingCategories={categories}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSaveGoal}
      />

      <TaskFormModal
        open={taskModalGoal !== null}
        initialTask={null}
        existingCategories={taskCategories}
        goals={goals.map((g) => ({ id: g.id, title: g.title }))}
        defaultGoalId={taskModalGoal?.id ?? null}
        onClose={() => setTaskModalGoal(null)}
        onSubmit={handleCreateLinkedTask}
      />

      <Modal
        open={deletingGoal !== null}
        onClose={deletePending ? undefined : () => setDeletingGoal(null)}
        size="sm"
        title="Delete goal"
        description={
          deletingGoal
            ? `Permanently delete "${deletingGoal.title}"? Linked tasks will remain in your Tasks list.`
            : undefined
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={deletePending}
              onClick={() => setDeletingGoal(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={deletePending}
              onClick={handleConfirmDelete}
            >
              {deletePending ? "Deleting…" : "Delete goal"}
            </Button>
          </>
        }
      />
    </div>
  );
}

