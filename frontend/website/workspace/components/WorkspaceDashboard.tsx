import { useEffect, useState } from "react";

import type { WorkspaceWidgetPlacement, WorkspaceWidgetSize } from "@max/types";
import { Button, Input, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import type { UseAiCoachResult } from "@/workspace/ai-coach/hooks/useAiCoach";
import type { ProductivityAnalyticsReport } from "@/workspace/analytics/types/analytics.types";
import type { CalendarEvent } from "@/workspace/calendar/types/calendar.types";
import { WorkspaceModuleIcon } from "@/workspace/components/WorkspaceModuleIcon";
import { getCustomModuleDefinition } from "@/workspace/data/custom-module-catalog";
import { WORKSPACE_MODULES } from "@/workspace/data/modules";
import { getWorkspaceProfileOption } from "@/workspace/data/profiles";
import type { UseFocusSessionsResult } from "@/workspace/focus/hooks/useFocusSessions";
import { formatCountdown } from "@/workspace/focus/utils/focus-timer";
import type { UseGoalsResult } from "@/workspace/goals/hooks/useGoals";
import type { UseHabitsResult } from "@/workspace/habits/hooks/useHabits";
import { useWorkspaceTheme } from "@/workspace/hooks/useWorkspaceTheme";
import { ALL_DASHBOARD_WIDGET_IDS } from "@/workspace/services/workspace-onboarding.service";
import type { UseTasksResult } from "@/workspace/tasks/hooks/useTasks";
import {
  getLocalTodayIso,
  isTaskDueToday,
  isTaskOverdue,
} from "@/workspace/tasks/utils/task-filters";
import type {
  DashboardWidgetId,
  UserWorkspaceRecord,
  WorkspaceItemRecord,
  WorkspaceModuleId,
  WorkspacePageConfig,
} from "@/workspace/types/workspace.types";

export interface WorkspaceDashboardProps {
  workspace?: UserWorkspaceRecord | null;
  customPage?: WorkspacePageConfig | null;
  workspaceName: string;
  taskState: UseTasksResult;
  goalState: UseGoalsResult;
  habitState: UseHabitsResult;
  focusState: UseFocusSessionsResult;
  calendarEvents: readonly CalendarEvent[];
  analyticsReport: ProductivityAnalyticsReport;
  coachState: UseAiCoachResult;
  workspaceItems?: readonly WorkspaceItemRecord[];
  onSelectModule: (id: string) => void;
  onOpenCustomSetup?: () => void;
  onSaveWidgetLayout?: (nextWidgets: WorkspaceWidgetPlacement[]) => Promise<void>;
}

const CHART_SERIES = [
  { label: "Tasks", dotClass: "bg-chart-1" },
  { label: "Goals", dotClass: "bg-chart-2" },
  { label: "Habits", dotClass: "bg-chart-3" },
  { label: "Focus", dotClass: "bg-chart-4" },
];

const CORE_MODULE_IDS = new Set<string>(WORKSPACE_MODULES.map((m) => m.id));

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  summary: "Workspace summary",
  "today-tasks": "Today & overdue tasks",
  deadlines: "Upcoming deadlines",
  "habits-today": "Today's habits",
  "focus-timer": "Focus block",
  "activity-chart": "Activity baseline (7d)",
  "ai-coach": "AI Coach brief",
  "module-directory": "Workspace modules",
  "profile-modules": "Domain trackers",
  "notes-quick": "Recent notes & journal",
};

function colSpanClass(size: WorkspaceWidgetSize): string {
  if (size === "lg") return "lg:col-span-12";
  if (size === "md") return "lg:col-span-6";
  return "lg:col-span-4";
}

