import { useState } from "react";

import { Button, Input, cn } from "@max/ui";

import type { UseAiCoachResult } from "@/workspace/ai-coach/hooks/useAiCoach";
import type { ProductivityAnalyticsReport } from "@/workspace/analytics/types/analytics.types";
import type { CalendarEvent } from "@/workspace/calendar/types/calendar.types";
import { WorkspaceModuleIcon } from "@/workspace/components/WorkspaceModuleIcon";
import { WORKSPACE_MODULES } from "@/workspace/data/modules";
import type { UseFocusSessionsResult } from "@/workspace/focus/hooks/useFocusSessions";
import { formatCountdown } from "@/workspace/focus/utils/focus-timer";
import type { UseGoalsResult } from "@/workspace/goals/hooks/useGoals";
import type { UseHabitsResult } from "@/workspace/habits/hooks/useHabits";
import { useWorkspaceTheme } from "@/workspace/hooks/useWorkspaceTheme";
import type { UseTasksResult } from "@/workspace/tasks/hooks/useTasks";
import {
  getLocalTodayIso,
  isTaskDueToday,
  isTaskOverdue,
} from "@/workspace/tasks/utils/task-filters";
import type { WorkspaceModuleId } from "@/workspace/types/workspace.types";

export interface WorkspaceDashboardProps {
  workspaceName: string;
  taskState: UseTasksResult;
  goalState: UseGoalsResult;
  habitState: UseHabitsResult;
  focusState: UseFocusSessionsResult;
  calendarEvents: readonly CalendarEvent[];
  analyticsReport: ProductivityAnalyticsReport;
  coachState: UseAiCoachResult;
  onSelectModule: (id: WorkspaceModuleId) => void;
}

const CHART_SERIES = [
  { label: "Tasks", dotClass: "bg-chart-1" },
  { label: "Goals", dotClass: "bg-chart-2" },
  { label: "Habits", dotClass: "bg-chart-3" },
  { label: "Focus", dotClass: "bg-chart-4" },
];

/**
 * Unified pre-built workspace dashboard.
 * Surfaces real calculated metrics, active timer recovery, today's tasks/habits,
 * upcoming deadlines, activity baseline, and grounded AI coach status with zero fake data.
 */
