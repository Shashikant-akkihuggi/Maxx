import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { PremiumBadge } from "@/premium/components/PremiumBadge";
import type { UseAdvancedAiResult } from "@/workspace/advanced-ai/hooks/useAdvancedAi";
import { MarkdownText } from "@/workspace/ai-coach/components/MarkdownText";
import type { Goal } from "@/workspace/goals/types/goal.types";

export interface AdvancedAiViewProps {
  advancedState: UseAdvancedAiResult;
  goals: readonly Goal[];
  onBackToDashboard: () => void;
  onOpenBasicCoach?: () => void;
}

type AdvancedTabId =
  | "deep"
  | "cross-workspace"
  | "planning"
  | "predictive"
  | "strategy";

const TABS: Array<{ id: AdvancedTabId; label: string }> = [
  { id: "deep", label: "Deep Intelligence" },
  { id: "cross-workspace", label: "Cross-Workspace" },
  { id: "planning", label: "Intelligent Planning" },
  { id: "predictive", label: "Predictive Insights" },
  { id: "strategy", label: "Personalized Strategy" },
];

const ADVANCED_PROMPTS = [
  "Analyze my most productive periods and recurring bottlenecks.",
  "Where are my cross-workspace workload conflicts this week?",
  "Build my personalized weekly execution strategy.",
  "Break down my active goal into milestones and next actions.",
];