export function WorkspaceDashboard({
  workspace,
  customPage = null,
  workspaceName,
  taskState,
  goalState,
  habitState,
  focusState,
  calendarEvents,
  analyticsReport,
  coachState,
  workspaceItems = [],
  onSelectModule,
  onOpenCustomSetup,
  onSaveWidgetLayout,
}: WorkspaceDashboardProps) {
  const { theme, themeIndex, totalThemes } = useWorkspaceTheme();
  const [moduleQuery, setModuleQuery] = useState("");
  const [editingWidgets, setEditingWidgets] = useState(false);
  const [draftWidgets, setDraftWidgets] = useState<WorkspaceWidgetPlacement[]>(
    workspace?.widgetConfig ?? [],
  );
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [savingLayout, setSavingLayout] = useState(false);

  const todayIso = getLocalTodayIso();
  const isCustom = workspace?.kind === "custom";

  useEffect(() => {
    setDraftWidgets(workspace?.widgetConfig ?? []);
  }, [workspace?.id, workspace?.widgetConfig]);

  const { stats: taskStats, loading: tasksLoading, error: tasksError, tasks } = taskState;
  const { stats: goalStats, goals } = goalState;
  const { stats: habitStats, habits, metricsByHabit, completeForDate, undoForDate } = habitState;
  const { activeSession, remainingSeconds, stats: focusStats } = focusState;

  const isModuleEnabled = (moduleId: string): boolean =>
    !isCustom || (workspace?.enabledModules.includes(moduleId) ?? false);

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

  // Build directory of enabled core + specialized domain modules
  const allEnabledModuleEntries = isCustom
    ? (workspace?.enabledModules ?? []).map((modId) => {
        const core = WORKSPACE_MODULES.find((m) => m.id === modId);
        if (core) {
          return {
            id: core.id,
            label: core.label,
            group: core.group,
            description: core.description,
          };
        }
        const specialized = getCustomModuleDefinition(modId);
        if (specialized) {
          return {
            id: specialized.id,
            label: specialized.label,
            group: specialized.category,
            description: specialized.description,
          };
        }
        return {
          id: modId,
          label: modId.replace(/^custom-/, "").replace(/-/g, " "),
          group: "Custom",
          description: "Custom workspace module.",
        };
      })
    : WORKSPACE_MODULES.filter((m) => m.id !== "dashboard");

  const filteredModules = allEnabledModuleEntries.filter((mod) => {
    const q = moduleQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      mod.label.toLowerCase().includes(q) ||
      mod.description.toLowerCase().includes(q) ||
      mod.group.toLowerCase().includes(q)
    );
  });

  const moduleMetaTag = (id: string): string => {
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
      case "advanced-ai":
        return "Premium";
      default: {
        const count = workspaceItems.filter((item) => item.moduleId === id).length;
        return `${count} ${count === 1 ? "entry" : "entries"}`;
      }
    }
  };

  const todayTasks = tasks
    .filter((t) => t.status !== "completed" && (isTaskDueToday(t, todayIso) || isTaskOverdue(t, todayIso)))
    .slice(0, 4);

  const upcomingDeadlines = [
    ...tasks
      .filter((t) => t.status !== "completed" && t.dueDate && t.dueDate > todayIso)
      .map((t) => ({ id: `t-${t.id}`, title: t.title, date: t.dueDate as string, module: "tasks" })),
    ...goals
      .filter((g) => g.status !== "completed" && g.targetDate && g.targetDate >= todayIso)
      .map((g) => ({ id: `g-${g.id}`, title: g.title, date: g.targetDate as string, module: "goals" })),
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

  // Widget editor mutations (Custom Workspace only)
  const addWidgetToDraft = (id: DashboardWidgetId) => {
    if (draftWidgets.some((w) => w.id === id)) return;
    setDraftWidgets((prev) => [
      ...prev,
      { id, size: id === "summary" || id === "module-directory" ? "lg" : "md", order: prev.length },
    ]);
  };

  const removeWidgetFromDraft = (id: string) => {
    setDraftWidgets((prev) =>
      prev.filter((w) => w.id !== id).map((w, idx) => ({ ...w, order: idx })),
    );
  };

  const resizeWidgetInDraft = (id: string, size: WorkspaceWidgetSize) => {
    setDraftWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, size } : w)));
  };

  const reorderWidgets = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    setDraftWidgets((prev) => {
      const fromIdx = prev.findIndex((w) => w.id === fromId);
      const toIdx = prev.findIndex((w) => w.id === toId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy.map((w, idx) => ({ ...w, order: idx }));
    });
  };

  const handleSaveWidgets = async () => {
    if (!onSaveWidgetLayout) return;
    setSavingLayout(true);
    try {
      await onSaveWidgetLayout(draftWidgets);
      setEditingWidgets(false);
    } finally {
      setSavingLayout(false);
    }
  };

  const handleRestoreDefaultWidgets = async () => {
    const defaults: WorkspaceWidgetPlacement[] = [
      { id: "summary", size: "lg", order: 0 },
      { id: "today-tasks", size: "md", order: 1 },
      { id: "habits-today", size: "md", order: 2 },
      { id: "profile-modules", size: "lg", order: 3 },
      { id: "module-directory", size: "lg", order: 4 },
    ];
    setDraftWidgets(defaults);
    if (onSaveWidgetLayout) {
      await onSaveWidgetLayout(defaults);
      setEditingWidgets(false);
    }
  };

  // Render a single widget card body cleanly by ID
  const renderWidgetBody = (widgetId: DashboardWidgetId) => {
    switch (widgetId) {
      case "summary":
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2
                  id="dashboard-tasks-summary"
                  className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground"
                >
                  Productivity overview
                </h2>
                {(tasksLoading || goalState.loading || habitState.loading || focusState.loading) && (
                  <SpeederLoader
                    variant="inline"
                    showLabel
                    label="Syncing…"
                    className="text-muted-foreground"
                  />
                )}
              </div>
              {isModuleEnabled("analytics") && (
                <button
                  type="button"
                  onClick={() => onSelectModule("analytics")}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Full analytics →
                </button>
              )}
            </div>
            {tasksError ? (
              <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs">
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
          </div>
        );

      case "today-tasks":
        return (
          <div className="h-full rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Today &amp; overdue tasks
              </h3>
              {isModuleEnabled("tasks") && (
                <button
                  type="button"
                  onClick={() => onSelectModule("tasks")}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  View all
                </button>
              )}
            </div>
            {todayTasks.length === 0 ? (
              <p className="text-xs text-muted-foreground">No pending tasks due today or overdue.</p>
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
        );

      case "habits-today":
        return (
          <div className="h-full rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Today&apos;s habits
              </h3>
              {isModuleEnabled("habits") && (
                <button
                  type="button"
                  onClick={() => onSelectModule("habits")}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Open habits
                </button>
              )}
            </div>
            {todayHabits.length === 0 ? (
              <p className="text-xs text-muted-foreground">No active habits scheduled for today yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {todayHabits.slice(0, 4).map((habit) => {
                  const done = Boolean(metricsByHabit.get(habit.id)?.completedToday);
                  return (
                    <div key={habit.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                      <span className={cn("truncate", done ? "text-muted-foreground line-through" : "text-foreground")}>
                        {habit.title}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          done ? void undoForDate(habit.id, todayIso) : void completeForDate(habit, todayIso)
                        }
                        className={cn(
                          "shrink-0 rounded border px-2 py-0.5 text-[11px] font-medium",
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
        );

      case "focus-timer":
        return (
          <div className="h-full rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Focus sessions
              </h3>
              {isModuleEnabled("focus") && (
                <button
                  type="button"
                  onClick={() => onSelectModule("focus")}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Open timer
                </button>
              )}
            </div>
            <div className="mt-2.5 text-2xl font-semibold tabular-nums text-foreground">
              {activeSession ? formatCountdown(remainingSeconds) : `${focusStats.dailyFocusMinutes}m`}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {activeSession
                ? `Active ${activeSession.mode.replace("_", " ")}: ${activeSession.taskTitle || "Unlinked focus block"}`
                : `${focusStats.totalCompletedSessions} completed session(s) recorded.`}
            </p>
          </div>
        );

      case "deadlines":
        return (
          <div className="h-full rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Upcoming deadlines
              </h3>
              {isModuleEnabled("calendar") && (
                <button
                  type="button"
                  onClick={() => onSelectModule("calendar")}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Calendar
                </button>
              )}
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
        );

      case "activity-chart":
        return (
          <div className="h-full rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Activity baseline (7d)
              </h3>
              <span className="text-[11px] text-muted-foreground">
                {focusStats.weeklyFocusMinutes}m focus
              </span>
            </div>
            <div className="mt-3 rounded-lg border border-border bg-background-secondary px-3 py-2.5">
              <div className="grid h-16 grid-cols-7 items-end gap-1.5 border-b border-chart-grid pb-2">
                {analyticsReport.dailyActivity7d.map((day) => {
                  const score =
                    day.tasksCompleted + day.habitsCompleted + Math.round(day.focusMinutes / 15);
                  const heightPct =
                    score > 0 ? Math.max(15, Math.round((score / maxDayBar) * 100)) : 6;
                  return (
                    <div
                      key={day.dateIso}
                      title={`${day.dateIso}: ${day.tasksCompleted} tasks, ${day.habitsCompleted} habits`}
                      className="flex h-full flex-col items-center justify-end gap-1"
                    >
                      <span
                        className={cn("w-full rounded-sm", score > 0 ? "bg-primary" : "bg-chart-grid")}
                        style={{ height: `${heightPct}%` }}
                      />
                      <span className="text-[10px] text-muted-foreground">{day.label}</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                {CHART_SERIES.map((item) => (
                  <span key={item.label} className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className={`h-2 w-2 rounded-full ${item.dotClass}`} />
                    {item.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        );

      case "ai-coach":
        return (
          <div className="h-full rounded-xl border border-border bg-card p-4 shadow-card">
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
                "Record workspace activity to unlock grounded coaching."}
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
        );

      case "profile-modules": {
        const domainIds = (workspace?.enabledModules ?? []).filter((id) => !CORE_MODULE_IDS.has(id));
        return (
          <div className="rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Enabled domain modules ({domainIds.length})
              </h3>
              {onOpenCustomSetup && (
                <button
                  type="button"
                  onClick={onOpenCustomSetup}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Manage modules
                </button>
              )}
            </div>
            {domainIds.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No specialized domain modules added yet.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {domainIds.map((id) => {
                  const def = getCustomModuleDefinition(id);
                  const count = workspaceItems.filter((item) => item.moduleId === id).length;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectModule(id)}
                      className="flex items-center justify-between rounded-lg border border-border bg-background-secondary px-3 py-2 text-left text-xs hover:border-primary/50"
                    >
                      <span className="truncate font-medium text-foreground">
                        {def?.label ?? id.replace(/^custom-/, "").replace(/-/g, " ")}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {id === "github-integration"
                          ? workspace?.integrations.githubUsername
                            ? `@${workspace.integrations.githubUsername}`
                            : "Unconfigured"
                          : `${count} items`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      }

      case "notes-quick": {
        const recentNotes = workspaceItems.filter((i) => i.entryType === "note").slice(0, 4);
        return (
          <div className="h-full rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Recent notes &amp; journal
              </h3>
              {isModuleEnabled("notes") && (
                <button
                  type="button"
                  onClick={() => onSelectModule("notes")}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Open notes
                </button>
              )}
            </div>
            {recentNotes.length === 0 ? (
              <p className="text-xs text-muted-foreground">No notes recorded yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {recentNotes.map((note) => (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => onSelectModule(note.moduleId)}
                    className="flex w-full items-center justify-between py-1.5 text-left text-xs hover:text-primary"
                  >
                    <span className="truncate font-medium text-foreground">{note.title}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{note.category}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      }

      case "module-directory":
      default:
        return (
          <div className="space-y-3">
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
                      className="group flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-muted/45"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background-secondary text-muted-foreground group-hover:text-primary">
                        <WorkspaceModuleIcon
                          moduleId={
                            (CORE_MODULE_IDS.has(mod.id) ? mod.id : "tasks") as WorkspaceModuleId
                          }
                          className="h-4 w-4"
                        />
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
                      <span className="hidden rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary sm:inline-block">
                        {moduleMetaTag(mod.id)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                  No modules match &ldquo;{moduleQuery}&rdquo;.
                </div>
              )}
            </div>
          </div>
        );
    }
  };

  // Custom Workspace View: Dynamic Widget Grid + Drag-and-Drop + Resize + Empty State
  if (isCustom && workspace) {
    const activeLayout = customPage ? customPage.layout : workspace.layout;
    const widgetsToDisplay: WorkspaceWidgetPlacement[] = editingWidgets
      ? draftWidgets
      : customPage
        ? customPage.widgetIds.map((id, idx) => ({
            id,
            size: workspace.widgetConfig.find((w) => w.id === id)?.size ?? "md",
            order: idx,
          }))
        : workspace.widgetConfig;

    const missingWidgets = ALL_DASHBOARD_WIDGET_IDS.filter(
      (id) => !draftWidgets.some((w) => w.id === id),
    );

    return (
      <div
        className={cn(
          "space-y-7",
          activeLayout === "compact" && "space-y-4",
          activeLayout === "focus" && "mx-auto max-w-4xl space-y-6",
        )}
      >
        <section className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Custom Workspace
                {workspace.setupMode
                  ? ` · ${workspace.setupMode === "auto" ? "Auto Select" : "Manual"}`
                  : ""}
              </span>
              {workspace.selectedProfiles.map((p) => (
                <span
                  key={p}
                  className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
                >
                  {getWorkspaceProfileOption(p).shortLabel}
                </span>
              ))}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
              {customPage ? `${workspaceName} — ${customPage.title}` : workspaceName}
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              {workspace.description ||
                "Modular productivity environment built from your selected profiles and configuration."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSaveWidgetLayout && !customPage && (
              <Button
                type="button"
                size="sm"
                variant={editingWidgets ? "secondary" : "outline"}
                data-testid="toggle-edit-widgets-btn"
                onClick={() => setEditingWidgets((v) => !v)}
              >
                {editingWidgets ? "Close layout editor" : "Edit widgets"}
              </Button>
            )}
            {onOpenCustomSetup && (
              <Button
                type="button"
                size="sm"
                data-testid="open-custom-setup-button"
                onClick={onOpenCustomSetup}
              >
                Customize setup
              </Button>
            )}
            {isModuleEnabled("tasks") && (
              <Button type="button" size="sm" variant="secondary" onClick={() => onSelectModule("tasks")}>
                Open Tasks
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="custom-open-ai-coach-btn"
              onClick={() => onSelectModule("ai-coach")}
            >
              AI Coach
            </Button>
          </div>
        </section>

        {editingWidgets && (
          <div
            data-testid="dashboard-widget-editor-bar"
            className="space-y-3 rounded-xl border border-primary/40 bg-primary/10 p-4 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-foreground">
                Drag widgets to reorder, resize (S/M/L), or add/remove widgets.
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleRestoreDefaultWidgets()}
                  className="h-7 text-xs"
                >
                  Restore default layout
                </Button>
                <Button
                  type="button"
                  size="sm"
                  data-testid="save-widget-layout-btn"
                  disabled={savingLayout}
                  onClick={() => void handleSaveWidgets()}
                  className="h-7 text-xs"
                >
                  {savingLayout ? "Saving…" : "Save layout"}
                </Button>
              </div>
            </div>
            {missingWidgets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground">Add widget:</span>
                {missingWidgets.map((id) => (
                  <button
                    key={id}
                    type="button"
                    data-testid={`add-widget-btn-${id}`}
                    onClick={() => addWidgetToDraft(id)}
                    className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] text-foreground hover:border-primary"
                  >
                    + {WIDGET_LABELS[id]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {workspace.customSections.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {workspace.customSections.map((sec) => (
              <span
                key={sec.id}
                className="rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground"
              >
                {sec.title}
              </span>
            ))}
          </div>
        )}

        {widgetsToDisplay.length === 0 ? (
          <section
            data-testid="custom-blank-workspace-state"
            className="rounded-2xl border border-dashed border-border bg-card p-10 text-center shadow-card"
          >
            <h2 className="text-lg font-semibold text-foreground">
              Your workspace is ready. Start by adding your first module.
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-muted-foreground">
              This blank environment has zero predefined clutter. Add modules, custom sections, or
              dashboard widgets anytime.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {onOpenCustomSetup && (
                <Button type="button" size="sm" onClick={onOpenCustomSetup}>
                  Quick-add modules
                </Button>
              )}
              {onSaveWidgetLayout && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setEditingWidgets(true)}
                >
                  Add dashboard widget
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="blank-open-ai-coach-btn"
                onClick={() => onSelectModule("ai-coach")}
              >
                Open AI Coach
              </Button>
            </div>
          </section>
        ) : (
          <div
            className="grid grid-cols-1 lg:grid-cols-12"
            style={{ gap: "var(--workspace-grid-gap, 1rem)" }}
          >
            {widgetsToDisplay.map((placement, idx) => {
              const wId = placement.id as DashboardWidgetId;
              return (
                <div
                  key={wId}
                  data-testid={`dashboard-widget-${wId}`}
                  draggable={editingWidgets}
                  onDragStart={() => setDraggedId(wId)}
                  onDragOver={(e) => {
                    if (editingWidgets) e.preventDefault();
                  }}
                  onDrop={() => {
                    if (editingWidgets && draggedId) {
                      reorderWidgets(draggedId, wId);
                      setDraggedId(null);
                    }
                  }}
                  className={cn(
                    "min-w-0",
                    colSpanClass(placement.size),
                    editingWidgets && "rounded-xl ring-1 ring-primary/40 p-1.5",
                  )}
                >
                  {editingWidgets && (
                    <div className="mb-1.5 flex items-center justify-between gap-2 px-1 text-[10.5px]">
                      <span className="font-semibold text-primary">
                        :: {WIDGET_LABELS[wId] ?? wId}
                      </span>
                      <div className="flex items-center gap-1">
                        {(["sm", "md", "lg"] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => resizeWidgetInDraft(wId, sz)}
                            className={cn(
                              "rounded px-1.5 py-0.5 uppercase",
                              placement.size === sz
                                ? "bg-primary text-primary-foreground"
                                : "border border-border bg-card text-muted-foreground",
                            )}
                          >
                            {sz[0]}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => idx > 0 && reorderWidgets(wId, widgetsToDisplay[idx - 1].id)}
                          className="rounded border border-border px-1.5 py-0.5 disabled:opacity-40"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => removeWidgetFromDraft(wId)}
                          className="rounded border border-destructive/40 px-1.5 py-0.5 text-destructive"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  )}
                  {renderWidgetBody(wId)}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Original Pre-built Workspace Dashboard (preserved cleanly)
  return (
    <div className="space-y-8">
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

      {renderWidgetBody("summary")}

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-6">
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {renderWidgetBody("today-tasks")}
            {renderWidgetBody("habits-today")}
          </section>
          {renderWidgetBody("module-directory")}
        </div>

        <aside className="min-w-0 space-y-4">
          {renderWidgetBody("activity-chart")}
          {renderWidgetBody("deadlines")}
          {renderWidgetBody("ai-coach")}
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
              Pull the cord in the top-right corner to cycle themes without interrupting your session.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