export function WorkspaceDashboard({
  workspaceName,
  taskState,
  goalState,
  habitState,
  focusState,
  calendarEvents,
  analyticsReport,
  coachState,
  onSelectModule,
}: WorkspaceDashboardProps) {
  const { theme, themeIndex, totalThemes } = useWorkspaceTheme();
  const [moduleQuery, setModuleQuery] = useState("");
  const todayIso = getLocalTodayIso();

  const { stats: taskStats, loading: tasksLoading, error: tasksError, tasks } = taskState;
  const { stats: goalStats, goals } = goalState;
  const { stats: habitStats, habits, metricsByHabit, completeForDate, undoForDate } = habitState;
  const { activeSession, remainingSeconds, stats: focusStats } = focusState;

  const summaryItems = [
    {
      label: "Total tasks",
      value: tasksLoading ? "—" : taskStats.total,
      emphasis: "text-foreground",
    },
    {
      label: "Due today",
      value: tasksLoading ? "—" : taskStats.dueToday,
      emphasis: taskStats.dueToday > 0 ? "text-primary" : "text-foreground",
    },
    {
      label: "Overdue",
      value: tasksLoading ? "—" : taskStats.overdue,
      emphasis: taskStats.overdue > 0 ? "text-destructive" : "text-foreground",
    },
    {
      label: "Goal progress",
      value: goalState.loading ? "—" : `${goalStats.averageProgress}%`,
      emphasis: "text-foreground",
    },
    {
      label: "Habits today",
      value: habitState.loading ? "—" : `${habitStats.completedToday}/${habitStats.scheduledToday}`,
      emphasis: "text-emerald-400",
    },
    {
      label: "Focus today",
      value: focusState.loading ? "—" : `${focusStats.dailyFocusMinutes}m`,
      emphasis: "text-foreground",
    },
  ];

  const featureModules = WORKSPACE_MODULES.filter((mod) => mod.id !== "dashboard");
  const filteredModules = featureModules.filter((mod) => {
    const q = moduleQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      mod.label.toLowerCase().includes(q) ||
      mod.description.toLowerCase().includes(q) ||
      mod.group.toLowerCase().includes(q)
    );
  });

  const moduleMetaTag = (id: WorkspaceModuleId): string => {
    switch (id) {
      case "tasks":
        return `${taskStats.pending} pending`;
      case "goals":
        return `${goalStats.active} active · ${goalStats.averageProgress}%`;
      case "habits":
        return `${habitStats.completedToday}/${habitStats.scheduledToday} today`;
      case "focus":
        return activeSession
          ? formatCountdown(remainingSeconds)
          : `${focusStats.dailyFocusMinutes}m today`;
      case "calendar":
        return `${calendarEvents.length} events`;
      case "analytics":
        return `${taskStats.completed} done`;
      case "ai-coach":
        return coachState.backendReachable && coachState.modelStatus?.available
          ? "Model ready"
          : "Grounded";
      default:
        return "Active";
    }
  };

  const todayTasks = tasks
    .filter((t) => t.status !== "completed" && (isTaskDueToday(t, todayIso) || isTaskOverdue(t, todayIso)))
    .slice(0, 4);

  const upcomingDeadlines = [
    ...tasks
      .filter((t) => t.status !== "completed" && t.dueDate && t.dueDate > todayIso)
      .map((t) => ({ id: `t-${t.id}`, title: t.title, date: t.dueDate as string, module: "tasks" as const })),
    ...goals
      .filter((g) => g.status !== "completed" && g.targetDate && g.targetDate >= todayIso)
      .map((g) => ({ id: `g-${g.id}`, title: g.title, date: g.targetDate as string, module: "goals" as const })),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);

  const todayHabits = habits.filter(
    (h) => h.status === "active" && metricsByHabit.get(h.id)?.isScheduledToday,
  );

  const maxDayBar = Math.max(
    1,
    ...analyticsReport.dailyActivity7d.map(
      (d) => d.tasksCompleted + d.habitsCompleted + Math.round(d.focusMinutes / 15),
    ),
  );

  return (
    <div className="space-y-8">
      {/* Calm editorial workspace header directly on the canvas */}
      <section className="flex flex-col gap-5 border-b border-border pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Pre-built Workspace
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
            {workspaceName}
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            One environment for tasks, goals, habits, deep focus, calendar, analytics, and local AI
            coaching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" onClick={() => onSelectModule("tasks")}>
            Open Tasks
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => onSelectModule("focus")}>
            Focus Sessions
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => onSelectModule("ai-coach")}>
            AI Coach
          </Button>
        </div>
      </section>

      {/* Active Focus Session live recovery strip (only shown when running or paused) */}
      {activeSession && (
        <section
          aria-label="Active focus session"
          className="flex flex-col gap-3 rounded-xl border border-primary/40 bg-primary/10 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
              Active {activeSession.mode.replace("_", " ")} ·{" "}
              {activeSession.status === "paused" ? "Paused" : "Running"}
            </div>
            <div className="truncate text-sm font-medium text-foreground">
              {activeSession.taskTitle || "Unlinked focus block"}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="font-mono text-xl font-semibold tabular-nums text-foreground">
              {formatCountdown(remainingSeconds)}
            </span>
            <Button type="button" size="sm" onClick={() => onSelectModule("focus")}>
              Open timer
            </Button>
          </div>
        </section>
      )}

      {/* Real Workspace Overview metrics computed from Firestore */}
      <section aria-labelledby="dashboard-tasks-summary" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2
            id="dashboard-tasks-summary"
            className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground"
          >
            Productivity overview
          </h2>
          <button
            type="button"
            onClick={() => onSelectModule("analytics")}
            className="text-xs font-medium text-primary transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Full analytics →
          </button>
        </div>

        {tasksError ? (
          <div
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-foreground"
          >
            {tasksError}
          </div>
        ) : (
          <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-card sm:grid-cols-3 lg:grid-cols-6 sm:divide-x sm:divide-y-0">
            {summaryItems.map((item) => (
              <div key={item.label} className="min-w-0 px-4 py-3.5">
                <div className="truncate text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                  {item.label}
                </div>
                <div
                  className={`mt-1 text-xl font-semibold tabular-nums tracking-tight ${item.emphasis}`}
                  data-testid={`dashboard-stat-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  {item.value}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Asymmetric two-zone workspace composition */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Primary zone */}
        <div className="min-w-0 space-y-6">
          {/* Today's Tasks & Habit Check-ins */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-4 shadow-card">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Today & overdue tasks
                </h3>
                <button
                  type="button"
                  onClick={() => onSelectModule("tasks")}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  View all
                </button>
              </div>
              {todayTasks.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No pending tasks due today or overdue.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {todayTasks.map((t) => (
                    <div key={t.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                      <span className="truncate text-foreground">{t.title}</span>
                      <span
                        className={cn(
                          "shrink-0 text-[11px] tabular-nums",
                          isTaskOverdue(t, todayIso) ? "text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {t.dueDate}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-card">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Today&apos;s habits
                </h3>
                <button
                  type="button"
                  onClick={() => onSelectModule("habits")}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Open habits
                </button>
              </div>
              {todayHabits.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No active habits scheduled for today yet.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {todayHabits.slice(0, 4).map((habit) => {
                    const m = metricsByHabit.get(habit.id);
                    const done = Boolean(m?.completedToday);
                    return (
                      <div
                        key={habit.id}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <span
                          className={cn(
                            "truncate",
                            done ? "text-muted-foreground line-through" : "text-foreground",
                          )}
                        >
                          {habit.title}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            done ? void undoForDate(habit.id, todayIso) : void completeForDate(habit, todayIso)
                          }
                          className={cn(
                            "shrink-0 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors",
                            done
                              ? "border-primary/40 bg-primary/15 text-primary"
                              : "border-border bg-background-secondary text-foreground hover:border-primary",
                          )}
                        >
                          {done ? "Done" : "Check in"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Hairline-divided module index */}
          <section aria-labelledby="workspace-modules-heading" className="min-w-0 space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <h2
                id="workspace-modules-heading"
                className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground"
              >
                Workspace modules ({filteredModules.length})
              </h2>
              <div className="w-full sm:w-56">
                <Input
                  type="search"
                  aria-label="Filter modules"
                  placeholder="Filter modules…"
                  value={moduleQuery}
                  onChange={(event) => setModuleQuery(event.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
              {filteredModules.length > 0 ? (
                <div className="divide-y divide-border">
                  {filteredModules.map((mod) => (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => onSelectModule(mod.id)}
                      className="group flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-muted/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background-secondary text-muted-foreground transition-colors group-hover:border-primary/40 group-hover:text-primary">
                        <WorkspaceModuleIcon moduleId={mod.id} className="h-4 w-4" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-foreground">{mod.label}</span>
                          <span className="hidden text-[11px] text-muted-foreground/75 sm:inline">
                            · {mod.group}
                          </span>
                        </div>
                        <p className="truncate text-xs text-muted-foreground">{mod.description}</p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="hidden rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary sm:inline-block">
                          {moduleMetaTag(mod.id)}
                        </span>
                        <span className="sr-only">Active</span>
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={1.75}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                          aria-hidden="true"
                        >
                          <path d="M9 18l6-6-6-6" />
                        </svg>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                  No modules match &ldquo;{moduleQuery}&rdquo;.
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Secondary rail */}
        <aside className="min-w-0 space-y-4">
          <div className="rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Activity baseline (7d)
              </h3>
              <span className="text-[11px] text-muted-foreground">
                {focusStats.weeklyFocusMinutes}m focus
              </span>
            </div>

            <div className="mt-3 rounded-lg border border-border bg-background-secondary px-3 py-2.5">
              <div className="grid grid-cols-7 items-end gap-1.5 border-b border-chart-grid pb-2 h-16">
                {analyticsReport.dailyActivity7d.map((day) => {
                  const score =
                    day.tasksCompleted +
                    day.habitsCompleted +
                    Math.round(day.focusMinutes / 15);
                  const heightPct =
                    score > 0 ? Math.max(15, Math.round((score / maxDayBar) * 100)) : 6;
                  return (
                    <div
                      key={day.dateIso}
                      title={`${day.dateIso}: ${day.tasksCompleted} tasks, ${day.habitsCompleted} habits, ${day.focusMinutes}m`}
                      className="flex h-full flex-col items-center justify-end gap-1"
                    >
                      <span
                        className={cn(
                          "w-full rounded-sm transition-all",
                          score > 0 ? "bg-primary" : "bg-chart-grid",
                        )}
                        style={{ height: `${heightPct}%` }}
                      />
                      <span className="text-[10px] text-muted-foreground">{day.label}</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {CHART_SERIES.map((item) => (
                  <span
                    key={item.label}
                    className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"
                  >
                    <span className={`h-2 w-2 rounded-full ${item.dotClass}`} />
                    {item.label}
                  </span>
                ))}
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              {analyticsReport.hasAnyRecords
                ? `${taskStats.completed} tasks done · ${habitStats.weeklyConsistencyPercent}% weekly habit consistency.`
                : "Real metrics appear here automatically once modules record activity."}
            </p>
          </div>

          {/* Upcoming deadlines & AI coach grounded insight */}
          <div className="rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Upcoming deadlines
              </h3>
              <button
                type="button"
                onClick={() => onSelectModule("calendar")}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                Calendar
              </button>
            </div>
            {upcomingDeadlines.length === 0 ? (
              <p className="mt-2.5 text-xs text-muted-foreground">
                No upcoming task or goal deadlines scheduled.
              </p>
            ) : (
              <div className="mt-2.5 divide-y divide-border">
                {upcomingDeadlines.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectModule(item.module)}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left text-xs hover:text-primary"
                  >
                    <span className="truncate text-foreground">{item.title}</span>
                    <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                      {item.date}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                AI Coach brief
              </h3>
              <span className="text-[11px] text-muted-foreground">
                {coachState.backendReachable && coachState.modelStatus?.available
                  ? coachState.modelStatus.configuredModel
                  : "Offline"}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {coachState.observed.observedPatterns[0] ??
                "Record tasks, goals, habits, or focus blocks to unlock grounded guidance."}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onSelectModule("ai-coach")}
              className="mt-3 h-8 w-full text-xs"
            >
              Open AI Coach
            </Button>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Active theme
              </h3>
              <span className="text-[11px] font-medium text-muted-foreground">
                {themeIndex + 1} / {totalThemes}
              </span>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-foreground">{theme.name}</div>
                <div className="truncate text-xs text-muted-foreground">{theme.tagline}</div>
              </div>
              <div className="flex shrink-0 items-center -space-x-1" aria-hidden="true">
                {Object.values(theme.swatches).map((hex, idx) => (
                  <span
                    key={idx}
                    className="h-4 w-4 rounded-full border border-border"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Pull the cord in the top-right corner to cycle themes without interrupting your
              session.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