export function AdvancedAiView({
  advancedState,
  goals,
  onBackToDashboard,
  onOpenBasicCoach,
}: AdvancedAiViewProps) {
  const {
    report,
    loading,
    error,
    premiumDenied,
    focusGoalId,
    updatingStrategyId,
    creatingTaskTitle,
    createdTaskTitles,
    setFocusGoalId,
    runAnalysis,
    updateStrategy,
    createSuggestedTask,
  } = advancedState;

  const [activeTab, setActiveTab] = useState<AdvancedTabId>("deep");
  const [promptInput, setPromptInput] = useState("");

  const handleAsk = async (e: FormEvent) => {
    e.preventDefault();
    const clean = promptInput.trim();
    if (!clean || loading) return;
    setPromptInput("");
    await runAnalysis({ prompt: clean, saveStrategySnapshot: false });
  };

  if (premiumDenied) {
    return (
      <div
        data-testid="advanced-ai-server-denied"
        className="mx-auto max-w-xl space-y-3 rounded-2xl border border-destructive/40 bg-card p-6 text-center shadow-card"
      >
        <h2 className="text-base font-semibold text-foreground">
          Server-verified Premium entitlement required
        </h2>
        <p className="text-xs text-muted-foreground">
          {error ||
            "Your MAX Premium entitlement could not be verified on the backend. Advanced AI access requires an active Premium status."}
        </p>
        {onOpenBasicCoach && (
          <Button type="button" size="sm" variant="outline" onClick={onOpenBasicCoach}>
            Open Basic AI Coach
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="advanced-ai-view">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            ← Back to Dashboard
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Advanced AI
            </h1>
            <PremiumBadge label="Premium" />
          </div>
          <p className="text-xs text-muted-foreground">
            Deep historical productivity analysis, cross-workspace conflict intelligence,
            multi-step planning, predictive warnings, and tracked AI strategy — powered locally via
            Ollama.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenBasicCoach && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onOpenBasicCoach}
              className="h-8 text-xs"
            >
              Basic AI Coach
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => void runAnalysis({ saveStrategySnapshot: true })}
            className="h-8 text-xs"
          >
            {loading ? "Analyzing…" : "Refresh intelligence"}
          </Button>
        </div>
      </div>

      {/* Prompt & Executive Synthesis */}
      <section className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                report?.generatedWithAi ? "bg-emerald-400" : "bg-amber-400",
              )}
            />
            {report ? (
              report.generatedWithAi ? (
                <span>
                  Local strategic synthesis active via <strong>{report.model}</strong>
                </span>
              ) : (
                <span>
                  Deterministic intelligence active ({report.unavailableReason || "Ollama offline"})
                </span>
              )
            ) : (
              <span>Preparing multi-workspace intelligence…</span>
            )}
          </div>
          {report && (
            <span className="text-[11px] text-muted-foreground">
              Updated {new Date(report.generatedAt).toLocaleTimeString()}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {ADVANCED_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              disabled={loading}
              onClick={() => void runAnalysis({ prompt: qp, saveStrategySnapshot: false })}
              className="rounded-md border border-border bg-background-secondary px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:opacity-50"
            >
              {qp}
            </button>
          ))}
        </div>

        <form onSubmit={handleAsk} className="flex flex-col gap-2 sm:flex-row">
          <Input
            data-testid="advanced-ai-prompt-input"
            placeholder="Ask Advanced AI across all workspaces, deadlines, workload pressure, or weekly strategy…"
            value={promptInput}
            disabled={loading}
            onChange={(e) => setPromptInput(e.target.value)}
            className="flex-1"
          />
          <Button
            type="submit"
            disabled={loading || promptInput.trim().length === 0}
            data-testid="advanced-ai-submit"
          >
            {loading ? (
              <SpeederLoader variant="inline" showLabel label="Analyzing…" />
            ) : (
              "Analyze"
            )}
          </Button>
        </form>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-foreground"
          >
            {error}
          </div>
        )}

        {report?.answer && (
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-4">
            <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-primary">
              Strategic Synthesis ({report.model})
            </div>
            <MarkdownText content={report.answer} />
          </div>
        )}
      </section>

      {loading && !report ? (
        <div className="rounded-xl border border-border bg-card p-10">
          <SpeederLoader
            variant="section"
            label="Analyzing workspaces, historical trends, and strategy outcomes…"
          />
        </div>
      ) : report ? (
        <>
          {/* Section Switcher */}
          <div
            role="tablist"
            aria-label="Advanced AI capabilities"
            className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5"
          >
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  activeTab === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-background-secondary hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* 1. Deep Productivity Intelligence */}
          {activeTab === "deep" && (
            <section className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Deep Productivity Intelligence
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {report.deepIntelligence.sufficiencyNote}
                  </p>
                </div>
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                    report.deepIntelligence.sufficientData
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : "border-amber-500/40 bg-amber-500/10 text-amber-300",
                  )}
                >
                  {report.deepIntelligence.sufficientData ? "Sufficient history" : "Building history"}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-background-secondary p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Most productive period
                  </div>
                  <div className="mt-1 text-sm font-semibold text-foreground">
                    {report.deepIntelligence.mostProductiveWindow ?? "Not enough timestamped data"}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background-secondary p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Lowest activity period
                  </div>
                  <div className="mt-1 text-sm font-semibold text-foreground">
                    {report.deepIntelligence.leastProductiveWindow ?? "Not enough timestamped data"}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background-secondary p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Strongest weekday
                  </div>
                  <div className="mt-1 text-sm font-semibold text-foreground">
                    {report.deepIntelligence.bestWeekday ?? "Not enough history"}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-lg border border-border bg-background-secondary p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Time-of-day completion & focus
                  </h3>
                  <div className="mt-3 space-y-2">
                    {report.deepIntelligence.productivePeriods.map((p) => (
                      <div key={p.period} className="flex items-center justify-between text-xs">
                        <span className="text-foreground">{p.label}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {p.completedTasks} tasks · {p.focusMinutes}m focus
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-background-secondary p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Recurring completion bottlenecks
                  </h3>
                  {report.deepIntelligence.recurringProblems.length === 0 ? (
                    <p className="mt-3 text-xs text-muted-foreground">
                      No recurring completion bottlenecks detected in your current records.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {report.deepIntelligence.recurringProblems.map((prob) => (
                        <li
                          key={prob.id}
                          className="rounded-md border border-border bg-card px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">{prob.title}</span>
                            <span className="text-[10px] uppercase text-muted-foreground">
                              {prob.severity}
                            </span>
                          </div>
                          <p className="mt-0.5 text-muted-foreground">{prob.detail}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 2. Cross-Workspace Intelligence */}
          {activeTab === "cross-workspace" && (
            <section className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-card">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Cross-Workspace Intelligence
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {report.crossWorkspace.summaryNote}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {report.crossWorkspace.workspaces.map((ws) => (
                  <div
                    key={ws.workspaceId}
                    className="rounded-lg border border-border bg-background-secondary p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-foreground">
                        {ws.workspaceName}
                      </span>
                      <span className="rounded border border-border px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                        {ws.kind} · {ws.status}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-muted-foreground">
                      <span>Pending items: {ws.pendingItems}</span>
                      <span>Overdue: {ws.overdueItems}</span>
                    </div>
                    {ws.profiles.length > 0 && (
                      <div className="mt-1.5 truncate text-[11px] text-muted-foreground">
                        Profiles: {ws.profiles.join(", ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-lg border border-border bg-background-secondary p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Overlapping commitments & congestion
                  </h3>
                  {report.crossWorkspace.conflicts.length === 0 ? (
                    <p className="mt-2.5 text-xs text-muted-foreground">
                      No cross-workspace schedule overlaps detected on upcoming dates.
                    </p>
                  ) : (
                    <ul className="mt-2.5 space-y-2">
                      {report.crossWorkspace.conflicts.map((conflict, idx) => (
                        <li
                          key={`${conflict.date}-${idx}`}
                          className="rounded-md border border-border bg-card p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-foreground">{conflict.date}</span>
                            <span className="text-[10px] uppercase text-amber-300">
                              {conflict.severity}
                            </span>
                          </div>
                          <p className="mt-0.5 text-muted-foreground">{conflict.reason}</p>
                          <p className="mt-1 text-[11px] text-foreground/85">
                            {conflict.involvedItems.join(" · ")}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-background-secondary p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Workload distribution recommendations
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-xs text-foreground">
                    {report.crossWorkspace.workloadRecommendations.map((rec, i) => (
                      <li key={i} className="rounded-md border border-border bg-card px-3 py-2">
                        {rec}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          )}

          {/* 3. Intelligent Planning */}
          {activeTab === "planning" && (
            <section className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-card">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Intelligent Planning
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Personalized 7-day workload strategy, deadline/priority queue, and actionable goal
                  decomposition.
                </p>
              </div>

              {/* Weekly Strategy */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Personalized 7-day strategy
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {report.intelligentPlanning.weeklyStrategy.map((day) => (
                    <div
                      key={day.dateIso}
                      className="flex flex-col justify-between rounded-lg border border-border bg-background-secondary p-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{day.dayLabel}</span>
                          <span className="text-[10px] uppercase text-muted-foreground">
                            {day.estimatedLoad}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {day.focusRecommendation}
                        </p>
                      </div>
                      {day.plannedTasks.length > 0 && (
                        <ul className="mt-2 space-y-1 border-t border-border pt-2">
                          {day.plannedTasks.map((t) => (
                            <li key={t.id} className="truncate text-[11px] text-foreground">
                              • {t.title}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Goal Breakdown */}
              <div className="rounded-lg border border-border bg-background-secondary p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Goal-to-milestone & task breakdown
                  </h3>
                  {goals.length > 0 && (
                    <select
                      aria-label="Select goal for breakdown"
                      value={focusGoalId ?? report.intelligentPlanning.goalBreakdown?.goalId ?? ""}
                      onChange={(e) => {
                        const nextId = e.target.value || null;
                        setFocusGoalId(nextId);
                        void runAnalysis({ focusGoalId: nextId, saveStrategySnapshot: false });
                      }}
                      className="h-8 rounded-md border border-border bg-card px-2.5 text-xs text-foreground"
                    >
                      {goals.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {report.intelligentPlanning.goalBreakdown ? (
                  <div className="mt-3 space-y-3">
                    <div className="text-xs font-semibold text-foreground">
                      Goal: {report.intelligentPlanning.goalBreakdown.goalTitle}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {report.intelligentPlanning.goalBreakdown.suggestedMilestones.map((ms, i) => (
                        <span
                          key={i}
                          className="rounded-md border border-border bg-card px-2.5 py-1 text-[11px] text-muted-foreground"
                        >
                          Milestone {i + 1}: {ms}
                        </span>
                      ))}
                    </div>
                    {report.intelligentPlanning.goalBreakdown.suggestedTasks.length > 0 && (
                      <div className="space-y-2">
                        {report.intelligentPlanning.goalBreakdown.suggestedTasks.map((task, idx) => {
                          const alreadyAdded = createdTaskTitles.includes(task.title);
                          return (
                            <div
                              key={`${task.title}-${idx}`}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-foreground">{task.title}</div>
                                <div className="text-[11px] text-muted-foreground">
                                  {task.rationale} {task.dueDate ? `· Due ${task.dueDate}` : ""}
                                </div>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={alreadyAdded || creatingTaskTitle === task.title}
                                onClick={() => void createSuggestedTask(task)}
                                className="h-7 text-[11px]"
                              >
                                {alreadyAdded
                                  ? "Added to Tasks"
                                  : creatingTaskTitle === task.title
                                    ? "Adding…"
                                    : "Add task"}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-2.5 text-xs text-muted-foreground">
                    Create an active goal in the Goals module to generate milestone task
                    breakdowns.
                  </p>
                )}
              </div>
            </section>
          )}

          {/* 4. Predictive Insights */}
          {activeTab === "predictive" && (
            <section className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-card">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Predictive Insights
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {report.predictiveInsights.workloadPressureExplanation}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-border bg-background-secondary p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Overdue trend
                  </div>
                  <div className="mt-1 text-sm font-semibold text-foreground">
                    {report.predictiveInsights.overdueTrendLabel}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background-secondary p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Due next 7 days
                  </div>
                  <div className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    {report.predictiveInsights.upcoming7dDueCount}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background-secondary p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    14d weekly pace
                  </div>
                  <div className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    {report.predictiveInsights.weeklyCompletionVelocity !== null
                      ? `${report.predictiveInsights.weeklyCompletionVelocity}/wk`
                      : "Insufficient history"}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background-secondary p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Workload pressure
                  </div>
                  <div className="mt-1 text-sm font-semibold capitalize text-foreground">
                    {report.predictiveInsights.workloadPressureLabel.replace("_", " ")}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Evidence-based warnings
                </h3>
                {report.predictiveInsights.warnings.length === 0 ? (
                  <p className="rounded-lg border border-border bg-background-secondary p-3 text-xs text-muted-foreground">
                    No immediate overdue or workload-pressure warnings detected.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {report.predictiveInsights.warnings.map((w, idx) => (
                      <div
                        key={idx}
                        className={cn(
                          "rounded-lg border p-3 text-xs",
                          w.level === "critical"
                            ? "border-destructive/40 bg-destructive/10"
                            : w.level === "warning"
                              ? "border-amber-500/40 bg-amber-500/10"
                              : "border-border bg-background-secondary",
                        )}
                      >
                        <div className="font-semibold text-foreground">{w.title}</div>
                        <p className="mt-0.5 text-muted-foreground">{w.evidence}</p>
                        <p className="mt-1 text-[11px] font-medium text-foreground">
                          Action: {w.recommendedAction}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 5. Personalized AI Strategy */}
          {activeTab === "strategy" && (
            <section className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-card">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Personalized AI Strategy & Effectiveness Tracking
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {report.personalizedStrategy.summaryNote}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Recommended actions from your history
                </h3>
                {report.personalizedStrategy.currentRecommendations.length === 0 ? (
                  <p className="rounded-lg border border-border bg-background-secondary p-3 text-xs text-muted-foreground">
                    Add tasks, habits, or focus sessions to generate baseline-tracked strategy
                    recommendations.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {report.personalizedStrategy.currentRecommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-background-secondary p-3.5 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">{rec.title}</span>
                            <span className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              {rec.focusArea}
                            </span>
                          </div>
                          <p className="text-muted-foreground">{rec.recommendation}</p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={updatingStrategyId === rec.id}
                          onClick={() => void updateStrategy(rec.id, "applied")}
                          className="h-7 text-[11px]"
                        >
                          {rec.status === "applied"
                            ? "Applied"
                            : updatingStrategyId === rec.id
                              ? "Saving…"
                              : "Mark applied"}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Tracked recommendation outcomes
                </h3>
                {report.personalizedStrategy.effectivenessHistory.length === 0 ? (
                  <p className="rounded-lg border border-border bg-background-secondary p-3 text-xs text-muted-foreground">
                    No prior strategy snapshots evaluated yet. Baselines saved today will appear
                    here automatically on future reviews.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {report.personalizedStrategy.effectivenessHistory.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-border bg-background-secondary p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{item.title}</span>
                          <div className="flex items-center gap-2">
                            <span className="rounded border border-border px-2 py-0.5 text-[10px] uppercase text-muted-foreground">
                              {item.evaluation?.outcome.replace(/_/g, " ") ?? item.status}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={updatingStrategyId === item.id}
                              onClick={() => void updateStrategy(item.id, "evaluated")}
                              className="h-6 px-2 text-[11px]"
                            >
                              Re-check
                            </Button>
                          </div>
                        </div>
                        {item.evaluation && (
                          <p className="mt-1 text-muted-foreground">{item.evaluation.summary}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}

