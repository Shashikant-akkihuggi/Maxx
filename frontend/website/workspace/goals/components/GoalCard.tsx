import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, cn } from "@max/ui";

import type { Goal, GoalMilestone } from "@/workspace/goals/types/goal.types";
import { computeGoalProgress } from "@/workspace/goals/utils/goal-progress";
import { PriorityBadge } from "@/workspace/tasks/components/TaskBadge";
import type { Task } from "@/workspace/tasks/types/task.types";

export interface GoalCardProps {
  goal: Goal;
  linkedTasks: Task[];
  unlinkedTasks: Task[];
  todayIso: string;
  disabled?: boolean;
  onEdit: (goal: Goal) => void;
  onDelete: (goal: Goal) => void;
  onAddMilestone: (goal: Goal, title: string) => Promise<void>;
  onUpdateMilestone: (goal: Goal, milestoneId: string, title: string) => Promise<void>;
  onToggleMilestone: (goal: Goal, milestoneId: string) => Promise<void>;
  onDeleteMilestone: (goal: Goal, milestoneId: string) => Promise<void>;
  onCreateTaskForGoal: (goal: Goal) => void;
  onLinkTask: (goalId: string, task: Task) => Promise<void>;
  onUnlinkTask: (task: Task) => Promise<void>;
  onToggleTask: (task: Task) => Promise<void>;
}

const STATUS_LABELS: Record<Goal["status"], string> = {
  not_started: "Not Started",
  in_progress: "In Progress",
  paused: "Paused",
  completed: "Completed",
};

const MODE_LABELS: Record<Goal["progressMode"], string> = {
  manual: "Manual target",
  milestones: "Milestones",
  tasks: "Linked tasks",
};

