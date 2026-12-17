import { useMemo, useState } from "react";

import { Button, EmptyState, Modal, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { WorkspaceModuleIcon } from "@/workspace/components/WorkspaceModuleIcon";
import { HabitCard } from "@/workspace/habits/components/HabitCard";
import { HabitFormModal } from "@/workspace/habits/components/HabitFormModal";
import type { UseHabitsResult } from "@/workspace/habits/hooks/useHabits";
import type { Habit, HabitInput, HabitStatus } from "@/workspace/habits/types/habit.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface HabitsViewProps {
  habitState: UseHabitsResult;
  onBackToDashboard: () => void;
}

export function HabitsView({ habitState, onBackToDashboard }: HabitsViewProps) {
  const {
    habits,
    completions,
    metricsByHabit,
    stats,
    loading,
    mutating,
    error,
    clearError,
    retry,
    createHabit,
    updateHabit,
    deleteHabit,
    completeForDate,
    undoForDate,
  } = habitState;

  const [statusFilter, setStatusFilter] = useState<HabitStatus>("active");
  const [formOpen, setFormOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [deletingHabit, setDeletingHabit] = useState<Habit | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  const todayIso = getLocalTodayIso();

  const filteredHabits = useMemo(
    () => habits.filter((h) => h.status === statusFilter),
    [habits, statusFilter],
  );

  const handleSaveHabit = async (input: HabitInput) => {
    if (editingHabit) await updateHabit(editingHabit.id, input);
    else await createHabit(input);
  };

  const handleConfirmDelete = async () => {
    if (!deletingHabit) return;
    setDeletePending(true);
    try {
      await deleteHabit(deletingHabit.id);
      setDeletingHabit(null);
    } finally {
      setDeletePending(false);
    }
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
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Habits</h1>
          <p className="text-xs text-muted-foreground">
            {stats.completedToday}/{stats.scheduledToday} scheduled today ·{" "}
            {stats.weeklyConsistencyPercent}% weekly consistency · Top streak:{" "}
            {stats.topCurrentStreak}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          data-testid="new-habit-button"
          onClick={() => {
            setEditingHabit(null);
            setFormOpen(true);
          }}
        >
          New habit
        </Button>
      </div>

      <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1 w-fit">
        {(
          [
            { id: "active", label: "Active", count: stats.activeHabits },
            { id: "archived", label: "Archived", count: stats.archivedHabits },
          ] as const
        ).map((tab) => {
          const active = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "rounded px-1 text-[10px] tabular-nums",
                  active ? "bg-black/20 text-primary-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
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
          <SpeederLoader variant="section" label="Loading your habits…" />
        </div>
      ) : filteredHabits.length === 0 ? (
        habits.length === 0 ? (
          <EmptyState
            icon={<WorkspaceModuleIcon moduleId="habits" className="h-5 w-5" />}
            title="No habits yet"
            description="Build daily, weekday, or custom weekly routines with honest streak tracking."
            action={
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingHabit(null);
                  setFormOpen(true);
                }}
              >
                Create your first habit
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<WorkspaceModuleIcon moduleId="habits" className="h-5 w-5" />}
            title={`No ${statusFilter} habits`}
            description="Switch tabs or add a new habit."
          />
        )
      ) : (
        <div className="space-y-4">
          {filteredHabits.map((habit) => {
            const metrics = metricsByHabit.get(habit.id);
            if (!metrics) return null;
            return (
              <HabitCard
                key={habit.id}
                habit={habit}
                metrics={metrics}
                completions={completions}
                todayIso={todayIso}
                disabled={mutating}
                onCompleteToday={(h) => completeForDate(h, todayIso)}
                onUndoToday={(id) => undoForDate(id, todayIso)}
                onEdit={(h) => {
                  setEditingHabit(h);
                  setFormOpen(true);
                }}
                onDelete={setDeletingHabit}
              />
            );
          })}
        </div>
      )}

      <HabitFormModal
        open={formOpen}
        initialHabit={editingHabit}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSaveHabit}
      />

      <Modal
        open={deletingHabit !== null}
        onClose={deletePending ? undefined : () => setDeletingHabit(null)}
        size="sm"
        title="Delete habit"
        description={
          deletingHabit
            ? `Permanently delete "${deletingHabit.title}" and its completion history?`
            : undefined
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={deletePending}
              onClick={() => setDeletingHabit(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={deletePending}
              onClick={handleConfirmDelete}
            >
              {deletePending ? "Deleting…" : "Delete habit"}
            </Button>
          </>
        }
      />
    </div>
  );
}

