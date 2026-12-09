import { useState } from "react";

import { Button, cn } from "@max/ui";

import { HabitCalendarHeatmap } from "@/workspace/habits/components/HabitCalendarHeatmap";
import type { Habit, HabitCompletion, HabitMetrics } from "@/workspace/habits/types/habit.types";

export interface HabitCardProps {
  habit: Habit;
  metrics: HabitMetrics;
  completions: readonly HabitCompletion[];
  todayIso: string;
  disabled?: boolean;
  onCompleteToday: (habit: Habit) => Promise<void>;
  onUndoToday: (habitId: string) => Promise<void>;
  onEdit: (habit: Habit) => void;
  onDelete: (habit: Habit) => void;
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function HabitCard({
  habit,
  metrics,
  completions,
  todayIso,
  disabled = false,
  onCompleteToday,
  onUndoToday,
  onEdit,
  onDelete,
}: HabitCardProps) {
  const [showCalendar, setShowCalendar] = useState(false);

  const cadenceLabel =
    habit.frequency === "daily"
      ? "Daily"
      : habit.frequency === "weekdays"
        ? habit.targetDaysOfWeek.map((d) => WEEKDAY_NAMES[d]).join(", ")
        : `${habit.weeklyTarget}× per week`;

  const streakUnitLabel =
    metrics.streakUnit === "weeks"
      ? metrics.currentStreak === 1
        ? "wk"
        : "wks"
      : metrics.currentStreak === 1
        ? "day"
        : "days";

  const habitCompletions = completions
    .filter((c) => c.habitId === habit.id && c.date <= todayIso)
    .slice(0, 7);

  return (
    <article
      data-testid={`habit-card-${habit.id}`}
      className="rounded-xl border border-border bg-card p-5 shadow-card"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <button
            type="button"
            disabled={disabled || habit.status === "archived"}
            onClick={() =>
              metrics.completedToday ? onUndoToday(habit.id) : onCompleteToday(habit)
            }
            data-testid={`habit-complete-${habit.id}`}
            aria-label={
              metrics.completedToday
                ? `Undo completion for "${habit.title}"`
                : `Mark "${habit.title}" completed for today`
            }
            className={cn(
              "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
              metrics.completedToday
                ? "border-primary bg-primary text-primary-foreground"
                : "border-input bg-[hsl(var(--input-background,var(--card)))] hover:border-primary",
            )}
          >
            {metrics.completedToday ? "✓" : habit.dailyTarget > 1 ? `${metrics.todayCount}` : ""}
          </button>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold tracking-tight text-foreground">
                {habit.title}
              </h3>
              <span className="rounded border border-border bg-background-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
                {cadenceLabel}
              </span>
              {habit.dailyTarget > 1 && (
                <span className="rounded border border-border bg-background-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  {metrics.todayCount}/{habit.dailyTarget} today
                </span>
              )}
              {habit.category && (
                <span className="rounded border border-border bg-background-secondary px-1.5 py-0.5 text-[11px] text-foreground">
                  {habit.category}
                </span>
              )}
              {habit.status === "archived" && (
                <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  Archived
                </span>
              )}
            </div>

            {habit.description && (
              <p className="text-xs leading-relaxed text-muted-foreground">{habit.description}</p>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span>
                Streak:{" "}
                <strong className="text-foreground">
                  {metrics.currentStreak} {streakUnitLabel}
                </strong>
              </span>
              <span>Best: {metrics.bestStreak}</span>
              <span>
                This week: {metrics.weeklyCompletedCount}/{metrics.weeklyTargetCount} (
                {metrics.weeklyRatePercent}%)
              </span>
              <span>Total check-ins: {metrics.totalCompletions}</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-9 sm:pl-0">
          {metrics.todayCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => onUndoToday(habit.id)}
              className="h-7 px-2.5 text-xs"
            >
              Undo today
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowCalendar((prev) => !prev)}
            className="h-7 px-2.5 text-xs"
          >
            {showCalendar ? "Hide calendar" : "Calendar"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => onEdit(habit)}
            className="h-7 px-2.5 text-xs"
          >
            Edit
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => onDelete(habit)}
            className="h-7 px-2.5 text-xs text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
          >
            Delete
          </Button>
        </div>
      </div>

      {showCalendar && (
        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <HabitCalendarHeatmap habit={habit} completions={completions} />
          {habitCompletions.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                Recent check-ins
              </div>
              <div className="flex flex-wrap gap-1.5">
                {habitCompletions.map((c) => (
                  <span
                    key={c.id}
                    className="rounded border border-border bg-background-secondary px-2 py-0.5 text-[11px] tabular-nums text-muted-foreground"
                  >
                    {c.date} ({c.count}/{habit.dailyTarget})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

