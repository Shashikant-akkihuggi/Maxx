import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, Label, Modal, Textarea } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

import {
  CALENDAR_DESCRIPTION_MAX_LENGTH,
  CALENDAR_TITLE_MAX_LENGTH,
  mapCalendarError,
  validateCalendarEventInput,
} from "@/workspace/calendar/services/calendar.service";
import type {
  CalendarEvent,
  CalendarEventInput,
} from "@/workspace/calendar/types/calendar.types";
import type { Goal } from "@/workspace/goals/types/goal.types";
import type { Task } from "@/workspace/tasks/types/task.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface CalendarEventModalProps {
  open: boolean;
  initialEvent: CalendarEvent | null;
  defaultDate?: string;
  tasks: readonly Task[];
  goals: readonly Goal[];
  onClose: () => void;
  onSubmit: (input: CalendarEventInput) => Promise<void>;
  onDelete?: (eventId: string) => Promise<void>;
}

const SELECT_CLASS =
  "flex h-10 w-full rounded-md border border-input bg-[hsl(var(--input-background,var(--card)))] px-3 py-2 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

export function CalendarEventModal({
  open,
  initialEvent,
  defaultDate,
  tasks,
  goals,
  onClose,
  onSubmit,
  onDelete,
}: CalendarEventModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(() => defaultDate || getLocalTodayIso());
  const [endDate, setEndDate] = useState(() => defaultDate || getLocalTodayIso());
  const [allDay, setAllDay] = useState(false);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [linkedTaskId, setLinkedTaskId] = useState("");
  const [linkedGoalId, setLinkedGoalId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialEvent) {
      setTitle(initialEvent.title);
      setDescription(initialEvent.description);
      setDate(initialEvent.date);
      setEndDate(initialEvent.endDate);
      setAllDay(initialEvent.allDay);
      setStartTime(initialEvent.startTime ?? "09:00");
      setEndTime(initialEvent.endTime ?? "10:00");
      setLinkedTaskId(initialEvent.linkedTaskId ?? "");
      setLinkedGoalId(initialEvent.linkedGoalId ?? "");
    } else {
      const seedDate = defaultDate || getLocalTodayIso();
      setTitle("");
      setDescription("");
      setDate(seedDate);
      setEndDate(seedDate);
      setAllDay(false);
      setStartTime("09:00");
      setEndTime("10:00");
      setLinkedTaskId("");
      setLinkedGoalId("");
    }
    setError(null);
    setSaving(false);
  }, [open, initialEvent, defaultDate]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    let validated: CalendarEventInput;
    try {
      validated = validateCalendarEventInput({
        title,
        description,
        date,
        endDate: endDate || date,
        allDay,
        startTime: allDay ? null : startTime || null,
        endTime: allDay ? null : endTime || null,
        linkedTaskId: linkedTaskId || null,
        linkedGoalId: linkedGoalId || null,
      });
    } catch (err) {
      setError(mapCalendarError(err));
      return;
    }

    setSaving(true);
    try {
      await onSubmit(validated);
      onClose();
    } catch (err) {
      setError(mapCalendarError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!initialEvent || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(initialEvent.id);
      onClose();
    } catch (err) {
      setError(mapCalendarError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      size="lg"
      title={initialEvent ? "Edit calendar event" : "Create calendar event"}
      description="Schedule blocks or milestones without duplicating tasks or goals."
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
          <Label htmlFor="cal-title-input">Event title</Label>
          <Input
            id="cal-title-input"
            data-testid="cal-title-input"
            placeholder="e.g. Architecture sync or Deep Work block"
            value={title}
            maxLength={CALENDAR_TITLE_MAX_LENGTH}
            disabled={saving}
            autoFocus
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cal-desc-input">Description (optional)</Label>
          <Textarea
            id="cal-desc-input"
            rows={2}
            placeholder="Agenda, notes, or meeting link…"
            value={description}
            maxLength={CALENDAR_DESCRIPTION_MAX_LENGTH}
            disabled={saving}
            onChange={(e) => setDescription(e.target.value)}
            className="bg-[hsl(var(--input-background,var(--card)))]"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cal-start-date">Start date</Label>
            <Input
              id="cal-start-date"
              type="date"
              value={date}
              disabled={saving}
              onChange={(e) => {
                const next = e.target.value;
                setDate(next);
                if (endDate < next) setEndDate(next);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-end-date">End date</Label>
            <Input
              id="cal-end-date"
              type="date"
              value={endDate}
              disabled={saving}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
          <input
            type="checkbox"
            checked={allDay}
            disabled={saving}
            onChange={(e) => setAllDay(e.target.checked)}
            className="h-3.5 w-3.5 accent-primary"
          />
          All-day event
        </label>

        {!allDay && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cal-start-time">Start time</Label>
              <Input
                id="cal-start-time"
                type="time"
                value={startTime}
                disabled={saving}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cal-end-time">End time</Label>
              <Input
                id="cal-end-time"
                type="time"
                value={endTime}
                disabled={saving}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cal-linked-task">Linked task (optional)</Label>
            <select
              id="cal-linked-task"
              value={linkedTaskId}
              disabled={saving}
              onChange={(e) => setLinkedTaskId(e.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">None</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cal-linked-goal">Linked goal (optional)</Label>
            <select
              id="cal-linked-goal"
              value={linkedGoalId}
              disabled={saving}
              onChange={(e) => setLinkedGoalId(e.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">None</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          {initialEvent && onDelete ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={saving}
              onClick={handleDeleteClick}
            >
              Delete event
            </Button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} data-testid="cal-save-button">
              {saving ? (
                <SpeederLoader variant="inline" showLabel label="Saving…" />
              ) : initialEvent ? (
                "Save changes"
              ) : (
                "Create event"
              )}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

