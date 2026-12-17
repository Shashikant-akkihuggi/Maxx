import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { MarkdownText } from "@/workspace/ai-coach/components/MarkdownText";
import { VoiceControlsBar } from "@/workspace/ai-coach/components/VoiceControlsBar";
import type { UseAiCoachResult } from "@/workspace/ai-coach/hooks/useAiCoach";
import type { AiCoachWorkspaceContext } from "@/workspace/ai-coach/types/ai-coach.types";
import { useVoiceConversation } from "@/workspace/ai-coach/hooks/useVoiceConversation";

export interface AiCoachViewProps {
  coachState: UseAiCoachResult;
  onBackToDashboard: () => void;
}

const DEFAULT_QUICK_PROMPTS = [
  "Generate a daily plan for today.",
  "What tasks are overdue?",
  "What should I prioritize today?",
  "Give me guidance on my goals and habits.",
  "What is MAX?",
];

function getWorkspaceAwarePrompts(ctx: AiCoachWorkspaceContext | null | undefined): string[] {
  const profiles = ctx?.selectedProfiles ?? [];
  if (profiles.includes("student")) {
    return [
      "Build a study and assignment plan for today.",
      "Which deadlines or exams are due soon?",
      "What should I prioritize right now?",
      "Give me guidance on study consistency and habits.",
    ];
  }
  if (profiles.includes("professional")) {
    return [
      "Prioritize today's work deliverables and deadlines.",
      "Help me prepare a structured daily work plan.",
      "What tasks are overdue?",
      "How should I balance focus blocks and workload today?",
    ];
  }
  if (profiles.includes("personal")) {
    return [
      "Organize my daily routines, habits, and goals.",
      "What personal priorities should I focus on today?",
      "Give me guidance on my habits and consistency.",
      "Generate a calm daily plan for today.",
    ];
  }
  if (profiles.includes("developer")) {
    return [
      "Plan deep-work focus blocks for my top engineering tasks.",
      "What tasks or milestones are overdue?",
      "What should I prioritize today?",
      "Give me guidance on my goals and habits.",
    ];
  }
  if (profiles.includes("entrepreneur")) {
    return [
      "Prioritize my highest-impact goals and tasks today.",
      "Generate a daily execution plan for today.",
      "What commitments or deadlines are coming up?",
      "Give me guidance on my habits and focus time.",
    ];
  }
  return DEFAULT_QUICK_PROMPTS;
}

function formatWorkspaceContextLabel(ctx: AiCoachWorkspaceContext | null | undefined): string | null {
  if (!ctx) return null;
  const profiles = ctx.selectedProfiles?.filter((p) => p !== "blank") ?? [];
  const profilePart =
    profiles.length > 0
      ? profiles.map((p) => (p === "professional" ? "Working Professional" : p[0].toUpperCase() + p.slice(1))).join(" + ")
      : ctx.workspaceKind === "custom"
        ? "Custom Workspace"
        : "Pre-built Workspace";
  return `${ctx.workspaceName} · ${profilePart}`;
}

