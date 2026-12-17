import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, Label, Modal, Textarea } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

import {
  GOAL_DESCRIPTION_MAX_LENGTH,
  GOAL_TITLE_MAX_LENGTH,
  mapGoalError,
  validateGoalInput,
} from "@/workspace/goals/services/goal.service";
import type {
  Goal,
  GoalInput,
  GoalPriority,
  GoalProgressMode,
  GoalStatus,
} from "@/workspace/goals/types/goal.types";

export interface GoalFormModalProps {
  open: boolean;
  initialGoal: Goal | null;
  existingCategories: string[];
  onClose: () => void;
  onSubmit: (input: GoalInput) => Promise<void>;
}

const SELECT_CLASS =
  "flex h-10 w-full rounded-md border border-input bg-[hsl(var(--input-background,var(--card)))] px-3 py-2 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export function GoalFormModal({
  open,
  initialGoal,
  existingCategories,
  onClose,
  onSubmit,
}: GoalFormModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<GoalStatus>("in_progress");
  const [priority, setPriority] = useState<GoalPriority>("medium");
  const [startDate, setStartDate] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [targetValue, setTargetValue] = useState("100");
  const [currentValue, setCurrentValue] = useState("0");
  const [unit, setUnit] = useState("%");
  const [progressMode, setProgressMode] = useState<GoalProgressMode>("manual");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialGoal) {
      setTitle(initialGoal.title);
      setDescription(initialGoal.description);
      setCategory(initialGoal.category);
      setStatus(initialGoal.status);
      setPriority(initialGoal.priority);
      setStartDate(initialGoal.startDate ?? "");
      setTargetDate(initialGoal.targetDate ?? "");
      setTargetValue(String(initialGoal.targetValue));
      setCurrentValue(String(initialGoal.currentValue));
      setUnit(initialGoal.unit);
      setProgressMode(initialGoal.progressMode);
    } else {
      setTitle("");
      setDescription("");
      setCategory("");
      setStatus("in_progress");
      setPriority("medium");
      setStartDate("");
      setTargetDate("");
      setTargetValue("100");
      setCurrentValue("0");
      setUnit("%");
      setProgressMode("manual");
    }
    setError(null);
    setSaving(false);
  }, [open, initialGoal]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    let validated: GoalInput;
    try {
      validated = validateGoalInput({
        title,
        description,
        category,
        startDate: startDate || null,
        targetDate: targetDate || null,
        status,
        priority,
        targetValue: Number(targetValue),
        currentValue: Number(currentValue),
        unit,
        progressMode,
        milestones: initialGoal?.milestones ?? [],
      });
    } catch (err) {
      setError(mapGoalError(err));
      return;
    }

    setSaving(true);
    try {
      await onSubmit(validated);
      onClose();
    } catch (err) {
      setError(mapGoalError(err));
    } finally {
      setSaving(false);
    }
  };

  const isEdit = initialGoal !== null;

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      size="lg"
      title={isEdit ? "Edit goal" : "Create goal"}
      description={
        isEdit
          ? "Update goal target, dates, milestones mode, or status."
          : "Define a measurable goal and track milestones or linked tasks."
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
          <Label htmlFor="goal-title-input">Title</Label>
          <Input
            id="goal-title-input"
            data-testid="goal-title-input"
            placeholder="e.g. Launch MAX 2.0 Core Engine"
            value={title}
            maxLength={GOAL_TITLE_MAX_LENGTH}
            disabled={saving}
            autoFocus
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="goal-description-input">Description</Label>
          <Textarea
            id="goal-description-input"
            data-testid="goal-description-input"
            rows={2}
            placeholder="Outcome, why it matters, and definition of done…"
            value={description}
            maxLength={GOAL_DESCRIPTION_MAX_LENGTH}
            disabled={saving}
            onChange={(event) => setDescription(event.target.value)}
            className="bg-[hsl(var(--input-background,var(--card)))]"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="goal-status-select">Status</Label>
            <select
              id="goal-status-select"
              data-testid="goal-status-select"
              value={status}
              disabled={saving}
              onChange={(event) => setStatus(event.target.value as GoalStatus)}
              className={SELECT_CLASS}
            >
              <option value="not_started">Not Started</option>
              <option value="in_progress">In Progress</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="goal-priority-select">Priority</Label>
            <select
              id="goal-priority-select"
              data-testid="goal-priority-select"
              value={priority}
              disabled={saving}
              onChange={(event) => setPriority(event.target.value as GoalPriority)}
              className={SELECT_CLASS}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="goal-category-input">Category</Label>
            <Input
              id="goal-category-input"
              data-testid="goal-category-input"
              list="max-goal-category-suggestions"
              placeholder="e.g. Product"
              value={category}
              disabled={saving}
              onChange={(event) => setCategory(event.target.value)}
            />
            <datalist id="max-goal-category-suggestions">
              {Array.from(
                new Set([...existingCategories, "Work", "Health", "Learning", "Finance"]),
              ).map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="goal-start-date">Start date</Label>
            <Input
              id="goal-start-date"
              data-testid="goal-start-date"
              type="date"
              value={startDate}
              disabled={saving}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-target-date">Target deadline</Label>
            <Input
              id="goal-target-date"
              data-testid="goal-target-date"
              type="date"
              value={targetDate}
              disabled={saving}
              onChange={(event) => setTargetDate(event.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="goal-progress-mode">Progress source</Label>
            <select
              id="goal-progress-mode"
              data-testid="goal-progress-mode"
              value={progressMode}
              disabled={saving}
              onChange={(event) => setProgressMode(event.target.value as GoalProgressMode)}
              className={SELECT_CLASS}
            >
              <option value="manual">Manual target</option>
              <option value="milestones">Milestones</option>
              <option value="tasks">Linked tasks</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-current-value">Current value</Label>
            <Input
              id="goal-current-value"
              data-testid="goal-current-value"
              type="number"
              min={0}
              step="any"
              value={currentValue}
              disabled={saving}
              onChange={(event) => setCurrentValue(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-target-value">Target value</Label>
            <Input
              id="goal-target-value"
              data-testid="goal-target-value"
              type="number"
              min={1}
              step="any"
              value={targetValue}
              disabled={saving}
              onChange={(event) => setTargetValue(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-unit-input">Unit</Label>
            <Input
              id="goal-unit-input"
              data-testid="goal-unit-input"
              placeholder="%, hrs, km"
              value={unit}
              disabled={saving}
              onChange={(event) => setUnit(event.target.value)}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving} data-testid="goal-save-button">
            {saving ? (
              <SpeederLoader variant="inline" showLabel label="Saving…" />
            ) : isEdit ? (
              "Save changes"
            ) : (
              "Create goal"
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