export function GoalCard({
  goal,
  linkedTasks,
  unlinkedTasks,
  todayIso,
  disabled = false,
  onEdit,
  onDelete,
  onAddMilestone,
  onUpdateMilestone,
  onToggleMilestone,
  onDeleteMilestone,
  onCreateTaskForGoal,
  onLinkTask,
  onUnlinkTask,
  onToggleTask,
}: GoalCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [editingMilestoneTitle, setEditingMilestoneTitle] = useState("");
  const [selectedLinkTaskId, setSelectedLinkTaskId] = useState("");

  const breakdown = computeGoalProgress(goal, linkedTasks, todayIso);

  const handleAddMilestoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const title = newMilestoneTitle.trim();
    if (!title) return;
    await onAddMilestone(goal, title);
    setNewMilestoneTitle("");
  };

  const handleSaveMilestoneEdit = async (milestone: GoalMilestone) => {
    const clean = editingMilestoneTitle.trim();
    if (!clean) return;
    await onUpdateMilestone(goal, milestone.id, clean);
    setEditingMilestoneId(null);
    setEditingMilestoneTitle("");
  };

  const handleLinkExisting = async () => {
    if (!selectedLinkTaskId) return;
    const task = unlinkedTasks.find((t) => t.id === selectedLinkTaskId);
    if (!task) return;
    await onLinkTask(goal.id, task);
    setSelectedLinkTaskId("");
  };

  const deadlineText =
    goal.status === "completed" && goal.completedAt
      ? `Completed ${goal.completedAt.toLocaleDateString()}`
      : goal.targetDate
        ? breakdown.isOverdue
          ? `Overdue · Target ${goal.targetDate}`
          : breakdown.daysRemaining === 0
            ? "Due today"
            : `Target ${goal.targetDate} (${breakdown.daysRemaining}d left)`
        : "No deadline";

  return (
    <article
      data-testid={`goal-card-${goal.id}`}
      className="rounded-xl border border-border bg-card p-5 shadow-card"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold tracking-tight text-foreground">{goal.title}</h3>
            <span className="rounded-md border border-border bg-background-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
              {STATUS_LABELS[goal.status]}
            </span>
            <PriorityBadge priority={goal.priority} />
            {goal.category && (
              <span className="rounded border border-border bg-background-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
                {goal.category}
              </span>
            )}
          </div>

          {goal.description && (
            <p className="text-xs leading-relaxed text-muted-foreground">{goal.description}</p>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span className={cn(breakdown.isOverdue && "font-medium text-destructive")}>
              {deadlineText}
            </span>
            <span>
              Target: {goal.currentValue} / {goal.targetValue}
              {goal.unit ? ` ${goal.unit}` : ""} ({breakdown.manualPercent}%)
            </span>
            <span>
              Milestones: {breakdown.completedMilestoneCount}/{breakdown.milestoneCount}
            </span>
            <span>
              Linked tasks: {breakdown.completedLinkedTaskCount}/{breakdown.linkedTaskCount}
              {breakdown.tasksPercent !== null ? ` (${breakdown.tasksPercent}%)` : ""}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setExpanded((prev) => !prev)}
            className="h-7 px-2.5 text-xs"
          >
            {expanded ? "Hide details" : "Milestones & tasks"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => onEdit(goal)}
            className="h-7 px-2.5 text-xs"
          >
            Edit
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => onDelete(goal)}
            className="h-7 px-2.5 text-xs text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
          >
            Delete
          </Button>
        </div>
      </div>

      {/* Single non-double-counted progress indicator */}
      <div className="mt-4 space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">
            Progress ({MODE_LABELS[goal.progressMode]})
          </span>
          <span className="font-semibold tabular-nums text-foreground">
            {breakdown.overallPercent}%
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-background-secondary">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${breakdown.overallPercent}%` }}
          />
        </div>
      </div>

      {expanded && (
        <div className="mt-5 grid grid-cols-1 gap-5 border-t border-border pt-4 lg:grid-cols-2">
          {/* Milestones section */}
          <div className="min-w-0 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Milestones ({breakdown.completedMilestoneCount}/{breakdown.milestoneCount})
            </div>

            {goal.milestones.length > 0 ? (
              <div className="divide-y divide-border rounded-lg border border-border bg-background-secondary">
                {goal.milestones.map((ms) => (
                  <div key={ms.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    {editingMilestoneId === ms.id ? (
                      <div className="flex flex-1 items-center gap-1.5">
                        <Input
                          value={editingMilestoneTitle}
                          onChange={(e) => setEditingMilestoneTitle(e.target.value)}
                          className="h-7 text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleSaveMilestoneEdit(ms)}
                          className="h-7 px-2 text-xs"
                        >
                          Save
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingMilestoneId(null)}
                          className="h-7 px-2 text-xs"
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <>
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={ms.completed}
                            disabled={disabled}
                            onChange={() => onToggleMilestone(goal, ms.id)}
                            className="h-3.5 w-3.5 accent-primary"
                          />
                          <span
                            className={cn(
                              "truncate",
                              ms.completed ? "text-muted-foreground line-through" : "text-foreground",
                            )}
                          >
                            {ms.title}
                          </span>
                        </label>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setEditingMilestoneId(ms.id);
                              setEditingMilestoneTitle(ms.title);
                            }}
                            className="px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onDeleteMilestone(goal, ms.id)}
                            className="px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-destructive"
                          >
                            Remove
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No milestones defined yet.</p>
            )}

            <form onSubmit={handleAddMilestoneSubmit} className="flex items-center gap-2">
              <Input
                placeholder="Add milestone…"
                value={newMilestoneTitle}
                disabled={disabled}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
                className="h-8 text-xs"
              />
              <Button type="submit" size="sm" variant="secondary" disabled={disabled} className="h-8 text-xs">
                Add
              </Button>
            </form>
          </div>

          {/* Linked Tasks section */}
          <div className="min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Linked tasks ({breakdown.completedLinkedTaskCount}/{breakdown.linkedTaskCount})
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => onCreateTaskForGoal(goal)}
                className="h-7 px-2.5 text-xs"
              >
                + New task
              </Button>
            </div>

            {linkedTasks.length > 0 ? (
              <div className="divide-y divide-border rounded-lg border border-border bg-background-secondary">
                {linkedTasks.map((task) => {
                  const done = task.status === "completed";
                  return (
                    <div key={task.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={done}
                          disabled={disabled}
                          onChange={() => onToggleTask(task)}
                          className="h-3.5 w-3.5 accent-primary"
                        />
                        <span
                          className={cn(
                            "truncate",
                            done ? "text-muted-foreground line-through" : "text-foreground",
                          )}
                        >
                          {task.title}
                        </span>
                      </label>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onUnlinkTask(task)}
                        className="shrink-0 px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-destructive"
                      >
                        Unlink
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No tasks linked to this goal yet.</p>
            )}

            {unlinkedTasks.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  aria-label="Link existing task"
                  value={selectedLinkTaskId}
                  onChange={(e) => setSelectedLinkTaskId(e.target.value)}
                  className="h-8 min-w-0 flex-1 rounded-md border border-input bg-[hsl(var(--input-background,var(--card)))] px-2.5 text-xs text-foreground"
                >
                  <option value="">Link an existing task…</option>
                  {unlinkedTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!selectedLinkTaskId || disabled}
                  onClick={handleLinkExisting}
                  className="h-8 text-xs"
                >
                  Link
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