export function AiCoachView({ coachState, onBackToDashboard }: AiCoachViewProps) {
  const {
    uid,
    workspaceId,
    workspaceContext,
    backendReachable,
    modelStatus,
    statusError,
    checkingStatus,
    observed,
    turns,
    submitting,
    refreshStatus,
    askCoach,
    askCoachStream,
    clearConversation,
  } = coachState;

  const [promptInput, setPromptInput] = useState("");
  const voice = useVoiceConversation({ uid, workspaceId, askCoachStream });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = promptInput.trim();
    if (!clean) return;
    setPromptInput("");
    await askCoach(clean, {
      responseLanguage:
        voice.preferences.responseLanguage !== "same"
          ? voice.preferences.responseLanguage
          : undefined,
    });
  };

  const modelReady = Boolean(backendReachable && modelStatus?.available);
  const quickPrompts = getWorkspaceAwarePrompts(workspaceContext);
  const workspaceLabel = formatWorkspaceContextLabel(workspaceContext);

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
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              AI productivity coach
            </h1>
            {workspaceLabel && (
              <span
                data-testid="ai-coach-workspace-context"
                className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
              >
                {workspaceLabel}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Conversational productivity agent grounded in MAX product knowledge, real Firestore
            records, and authorized workspace actions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {turns.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={submitting}
              onClick={clearConversation}
              className="h-8 text-xs"
            >
              New chat
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={checkingStatus}
            onClick={() => void refreshStatus()}
            className="h-8 text-xs"
          >
            {checkingStatus ? (
              <SpeederLoader variant="inline" showLabel label="Probing…" />
            ) : (
              "Check model status"
            )}
          </Button>
        </div>
      </div>

      {/* Honest Model Availability Banner */}
      <div
        data-testid="ai-coach-status-banner"
        className={cn(
          "rounded-xl border px-4 py-3 text-xs",
          modelReady
            ? "border-emerald-500/40 bg-emerald-500/10 text-foreground"
            : "border-border bg-card text-foreground shadow-card",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium">
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                modelReady ? "bg-emerald-400" : "bg-amber-400",
              )}
            />
            {modelReady ? (
              <span>
                Local model ready: <strong>{modelStatus?.configuredModel}</strong> (
                {modelStatus?.ollamaBaseUrl})
              </span>
            ) : backendReachable && modelStatus ? (
              <span>
                Local AI model unavailable: {modelStatus.reason || "Ollama is offline"}
              </span>
            ) : (
              <span className="inline-flex items-center gap-2">
                {!statusError && <SpeederLoader variant="inline" label="Checking local AI status" />}
                <span>{statusError || "Checking backend API and local Ollama availability…"}</span>
              </span>
            )}
          </div>
          {modelStatus?.installedModels && modelStatus.installedModels.length > 0 && (
            <span className="text-[11px] text-muted-foreground">
              Installed: {modelStatus.installedModels.join(", ")}
            </span>
          )}
        </div>
      </div>

      {/* Strictly Observed Data Summary */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-card">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Observed workspace data (non-AI)
          </h2>
          <span className="text-[11px] text-muted-foreground">{observed.todayIso}</span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: "Pending tasks", value: observed.pendingTasks },
            { label: "Overdue", value: observed.overdueTasks },
            { label: "Active goals", value: observed.activeGoals },
            { label: "Habit weekly", value: `${observed.habitConsistencyPercent}%` },
            { label: "Focus today", value: `${observed.dailyFocusMinutes}m` },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-lg border border-border bg-background-secondary px-3 py-2"
            >
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {stat.label}
              </div>
              <div className="mt-0.5 text-base font-semibold tabular-nums text-foreground">
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {observed.observedPatterns.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
            {observed.observedPatterns.map((p, idx) => (
              <li key={idx}>• {p}</li>
            ))}
          </ul>
        )}
      </section>

      {/* Ask Coach Form + Quick Prompts */}
      <section className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-card">
        <div className="flex flex-wrap gap-1.5">
          {quickPrompts.map((qp) => (
            <button
              key={qp}
              type="button"
              disabled={submitting}
              onClick={() => void askCoach(qp)}
              className="rounded-md border border-border bg-background-secondary px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:opacity-50"
            >
              {qp}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
          <Input
            data-testid="ai-coach-prompt-input"
            placeholder="Ask about MAX, query your workspace, follow up, or say e.g. 'Create urgent task Review PR due tomorrow'…"
            value={promptInput}
            disabled={submitting}
            onChange={(e) => setPromptInput(e.target.value)}
            className="flex-1"
          />
          <Button
            type="submit"
            disabled={submitting || promptInput.trim().length === 0}
            data-testid="ai-coach-submit"
          >
            {submitting ? (
              <SpeederLoader variant="inline" showLabel label="Thinking…" />
            ) : (
              "Ask AI Coach"
            )}
          </Button>
        </form>

        <VoiceControlsBar voice={voice} disabled={submitting} />
      </section>

      {/* Coaching Responses */}
      {turns.length > 0 && (
        <div className="space-y-4">
          {turns.map((turn) => (
            <article
              key={turn.id}
              data-testid={`ai-turn-${turn.id}`}
              className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                <div className="text-sm font-medium text-foreground">{turn.prompt}</div>
                <div className="flex items-center gap-2">
                  {(turn.aiGuidance || turn.clarificationQuestion) && (
                    <button
                      type="button"
                      data-testid="turn-speak-btn"
                      onClick={() => {
                        if (voice.speakingTurnId === turn.id) {
                          voice.stopSpeaking();
                        } else {
                          void voice.speakReply(
                            turn.id,
                            turn.aiGuidance || turn.clarificationQuestion || "",
                            turn.responseLanguage,
                          );
                        }
                      }}
                      className="rounded border border-border bg-background-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                    >
                      {voice.speakingTurnId === turn.id ? "Stop" : "Listen"}
                    </button>
                  )}
                  <span className="text-[11px] text-muted-foreground">
                    {turn.status === "action_ready"
                      ? "Workspace action"
                      : turn.status === "needs_clarification"
                        ? "Clarification requested"
                        : turn.generatedWithAi
                          ? `AI (${turn.model})`
                          : turn.status === "ok" && turn.aiGuidance
                            ? turn.intent === "identity_question"
                              ? "Verified identity"
                              : "Verified response"
                            : "AI unavailable"}
                  </span>
                </div>
              </div>

              {turn.showObservedSnapshot && turn.observed.observedPatterns.length > 0 && (
                <div className="rounded-lg border border-border bg-background-secondary p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                    Observed records snapshot
                  </div>
                  <ul className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
                    {turn.observed.observedPatterns.map((pattern, i) => (
                      <li key={i}>• {pattern}</li>
                    ))}
                  </ul>
                </div>
              )}

              {turn.executedActions && turn.executedActions.length > 0 && (
                <div className="space-y-1.5">
                  {turn.executedActions.map((act, idx) => (
                    <div
                      key={idx}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-xs",
                        act.status === "succeeded"
                          ? "border-emerald-500/40 bg-emerald-500/10 text-foreground"
                          : "border-destructive/40 bg-destructive/10 text-foreground",
                      )}
                    >
                      <span className="font-semibold">
                        {act.status === "succeeded" ? "Executed: " : "Failed: "}
                      </span>
                      {act.summary}
                      {act.error ? ` — ${act.error}` : ""}
                    </div>
                  ))}
                </div>
              )}

              {turn.generatedWithAi ||
              turn.status === "needs_clarification" ||
              turn.status === "action_ready" ||
              (turn.status === "ok" && Boolean(turn.aiGuidance)) ? (
                <div className="space-y-2.5">
                  {turn.generatedWithAi && (
                    <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-primary">
                      Response ({turn.model})
                    </div>
                  )}
                  {turn.aiGuidance && <MarkdownText content={turn.aiGuidance} />}
                  {turn.suggestedPriorities.length > 0 && (
                    <div className="rounded-lg border border-primary/30 bg-primary/10 p-3">
                      <div className="text-[11px] font-semibold text-foreground">
                        Suggested daily priorities
                      </div>
                      <ul className="mt-1 space-y-1 text-xs text-foreground">
                        {turn.suggestedPriorities.map((p, idx) => (
                          <li key={idx}>• {p}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  role="status"
                  className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-foreground"
                >
                  <strong>AI response not generated:</strong>{" "}
                  {turn.unavailableReason ||
                    "Local Ollama model is currently unavailable. No fabricated advice was generated."}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
