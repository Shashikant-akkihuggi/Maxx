import { Button, EmptyState } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { WorkspaceModuleIcon } from "@/workspace/components/WorkspaceModuleIcon";
import { FocusTimerCard } from "@/workspace/focus/components/FocusTimerCard";
import type { UseFocusSessionsResult } from "@/workspace/focus/hooks/useFocusSessions";
import type { Task } from "@/workspace/tasks/types/task.types";

export interface FocusViewProps {
  focusState: UseFocusSessionsResult;
  tasks: readonly Task[];
  onBackToDashboard: () => void;
}

const MODE_LABELS = {
  focus: "Focus",
  short_break: "Short break",
  long_break: "Long break",
} as const;

export function FocusView({ focusState, tasks, onBackToDashboard }: FocusViewProps) {
  const { sessions, stats, loading, error, clearError, retry } = focusState;

  const history = sessions.filter((s) => s.status === "completed" || s.status === "cancelled");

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
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Focus sessions</h1>
          <p className="text-xs text-muted-foreground">
            {stats.dailyFocusMinutes}m today · {stats.weeklyFocusMinutes}m this week ·{" "}
            {stats.totalCompletedSessions} completed focus sessions
          </p>
        </div>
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

      <FocusTimerCard focusState={focusState} tasks={tasks} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Today", value: `${stats.dailyFocusMinutes} min` },
          { label: "This week", value: `${stats.weeklyFocusMinutes} min` },
          { label: "Completed sessions", value: String(stats.totalCompletedSessions) },
          { label: "Avg session", value: `${stats.averageSessionMinutes} min` },
        ].map((metric) => (
          <div key={metric.label} className="rounded-xl border border-border bg-card px-4 py-3 shadow-card">
            <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
              {metric.label}
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-foreground">
              {metric.value}
            </div>
          </div>
        ))}
      </div>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Session history ({history.length})
        </h2>

        {loading ? (
          <div className="rounded-xl border border-border bg-card">
            <SpeederLoader variant="section" label="Loading focus history…" />
          </div>
        ) : history.length === 0 ? (
          <EmptyState
            icon={<WorkspaceModuleIcon moduleId="focus" className="h-5 w-5" />}
            title="No completed sessions yet"
            description="Start a focus timer above. Active timers recover automatically across refreshes."
          />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-card">
            {history.slice(0, 30).map((session) => {
              const mins = Math.max(1, Math.round(session.completedDurationSeconds / 60));
              return (
                <div
                  key={session.id}
                  className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-foreground">
                      <span>{MODE_LABELS[session.mode]}</span>
                      <span className="rounded border border-border bg-background-secondary px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                        {session.status}
                      </span>
                      <span className="text-muted-foreground">· {mins} min</span>
                      {session.taskTitle && (
                        <span className="truncate text-primary">· {session.taskTitle}</span>
                      )}
                    </div>
                    {session.notes && (
                      <p className="truncate text-xs text-muted-foreground">{session.notes}</p>
                    )}
                  </div>
                  <div className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {session.date}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

