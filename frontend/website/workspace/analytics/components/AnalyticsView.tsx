import { useState } from "react";

import { EmptyState, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

import type {
  AnalyticsTimeframe,
  ProductivityAnalyticsReport,
} from "@/workspace/analytics/types/analytics.types";
import { WorkspaceModuleIcon } from "@/workspace/components/WorkspaceModuleIcon";

export interface AnalyticsViewProps {
  report: ProductivityAnalyticsReport;
  loading: boolean;
  onBackToDashboard: () => void;
}

export function AnalyticsView({ report, loading, onBackToDashboard }: AnalyticsViewProps) {
  const [timeframe, setTimeframe] = useState<AnalyticsTimeframe>("daily");

  const series =
    timeframe === "daily"
      ? report.dailyActivity7d.map((p) => ({
          key: p.dateIso,
          label: p.label,
          tasks: p.tasksCompleted,
          habits: p.habitsCompleted,
          focusMinutes: p.focusMinutes,
        }))
      : timeframe === "weekly"
        ? report.weeklyTrends6w.map((p) => ({
            key: p.key,
            label: p.label,
            tasks: p.tasksCompleted,
            habits: p.habitsCompleted,
            focusMinutes: p.focusMinutes,
          }))
        : report.monthlyTrends4m.map((p) => ({
            key: p.key,
            label: p.label,
            tasks: p.tasksCompleted,
            habits: p.habitsCompleted,
            focusMinutes: p.focusMinutes,
          }));

  const maxActivity = Math.max(
    1,
    ...series.map((p) => p.tasks + p.habits + Math.round(p.focusMinutes / 15)),
  );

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
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Productivity analytics
          </h1>
          <p className="text-xs text-muted-foreground">
            Computed directly from your Firestore records across tasks, goals, habits, and focus
            sessions.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-border bg-card">
          <SpeederLoader variant="section" label="Calculating analytics from records…" />
        </div>
      ) : !report.hasAnyRecords ? (
        <EmptyState
          icon={<WorkspaceModuleIcon moduleId="analytics" className="h-5 w-5" />}
          title="No productivity records yet"
          description="Create tasks, goals, habits, or focus sessions to see real completion rates, streaks, and trend breakdowns here."
        />
      ) : (
        <>
          {/* 4 Domain Analytics Summaries */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Tasks */}
            <section className="rounded-xl border border-border bg-card p-5 shadow-card">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Tasks
                </h2>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {report.tasks.completionRate}% rate
                </span>
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                {[
                  { label: "Total", value: report.tasks.total },
                  { label: "Done", value: report.tasks.completed },
                  { label: "Pending", value: report.tasks.pending },
                  { label: "Overdue", value: report.tasks.overdue },
                ].map((m) => (
                  <div key={m.label} className="rounded-lg border border-border bg-background-secondary py-2">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {m.label}
                    </div>
                    <div className="mt-0.5 text-base font-semibold tabular-nums text-foreground">
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Goals */}
            <section className="rounded-xl border border-border bg-card p-5 shadow-card">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Goals & milestones
                </h2>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {report.goals.averageProgress}% avg progress
                </span>
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                {[
                  { label: "Active", value: report.goals.active },
                  { label: "Done", value: report.goals.completed },
                  {
                    label: "Milestones",
                    value: `${report.goals.completedMilestones}/${report.goals.totalMilestones}`,
                  },
                  { label: "MS rate", value: `${report.goals.milestoneCompletionRate}%` },
                ].map((m) => (
                  <div key={m.label} className="rounded-lg border border-border bg-background-secondary py-2">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {m.label}
                    </div>
                    <div className="mt-0.5 text-base font-semibold tabular-nums text-foreground">
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Habits */}
            <section className="rounded-xl border border-border bg-card p-5 shadow-card">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Habits consistency
                </h2>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {report.habits.weeklyConsistency}% weekly
                </span>
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                {[
                  { label: "Active", value: report.habits.activeHabits },
                  { label: "Monthly", value: `${report.habits.monthlyConsistency}%` },
                  { label: "Top streak", value: report.habits.topCurrentStreak },
                  { label: "Best", value: report.habits.bestStreak },
                ].map((m) => (
                  <div key={m.label} className="rounded-lg border border-border bg-background-secondary py-2">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {m.label}
                    </div>
                    <div className="mt-0.5 text-base font-semibold tabular-nums text-foreground">
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Focus */}
            <section className="rounded-xl border border-border bg-card p-5 shadow-card">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Focus sessions
                </h2>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {report.focus.totalFocusMinutes} min total
                </span>
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                {[
                  { label: "Today", value: `${report.focus.dailyFocusMinutes}m` },
                  { label: "Week", value: `${report.focus.weeklyFocusMinutes}m` },
                  { label: "Sessions", value: report.focus.completedSessions },
                  { label: "Avg", value: `${report.focus.averageSessionMinutes}m` },
                ].map((m) => (
                  <div key={m.label} className="rounded-lg border border-border bg-background-secondary py-2">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {m.label}
                    </div>
                    <div className="mt-0.5 text-base font-semibold tabular-nums text-foreground">
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Trend Bars */}
          <section className="rounded-xl border border-border bg-card p-5 shadow-card">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Activity trends
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Real recorded tasks completed, habit check-ins, and focus minutes.
                </p>
              </div>

              <div className="flex w-fit items-center gap-1 rounded-lg border border-border bg-background-secondary p-1">
                {(
                  [
                    { id: "daily", label: "Daily (7d)" },
                    { id: "weekly", label: "Weekly (6w)" },
                    { id: "monthly", label: "Monthly (4m)" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTimeframe(t.id)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      timeframe === t.id
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-7 gap-2 items-end h-36 border-b border-border pb-2" style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>
              {series.map((point) => {
                const score =
                  point.tasks + point.habits + Math.round(point.focusMinutes / 15);
                const heightPct = score > 0 ? Math.max(8, Math.round((score / maxActivity) * 100)) : 2;
                return (
                  <div
                    key={point.key}
                    title={`${point.label}: ${point.tasks} tasks, ${point.habits} habits, ${point.focusMinutes}m focus`}
                    className="flex h-full flex-col items-center justify-end gap-1.5"
                  >
                    <div className="w-full max-w-[36px] flex flex-col justify-end h-24 rounded bg-background-secondary/70 overflow-hidden p-0.5">
                      <div
                        className={cn(
                          "w-full rounded-sm transition-all duration-300",
                          score > 0 ? "bg-primary" : "bg-border",
                        )}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="truncate text-[10px] font-medium text-muted-foreground">
                      {point.label}
                    </span>
                    <span className="text-[10px] tabular-nums text-muted-foreground/80">
                      {point.tasks + point.habits} · {point.focusMinutes}m
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

