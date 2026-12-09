import { useEffect, useState } from "react";

import { Button, Input, Label, Textarea, cn } from "@max/ui";

import type { UseFocusSessionsResult } from "@/workspace/focus/hooks/useFocusSessions";
import type { FocusMode } from "@/workspace/focus/types/focus.types";
import {
  formatCountdown,
  getModeDurationMinutes,
} from "@/workspace/focus/utils/focus-timer";
import type { Task } from "@/workspace/tasks/types/task.types";

export interface FocusTimerCardProps {
  focusState: UseFocusSessionsResult;
  tasks: readonly Task[];
}

const MODE_LABELS: Record<FocusMode, string> = {
  focus: "Focus",
  short_break: "Short break",
  long_break: "Long break",
};

export function FocusTimerCard({ focusState, tasks }: FocusTimerCardProps) {
  const {
    activeSession,
    remainingSeconds,
    config,
    mutating,
    updateConfig,
    startSession,
    pauseSession,
    resumeSession,
    completeNow,
    resetSession,
    saveNotes,
  } = focusState;

  const [selectedMode, setSelectedMode] = useState<FocusMode>("focus");
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [editingDurations, setEditingDurations] = useState(false);

  const [focusMinInput, setFocusMinInput] = useState(String(config.focusMinutes));
  const [shortMinInput, setShortMinInput] = useState(String(config.shortBreakMinutes));
  const [longMinInput, setLongMinInput] = useState(String(config.longBreakMinutes));

  useEffect(() => {
    setFocusMinInput(String(config.focusMinutes));
    setShortMinInput(String(config.shortBreakMinutes));
    setLongMinInput(String(config.longBreakMinutes));
  }, [config]);

  useEffect(() => {
    if (activeSession) {
      setSelectedMode(activeSession.mode);
      setSelectedTaskId(activeSession.taskId ?? "");
      setNotes(activeSession.notes);
    }
  }, [activeSession]);

  const pendingTasks = tasks.filter((t) => t.status !== "completed");
  const displaySeconds = activeSession
    ? remainingSeconds
    : getModeDurationMinutes(config, selectedMode) * 60;

  const totalSeconds = activeSession
    ? activeSession.plannedDurationSeconds
    : Math.max(60, getModeDurationMinutes(config, selectedMode) * 60);
  const progressPercent = activeSession
    ? Math.max(0, Math.min(100, Math.round(((totalSeconds - displaySeconds) / totalSeconds) * 100)))
    : 0;

  const handleStart = async () => {
    const task = tasks.find((t) => t.id === selectedTaskId);
    await startSession({
      mode: selectedMode,
      durationMinutes: getModeDurationMinutes(config, selectedMode),
      taskId: task?.id ?? null,
      taskTitle: task?.title ?? "",
      notes,
    });
  };

  const handleSaveDurations = () => {
    updateConfig({
      focusMinutes: Number(focusMinInput),
      shortBreakMinutes: Number(shortMinInput),
      longBreakMinutes: Number(longMinInput),
    });
    setEditingDurations(false);
  };

  return (
    <section className="rounded-xl border border-border bg-card p-6 shadow-card">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-background-secondary p-1">
          {(["focus", "short_break", "long_break"] as FocusMode[]).map((mode) => {
            const active = selectedMode === mode;
            return (
              <button
                key={mode}
                type="button"
                disabled={Boolean(activeSession) || mutating}
                onClick={() => setSelectedMode(mode)}
                data-testid={`focus-mode-${mode}`}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {MODE_LABELS[mode]} ({getModeDurationMinutes(config, mode)}m)
              </button>
            );
          })}
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={Boolean(activeSession)}
          onClick={() => setEditingDurations((v) => !v)}
          className="h-8 text-xs"
        >
          {editingDurations ? "Close presets" : "Configure durations"}
        </Button>
      </div>

      {editingDurations && !activeSession && (
        <div className="mt-4 grid gap-3 rounded-lg border border-border bg-background-secondary p-4 sm:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="focus-dur-focus" className="text-xs">
              Focus (min)
            </Label>
            <Input
              id="focus-dur-focus"
              type="number"
              min={1}
              max={180}
              value={focusMinInput}
              onChange={(e) => setFocusMinInput(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="focus-dur-short" className="text-xs">
              Short break (min)
            </Label>
            <Input
              id="focus-dur-short"
              type="number"
              min={1}
              max={60}
              value={shortMinInput}
              onChange={(e) => setShortMinInput(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="focus-dur-long" className="text-xs">
              Long break (min)
            </Label>
            <Input
              id="focus-dur-long"
              type="number"
              min={1}
              max={90}
              value={longMinInput}
              onChange={(e) => setLongMinInput(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
          <div className="flex items-end">
            <Button type="button" size="sm" onClick={handleSaveDurations} className="h-8 w-full text-xs">
              Save presets
            </Button>
          </div>
        </div>
      )}

      {/* Clock face */}
      <div className="my-7 text-center">
        <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {activeSession
            ? `${MODE_LABELS[activeSession.mode]} · ${activeSession.status === "paused" ? "Paused" : "In progress"}`
            : `${MODE_LABELS[selectedMode]} ready`}
        </div>
        <div
          data-testid="focus-countdown-display"
          className="mt-2 font-mono text-5xl font-semibold tabular-nums tracking-tight text-foreground sm:text-6xl"
        >
          {formatCountdown(displaySeconds)}
        </div>
        {activeSession?.taskTitle && (
          <div className="mt-2 text-xs text-primary">Task: {activeSession.taskTitle}</div>
        )}
        <div className="mx-auto mt-5 h-1.5 max-w-md overflow-hidden rounded-full bg-background-secondary">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {!activeSession ? (
          <Button
            type="button"
            disabled={mutating}
            data-testid="focus-start-button"
            onClick={handleStart}
          >
            Start {MODE_LABELS[selectedMode]}
          </Button>
        ) : (
          <>
            {activeSession.status === "running" ? (
              <Button
                type="button"
                variant="secondary"
                disabled={mutating}
                data-testid="focus-pause-button"
                onClick={pauseSession}
              >
                Pause
              </Button>
            ) : (
              <Button
                type="button"
                disabled={mutating}
                data-testid="focus-resume-button"
                onClick={resumeSession}
              >
                Resume
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={mutating}
              data-testid="focus-complete-button"
              onClick={() => completeNow(notes)}
            >
              Complete now
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={mutating}
              data-testid="focus-reset-button"
              onClick={resetSession}
            >
              Reset
            </Button>
          </>
        )}
      </div>

      {/* Task association & notes */}
      <div className="mt-6 grid grid-cols-1 gap-4 border-t border-border pt-5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="focus-task-select" className="text-xs">
            Linked task (optional)
          </Label>
          <select
            id="focus-task-select"
            value={selectedTaskId}
            disabled={Boolean(activeSession) || mutating}
            onChange={(e) => setSelectedTaskId(e.target.value)}
            className="flex h-9 w-full rounded-md border border-input bg-[hsl(var(--input-background,var(--card)))] px-3 text-xs text-foreground disabled:opacity-60"
          >
            <option value="">No linked task</option>
            {pendingTasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="focus-notes-input" className="text-xs">
              Session notes (optional)
            </Label>
            {activeSession && (
              <button
                type="button"
                disabled={mutating}
                onClick={() => saveNotes(activeSession.id, notes)}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                Save notes
              </button>
            )}
          </div>
          <Textarea
            id="focus-notes-input"
            rows={2}
            placeholder="Intention or reflection for this block…"
            value={notes}
            disabled={mutating}
            onChange={(e) => setNotes(e.target.value)}
            className="bg-[hsl(var(--input-background,var(--card)))] text-xs"
          />
        </div>
      </div>
    </section>
  );
}

