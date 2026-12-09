import { useState } from "react";

import { Button, cn } from "@max/ui";

import type { Habit, HabitCompletion } from "@/workspace/habits/types/habit.types";
import { buildMonthlyHabitHeatmap } from "@/workspace/habits/utils/habit-streaks";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface HabitCalendarHeatmapProps {
  habit: Habit;
  completions: readonly HabitCompletion[];
}

export function HabitCalendarHeatmap({ habit, completions }: HabitCalendarHeatmapProps) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const todayIso = getLocalTodayIso();

  const days = buildMonthlyHabitHeatmap(habit, completions, year, month, todayIso);
  const firstWeekdayMon = (new Date(year, month, 1).getDay() + 6) % 7;
  const monthLabel = new Date(year, month, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
  };

  return (
    <div className="space-y-2.5 rounded-lg border border-border bg-background-secondary p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Monthly history · {monthLabel}
        </span>
        <div className="flex items-center gap-1">
          <Button type="button" size="sm" variant="ghost" onClick={() => shiftMonth(-1)} className="h-6 px-2 text-xs">
            ‹
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => shiftMonth(1)} className="h-6 px-2 text-xs">
            ›
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted-foreground">
        {["M", "T", "W", "T", "F", "S", "S"].map((lbl, idx) => (
          <span key={idx}>{lbl}</span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: firstWeekdayMon }).map((_, i) => (
          <div key={`pad-${i}`} className="h-7" />
        ))}
        {days.map((day) => {
          const partial = day.count > 0 && !day.completed;
          return (
            <div
              key={day.dateIso}
              title={`${day.dateIso}: ${day.count}/${day.dailyTarget} completed`}
              className={cn(
                "flex h-7 items-center justify-center rounded text-[11px] font-medium tabular-nums border",
                day.completed
                  ? "border-primary bg-primary text-primary-foreground"
                  : partial
                    ? "border-primary/50 bg-primary/25 text-foreground"
                    : day.beforeStart || day.isFuture || !day.scheduled
                      ? "border-transparent bg-transparent text-muted-foreground/40"
                      : "border-border bg-card text-muted-foreground",
              )}
            >
              {day.dayOfMonth}
            </div>
          );
        })}
      </div>
    </div>
  );
}

