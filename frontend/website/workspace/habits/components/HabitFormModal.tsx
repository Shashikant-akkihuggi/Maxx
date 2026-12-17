import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, Label, Modal, Textarea, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

import {
  HABIT_DESCRIPTION_MAX_LENGTH,
  HABIT_TITLE_MAX_LENGTH,
  mapHabitError,
  validateHabitInput,
} from "@/workspace/habits/services/habit.service";
import type {
  Habit,
  HabitFrequency,
  HabitInput,
  HabitStatus,
} from "@/workspace/habits/types/habit.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface HabitFormModalProps {
  open: boolean;
  initialHabit: Habit | null;
  onClose: () => void;
  onSubmit: (input: HabitInput) => Promise<void>;
}

const WEEKDAY_OPTIONS = [
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
  { day: 6, label: "Sat" },
  { day: 0, label: "Sun" },
];

const SELECT_CLASS =
  "flex h-10 w-full rounded-md border border-input bg-[hsl(var(--input-background,var(--card)))] px-3 py-2 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export function HabitFormModal({
  open,
  initialHabit,
  onClose,
  onSubmit,
}: HabitFormModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [frequency, setFrequency] = useState<HabitFrequency>("daily");
  const [targetDaysOfWeek, setTargetDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [weeklyTarget, setWeeklyTarget] = useState("4");
  const [dailyTarget, setDailyTarget] = useState("1");
  const [startDate, setStartDate] = useState(() => getLocalTodayIso());
  const [status, setStatus] = useState<HabitStatus>("active");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialHabit) {
      setTitle(initialHabit.title);
      setDescription(initialHabit.description);
      setCategory(initialHabit.category);
      setFrequency(initialHabit.frequency);
      setTargetDaysOfWeek(
        initialHabit.targetDaysOfWeek.length > 0 ? initialHabit.targetDaysOfWeek : [1, 2, 3, 4, 5],
      );
      setWeeklyTarget(String(initialHabit.weeklyTarget));
      setDailyTarget(String(initialHabit.dailyTarget));
      setStartDate(initialHabit.startDate);
      setStatus(initialHabit.status);
    } else {
      setTitle("");
      setDescription("");
      setCategory("");
      setFrequency("daily");
      setTargetDaysOfWeek([1, 2, 3, 4, 5]);
      setWeeklyTarget("4");
      setDailyTarget("1");
      setStartDate(getLocalTodayIso());
      setStatus("active");
    }
    setError(null);
    setSaving(false);
  }, [open, initialHabit]);

  const toggleWeekday = (day: number) => {
    setTargetDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    let validated: HabitInput;
    try {
      validated = validateHabitInput({
        title,
        description,
        category,
        frequency,
        targetDaysOfWeek,
        weeklyTarget: Number(weeklyTarget),
        dailyTarget: Number(dailyTarget),
        startDate,
        status,
      });
    } catch (err) {
      setError(mapHabitError(err));
      return;
    }

    setSaving(true);
    try {
      await onSubmit(validated);
      onClose();
    } catch (err) {
      setError(mapHabitError(err));
    } finally {
      setSaving(false);
    }
  };

  const isEdit = initialHabit !== null;

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      size="lg"
      title={isEdit ? "Edit habit" : "Create habit"}
      description={
        isEdit
          ? "Update frequency schedule, daily target, or archive status."
          : "Track a daily, weekday, or weekly habit."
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
          <Label htmlFor="habit-title-input">Habit title</Label>
          <Input
            id="habit-title-input"
            data-testid="habit-title-input"
            placeholder="e.g. Deep work session before noon"
            value={title}
            maxLength={HABIT_TITLE_MAX_LENGTH}
            disabled={saving}
            autoFocus
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="habit-description-input">Description (optional)</Label>
          <Textarea
            id="habit-description-input"
            rows={2}
            placeholder="Cue, routine, or why it matters…"
            value={description}
            maxLength={HABIT_DESCRIPTION_MAX_LENGTH}
            disabled={saving}
            onChange={(e) => setDescription(e.target.value)}
            className="bg-[hsl(var(--input-background,var(--card)))]"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="habit-frequency-select">Frequency</Label>
            <select
              id="habit-frequency-select"
              data-testid="habit-frequency-select"
              value={frequency}
              disabled={saving}
              onChange={(e) => setFrequency(e.target.value as HabitFrequency)}
              className={SELECT_CLASS}
            >
              <option value="daily">Daily</option>
              <option value="weekdays">Selected weekdays</option>
              <option value="custom">Custom weekly target</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="habit-daily-target">Daily target (count)</Label>
            <Input
              id="habit-daily-target"
              type="number"
              min={1}
              max={100}
              value={dailyTarget}
              disabled={saving}
              onChange={(e) => setDailyTarget(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="habit-category-input">Category</Label>
            <Input
              id="habit-category-input"
              placeholder="e.g. Health"
              value={category}
              disabled={saving}
              onChange={(e) => setCategory(e.target.value)}
            />
          </div>
        </div>

        {frequency === "weekdays" && (
          <div className="space-y-1.5">
            <Label>Scheduled weekdays</Label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_OPTIONS.map((opt) => {
                const selected = targetDaysOfWeek.includes(opt.day);
                return (
                  <button
                    key={opt.day}
                    type="button"
                    onClick={() => toggleWeekday(opt.day)}
                    aria-pressed={selected}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background-secondary text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {frequency === "custom" && (
          <div className="space-y-1.5">
            <Label htmlFor="habit-weekly-target">Days per week target (1–7)</Label>
            <Input
              id="habit-weekly-target"
              type="number"
              min={1}
              max={7}
              value={weeklyTarget}
              disabled={saving}
              onChange={(e) => setWeeklyTarget(e.target.value)}
            />
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="habit-start-date">Start date</Label>
            <Input
              id="habit-start-date"
              type="date"
              value={startDate}
              disabled={saving}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="habit-status-select">Status</Label>
            <select
              id="habit-status-select"
              value={status}
              disabled={saving}
              onChange={(e) => setStatus(e.target.value as HabitStatus)}
              className={SELECT_CLASS}
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving} data-testid="habit-save-button">
            {saving ? (
              <SpeederLoader variant="inline" showLabel label="Saving…" />
            ) : isEdit ? (
              "Save changes"
            ) : (
              "Create habit"
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

