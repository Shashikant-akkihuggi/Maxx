import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, Label, Modal, Textarea } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

import {
  TASK_CATEGORY_MAX_LENGTH,
  TASK_DESCRIPTION_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
  mapTaskError,
  validateTaskInput,
} from "@/workspace/tasks/services/task.service";
import type {
  Task,
  TaskInput,
  TaskPriority,
  TaskStatus,
} from "@/workspace/tasks/types/task.types";

export interface TaskFormModalProps {
  open: boolean;
  initialTask: Task | null;
  existingCategories: string[];
  goals?: Array<{ id: string; title: string }>;
  defaultGoalId?: string | null;
  onClose: () => void;
  onSubmit: (input: TaskInput) => Promise<void>;
}

const DEFAULT_CATEGORIES = ["Work", "Personal", "Health", "Learning", "Finance"];

const SELECT_CLASS =
  "flex h-10 w-full rounded-md border border-input bg-[hsl(var(--input-background,var(--card)))] px-3 py-2 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export function TaskFormModal({
  open,
  initialTask,
  existingCategories,
  goals = [],
  defaultGoalId = null,
  onClose,
  onSubmit,
}: TaskFormModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [category, setCategory] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [tagsRaw, setTagsRaw] = useState("");
  const [goalId, setGoalId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialTask) {
      setTitle(initialTask.title);
      setDescription(initialTask.description);
      setPriority(initialTask.priority);
      setStatus(initialTask.status);
      setCategory(initialTask.category);
      setDueDate(initialTask.dueDate ?? "");
      setDueTime(initialTask.dueTime ?? "");
      setTagsRaw(initialTask.tags.join(", "));
      setGoalId(initialTask.goalId ?? "");
    } else {
      setTitle("");
      setDescription("");
      setPriority("medium");
      setStatus("todo");
      setCategory("");
      setDueDate("");
      setDueTime("");
      setTagsRaw("");
      setGoalId(defaultGoalId ?? "");
    }
    setError(null);
    setSaving(false);
  }, [open, initialTask, defaultGoalId]);

  const categorySuggestions = Array.from(
    new Set([...existingCategories, ...DEFAULT_CATEGORIES]),
  ).sort((a, b) => a.localeCompare(b));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const parsedTags = tagsRaw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    let validated: TaskInput;
    try {
      validated = validateTaskInput({
        title,
        description,
        priority,
        status,
        category,
        tags: parsedTags,
        dueDate: dueDate || null,
        dueTime: dueDate && dueTime ? dueTime : null,
        goalId: goalId || null,
      });
    } catch (err) {
      setError(mapTaskError(err));
      return;
    }

    setSaving(true);
    try {
      await onSubmit(validated);
      onClose();
    } catch (err) {
      setError(mapTaskError(err));
    } finally {
      setSaving(false);
    }
  };

  const isEdit = initialTask !== null;

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      size="lg"
      title={isEdit ? "Edit task" : "Create task"}
      description={
        isEdit
          ? "Update task details, scheduling, or status."
          : "Add a task to your workspace."
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-md border border-destructive/50 bg-destructive/15 px-3 py-2 text-xs text-destructive"
          >
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="task-title-input">Title</Label>
          <Input
            id="task-title-input"
            data-testid="task-title-input"
            placeholder="e.g. Finalize weekly review"
            value={title}
            maxLength={TASK_TITLE_MAX_LENGTH}
            disabled={saving}
            autoFocus
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="task-description-input">Description</Label>
          <Textarea
            id="task-description-input"
            data-testid="task-description-input"
            rows={3}
            placeholder="Optional context, notes, or steps…"
            value={description}
            maxLength={TASK_DESCRIPTION_MAX_LENGTH}
            disabled={saving}
            onChange={(event) => setDescription(event.target.value)}
            className="bg-[hsl(var(--input-background,var(--card)))]"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="task-priority-select">Priority</Label>
            <select
              id="task-priority-select"
              data-testid="task-priority-select"
              value={priority}
              disabled={saving}
              onChange={(event) => setPriority(event.target.value as TaskPriority)}
              className={SELECT_CLASS}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-status-select">Status</Label>
            <select
              id="task-status-select"
              data-testid="task-status-select"
              value={status}
              disabled={saving}
              onChange={(event) => setStatus(event.target.value as TaskStatus)}
              className={SELECT_CLASS}
            >
              <option value="todo">To Do</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-category-input">Category</Label>
            <Input
              id="task-category-input"
              data-testid="task-category-input"
              list="max-task-category-suggestions"
              placeholder="e.g. Work"
              value={category}
              maxLength={TASK_CATEGORY_MAX_LENGTH}
              disabled={saving}
              onChange={(event) => setCategory(event.target.value)}
            />
            <datalist id="max-task-category-suggestions">
              {categorySuggestions.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="task-due-date-input">Due date</Label>
            <Input
              id="task-due-date-input"
              data-testid="task-due-date-input"
              type="date"
              value={dueDate}
              disabled={saving}
              onChange={(event) => {
                const next = event.target.value;
                setDueDate(next);
                if (!next) setDueTime("");
              }}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-due-time-input">Due time (optional)</Label>
            <Input
              id="task-due-time-input"
              data-testid="task-due-time-input"
              type="time"
              value={dueTime}
              disabled={saving || dueDate.length === 0}
              onChange={(event) => setDueTime(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-tags-input">Tags (comma separated)</Label>
            <Input
              id="task-tags-input"
              data-testid="task-tags-input"
              placeholder="e.g. planning, urgent"
              value={tagsRaw}
              disabled={saving}
              onChange={(event) => setTagsRaw(event.target.value)}
            />
          </div>
        </div>

        {goals.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor="task-goal-select">Linked goal (optional)</Label>
            <select
              id="task-goal-select"
              data-testid="task-goal-select"
              value={goalId}
              disabled={saving}
              onChange={(event) => setGoalId(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">No linked goal</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving} data-testid="task-save-button">
            {saving ? (
              <SpeederLoader variant="inline" showLabel label="Saving…" />
            ) : isEdit ? (
              "Save changes"
            ) : (
              "Create task"
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

