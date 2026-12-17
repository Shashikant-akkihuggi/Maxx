import { useMemo, useState } from "react";

import { Button, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { CalendarEventModal } from "@/workspace/calendar/components/CalendarEventModal";
import { CalendarItemDetailModal } from "@/workspace/calendar/components/CalendarItemDetailModal";
import type { UseCalendarEventsResult } from "@/workspace/calendar/hooks/useCalendarEvents";
import type {
  CalendarEvent,
  CalendarEventInput,
  CalendarItem,
  CalendarViewMode,
} from "@/workspace/calendar/types/calendar.types";
import {
  buildCalendarItemsByDate,
  getMonthGridDates,
  getWeekDates,
  shiftAnchorDate,
} from "@/workspace/calendar/utils/calendar-aggregation";
import type { FocusSession } from "@/workspace/focus/types/focus.types";
import type { Goal } from "@/workspace/goals/types/goal.types";
import type { Habit, HabitCompletion } from "@/workspace/habits/types/habit.types";
import { parseIsoCalendarDate } from "@/workspace/habits/utils/habit-streaks";
import type { Task } from "@/workspace/tasks/types/task.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";
import type { WorkspaceModuleId } from "@/workspace/types/workspace.types";

export interface CalendarViewProps {
  calendarState: UseCalendarEventsResult;
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  habitCompletions: readonly HabitCompletion[];
  focusSessions: readonly FocusSession[];
  onBackToDashboard: () => void;
  onOpenModule: (moduleId: WorkspaceModuleId) => void;
}

const KIND_STYLES: Record<CalendarItem["kind"], string> = {
  event: "border-primary/40 bg-primary/15 text-foreground",
  task: "border-border bg-background-secondary text-foreground",
  goal: "border-amber-500/40 bg-amber-500/10 text-foreground",
  habit: "border-emerald-500/40 bg-emerald-500/10 text-foreground",
  focus: "border-sky-500/40 bg-sky-500/10 text-foreground",
};

export function CalendarView({
  calendarState,
  tasks,
  goals,
  habits,
  habitCompletions,
  focusSessions,
  onBackToDashboard,
  onOpenModule,
}: CalendarViewProps) {
  const { events, loading, error, clearError, retry, createEvent, updateEvent, deleteEvent } =
    calendarState;

  const todayIso = getLocalTodayIso();
  const [mode, setMode] = useState<CalendarViewMode>("month");
  const [anchorDate, setAnchorDate] = useState<string>(todayIso);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<string>(todayIso);
  const [inspectedItem, setInspectedItem] = useState<CalendarItem | null>(null);

  const rangeDates = useMemo(() => {
    if (mode === "month") return getMonthGridDates(anchorDate);
    if (mode === "week") return getWeekDates(anchorDate);
    return [anchorDate];
  }, [mode, anchorDate]);

  const itemsByDate = useMemo(
    () =>
      buildCalendarItemsByDate({
        rangeDates,
        events,
        tasks,
        goals,
        habits,
        habitCompletions,
        focusSessions,
      }),
    [rangeDates, events, tasks, goals, habits, habitCompletions, focusSessions],
  );

  const anchorObj = parseIsoCalendarDate(anchorDate);
  const headerLabel =
    mode === "month"
      ? anchorObj.toLocaleDateString(undefined, { month: "long", year: "numeric" })
      : mode === "week"
        ? `Week of ${rangeDates[0]}`
        : anchorObj.toLocaleDateString(undefined, {
            weekday: "long",
            month: "short",
            day: "numeric",
            year: "numeric",
          });

  const handleOpenCreateOnDate = (dateIso: string) => {
    setEditingEvent(null);
    setModalDefaultDate(dateIso);
    setEventModalOpen(true);
  };

  const handleItemClick = (item: CalendarItem) => {
    if (item.kind === "event" && item.sourceEvent) {
      setEditingEvent(item.sourceEvent);
      setModalDefaultDate(item.sourceEvent.date);
      setEventModalOpen(true);
    } else {
      setInspectedItem(item);
    }
  };

  const handleSaveEvent = async (input: CalendarEventInput) => {
    if (editingEvent) await updateEvent(editingEvent.id, input);
    else await createEvent(input);
  };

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
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Calendar</h1>
          <p className="text-xs text-muted-foreground">
            Unified schedule across events, tasks, goal deadlines, habits, and focus blocks.
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          data-testid="new-event-button"
          onClick={() => handleOpenCreateOnDate(anchorDate)}
        >
          New event
        </Button>
      </div>

      {/* Controls: View modes + Navigation */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setAnchorDate((prev) => shiftAnchorDate(prev, mode, -1))}
            className="h-8 px-2.5 text-xs"
          >
            ← Prev
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setAnchorDate(todayIso)}
            className="h-8 px-3 text-xs"
          >
            Today
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setAnchorDate((prev) => shiftAnchorDate(prev, mode, 1))}
            className="h-8 px-2.5 text-xs"
          >
            Next →
          </Button>
          <span className="ml-1 text-sm font-semibold text-foreground">{headerLabel}</span>
        </div>

        <div
          role="tablist"
          aria-label="Calendar views"
          className="flex w-fit items-center gap-1 rounded-lg border border-border bg-card p-1"
        >
          {(["month", "week", "day"] as CalendarViewMode[]).map((v) => {
            const active = mode === v;
            return (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`calendar-view-${v}`}
                onClick={() => setMode(v)}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v}
              </button>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-primary" /> Event
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-foreground" /> Task
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-400" /> Goal deadline
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400" /> Habit
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-sky-400" /> Focus
        </span>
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
          <SpeederLoader variant="section" label="Loading calendar…" />
        </div>
      ) : mode === "month" ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-card">
          <div className="min-w-[640px]">
            <div className="grid grid-cols-7 border-b border-border bg-background-secondary text-center text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d} className="py-2">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-border">
              {rangeDates.map((dateIso) => {
                const items = itemsByDate.get(dateIso) ?? [];
                const isCurrentMonth = dateIso.slice(0, 7) === anchorDate.slice(0, 7);
                const isToday = dateIso === todayIso;
                const dayNum = Number(dateIso.slice(8, 10));
                return (
                  <div
                    key={dateIso}
                    className={cn(
                      "min-h-[104px] p-1.5 transition-colors hover:bg-muted/20",
                      !isCurrentMonth && "bg-background-secondary/40 opacity-60",
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setAnchorDate(dateIso);
                          setMode("day");
                        }}
                        className={cn(
                          "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums",
                          isToday
                            ? "bg-primary text-primary-foreground"
                            : "text-foreground hover:bg-muted",
                        )}
                      >
                        {dayNum}
                      </button>
                      <button
                        type="button"
                        aria-label={`Add event on ${dateIso}`}
                        onClick={() => handleOpenCreateOnDate(dateIso)}
                        className="rounded px-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        +
                      </button>
                    </div>

                    <div className="space-y-1">
                      {items.slice(0, 3).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleItemClick(item)}
                          className={cn(
                            "block w-full truncate rounded border px-1.5 py-0.5 text-left text-[10.5px] font-medium transition-opacity hover:opacity-85",
                            KIND_STYLES[item.kind],
                            item.completed && "line-through opacity-65",
                          )}
                        >
                          {item.title}
                        </button>
                      ))}
                      {items.length > 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            setAnchorDate(dateIso);
                            setMode("day");
                          }}
                          className="block w-full text-left text-[10px] font-medium text-muted-foreground hover:text-foreground"
                        >
                          +{items.length - 3} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : mode === "week" ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
          {rangeDates.map((dateIso) => {
            const items = itemsByDate.get(dateIso) ?? [];
            const isToday = dateIso === todayIso;
            const dObj = parseIsoCalendarDate(dateIso);
            const weekday = dObj.toLocaleDateString(undefined, { weekday: "short" });
            return (
              <div
                key={dateIso}
                className={cn(
                  "flex min-w-0 flex-col rounded-xl border bg-card p-3 shadow-card",
                  isToday ? "border-primary/60" : "border-border",
                )}
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-border pb-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAnchorDate(dateIso);
                      setMode("day");
                    }}
                    className="text-left text-xs font-semibold text-foreground hover:text-primary"
                  >
                    {weekday} {dateIso.slice(5)}
                  </button>
                  <button
                    type="button"
                    aria-label={`Add event on ${dateIso}`}
                    onClick={() => handleOpenCreateOnDate(dateIso)}
                    className="rounded px-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    +
                  </button>
                </div>

                {items.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">Open day</p>
                ) : (
                  <div className="space-y-1.5">
                    {items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleItemClick(item)}
                        className={cn(
                          "w-full rounded-md border px-2 py-1.5 text-left text-[11px] transition-opacity hover:opacity-85",
                          KIND_STYLES[item.kind],
                        )}
                      >
                        <div className="text-[10px] text-muted-foreground">{item.timeLabel}</div>
                        <div className={cn("truncate font-medium", item.completed && "line-through")}>
                          {item.title}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card p-5 shadow-card">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Schedule for {anchorDate}</h2>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => handleOpenCreateOnDate(anchorDate)}
              className="h-8 text-xs"
            >
              + Add event on this date
            </Button>
          </div>

          {(itemsByDate.get(anchorDate) ?? []).length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Nothing scheduled on {anchorDate}.
            </p>
          ) : (
            <div className="space-y-2">
              {(itemsByDate.get(anchorDate) ?? []).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleItemClick(item)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-opacity hover:opacity-90",
                    KIND_STYLES[item.kind],
                  )}
                >
                  <div className="min-w-0">
                    <div
                      className={cn(
                        "truncate text-sm font-medium",
                        item.completed && "line-through opacity-70",
                      )}
                    >
                      {item.title}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">{item.subtitle}</div>
                  </div>
                  <span className="shrink-0 rounded border border-border bg-card px-2 py-0.5 text-[11px] tabular-nums text-foreground">
                    {item.timeLabel}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <CalendarEventModal
        open={eventModalOpen}
        initialEvent={editingEvent}
        defaultDate={modalDefaultDate}
        tasks={tasks}
        goals={goals}
        onClose={() => setEventModalOpen(false)}
        onSubmit={handleSaveEvent}
        onDelete={deleteEvent}
      />

      <CalendarItemDetailModal
        item={inspectedItem}
        onClose={() => setInspectedItem(null)}
        onOpenModule={onOpenModule}
      />
    </div>
  );
}

