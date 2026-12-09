import { useCallback, useEffect, useMemo, useState } from "react";

import {
  buildCoachSnapshot,
  computeClientObservedSummary,
  getCurrentUserIdToken,
  probeAiCoachStatus,
  reportAiActionExecution,
  requestAiCoachGuidance,
  resolveAuthenticatedUserProfileContext,
} from "@/workspace/ai-coach/services/ai-coach.service";
import {
  executeCoachPlannedActions,
  type CoachActionExecutors,
} from "@/workspace/ai-coach/services/coach-actions.service";
import { resolveNavigationCommand } from "@/workspace/ai-coach/utils/navigation-intent";
import type {
  AiCoachHistoryMessage,
  AiCoachModelStatus,
  AiCoachObservedSummary,
  AiCoachTurn,
  AiCoachUserProfileContext,
} from "@/workspace/ai-coach/types/ai-coach.types";
import type { CalendarEvent } from "@/workspace/calendar/types/calendar.types";
import type { FocusSession } from "@/workspace/focus/types/focus.types";
import type { Goal } from "@/workspace/goals/types/goal.types";
import type { Habit, HabitMetrics } from "@/workspace/habits/types/habit.types";
import type { Task } from "@/workspace/tasks/types/task.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface UseAiCoachResult {
  backendReachable: boolean;
  modelStatus: AiCoachModelStatus | null;
  statusError: string | null;
  checkingStatus: boolean;
  observed: AiCoachObservedSummary;
  turns: AiCoachTurn[];
  submitting: boolean;
  refreshStatus: () => Promise<void>;
  askCoach: (prompt: string) => Promise<void>;
  clearConversation: () => void;
}

function makeConversationId(uid: string | null): string {
  return `conv_${uid ?? "anon"}_${Date.now()}`;
}

export function buildHistoryFromTurns(turnsNewestFirst: readonly AiCoachTurn[]): AiCoachHistoryMessage[] {
  const chronological = [...turnsNewestFirst].slice(0, 6).reverse();
  const history: AiCoachHistoryMessage[] = [];
  for (const turn of chronological) {
    history.push({
      role: "user",
      content: turn.prompt,
      intent: turn.intent,
      referencedTaskIds: turn.referencedEntityIds?.tasks,
      referencedGoalIds: turn.referencedEntityIds?.goals,
      referencedHabitIds: turn.referencedEntityIds?.habits,
      referencedEventIds: turn.referencedEntityIds?.events,
    });
    const reply = turn.aiGuidance || turn.clarificationQuestion || turn.unavailableReason || "";
    if (reply) {
      history.push({
        role: "assistant",
        content: reply,
        intent: turn.intent,
        referencedTaskIds: turn.referencedEntityIds?.tasks,
        referencedGoalIds: turn.referencedEntityIds?.goals,
        referencedHabitIds: turn.referencedEntityIds?.habits,
        referencedEventIds: turn.referencedEntityIds?.events,
      });
    }
  }
  return history;
}

export function useAiCoach(params: {
  uid: string | null;
  userProfile?: AiCoachUserProfileContext | null;
  workspaceId: string;
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  metricsByHabit: Map<string, HabitMetrics>;
  focusSessions: readonly FocusSession[];
  calendarEvents?: readonly CalendarEvent[];
  actionExecutors?: CoachActionExecutors;
}): UseAiCoachResult {
  const {
    uid,
    userProfile,
    workspaceId,
    tasks,
    goals,
    habits,
    metricsByHabit,
    focusSessions,
    calendarEvents = [],
    actionExecutors,
  } = params;

  const [backendReachable, setBackendReachable] = useState(false);
  const [modelStatus, setModelStatus] = useState<AiCoachModelStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [turns, setTurns] = useState<AiCoachTurn[]>([]);
  const [conversationId, setConversationId] = useState<string>(() => makeConversationId(uid));

  // Isolate conversations strictly per signed-in user
  useEffect(() => {
    setTurns([]);
    setConversationId(makeConversationId(uid));
  }, [uid]);

  const todayIso = getLocalTodayIso();

  const observed = useMemo(
    () =>
      computeClientObservedSummary({
        tasks,
        goals,
        habits,
        metricsByHabit,
        focusSessions,
        todayIso,
      }),
    [tasks, goals, habits, metricsByHabit, focusSessions, todayIso],
  );

  const refreshStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const probe = await probeAiCoachStatus();
      setBackendReachable(probe.backendReachable);
      setModelStatus(probe.modelStatus);
      setStatusError(probe.error);
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const clearConversation = useCallback(() => {
    setTurns([]);
    setConversationId(makeConversationId(uid));
  }, [uid]);

  const askCoach = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt || submitting) return;

      setSubmitting(true);
      const createdAtIso = new Date().toISOString();
      const id = `turn_${Date.now()}`;

      try {
        // Resolve clear workspace navigation commands locally before calling Ollama
        const nav = resolveNavigationCommand(prompt);
        if (nav.kind === "clarify") {
          setTurns((prev) => [
            {
              id,
              prompt,
              createdAtIso,
              status: "needs_clarification",
              intent: "navigation_action",
              generatedWithAi: false,
              model: modelStatus?.configuredModel ?? "qwen2.5:1.5b",
              unavailableReason: null,
              observed,
              aiGuidance: nav.question,
              suggestedPriorities: [],
              clarificationQuestion: nav.question,
              showObservedSnapshot: false,
            },
            ...prev,
          ]);
          return;
        }

        if (nav.kind === "navigate") {
          if (!actionExecutors?.navigateToModule) {
            setTurns((prev) => [
              {
                id,
                prompt,
                createdAtIso,
                status: "needs_clarification",
                intent: "navigation_action",
                generatedWithAi: false,
                model: modelStatus?.configuredModel ?? "qwen2.5:1.5b",
                unavailableReason: null,
                observed,
                aiGuidance: "Workspace navigation is currently unavailable.",
                suggestedPriorities: [],
                showObservedSnapshot: false,
              },
              ...prev,
            ]);
            return;
          }

          actionExecutors.navigateToModule(nav.moduleId);
          setTurns((prev) => [
            {
              id,
              prompt,
              createdAtIso,
              status: "action_ready",
              intent: "navigation_action",
              generatedWithAi: false,
              model: modelStatus?.configuredModel ?? "qwen2.5:1.5b",
              unavailableReason: null,
              observed,
              aiGuidance: nav.confirmation,
              suggestedPriorities: [],
              executedActions: [
                {
                  tool: "navigate_to_module",
                  status: "succeeded",
                  summary: nav.confirmation,
                },
              ],
              showObservedSnapshot: false,
            },
            ...prev,
          ]);
          return;
        }

        const idToken = uid ? await getCurrentUserIdToken() : null;
        if (!uid || !idToken) {
          setTurns((prev) => [
            {
              id,
              prompt,
              createdAtIso,
              status: "backend_unreachable",
              generatedWithAi: false,
              model: modelStatus?.configuredModel ?? "qwen2.5:1.5b",
              unavailableReason: "Sign in to request AI coaching.",
              observed,
              aiGuidance: "",
              suggestedPriorities: [],
            },
            ...prev,
          ]);
          return;
        }

        const snapshot = buildCoachSnapshot({
          tasks,
          goals,
          habits,
          metricsByHabit,
          focusSessions,
          calendarEvents,
          todayIso,
        });

        const resolvedUserProfile = await resolveAuthenticatedUserProfileContext(uid, userProfile);
        const history = buildHistoryFromTurns(turns);

        const result = await requestAiCoachGuidance({
          idToken,
          request: {
            workspaceId,
            conversationId,
            prompt,
            todayIso,
            userProfile: resolvedUserProfile ?? undefined,
            history,
            snapshot,
          },
        });

        if (!result.reachable) {
          setTurns((prev) => [
            {
              id,
              prompt,
              createdAtIso,
              status: "backend_unreachable",
              generatedWithAi: false,
              model: modelStatus?.configuredModel ?? "qwen2.5:1.5b",
              unavailableReason: result.error,
              observed,
              aiGuidance: "",
              suggestedPriorities: [],
            },
            ...prev,
          ]);
          return;
        }

        const data = result.data;
        setBackendReachable(true);

        if (data.status === "action_ready" && (data.plannedActions?.length ?? 0) > 0) {
          if (!actionExecutors) {
            setTurns((prev) => [
              {
                id,
                prompt,
                createdAtIso,
                status: "needs_clarification",
                intent: data.intent,
                generatedWithAi: false,
                model: data.model,
                unavailableReason: "Workspace action executors are unavailable right now.",
                observed: data.observed,
                aiGuidance: "Workspace action services are not connected here.",
                suggestedPriorities: [],
                referencedEntityIds: data.referencedEntityIds,
                showObservedSnapshot: false,
              },
              ...prev,
            ]);
            return;
          }

          const execution = await executeCoachPlannedActions(
            data.plannedActions ?? [],
            actionExecutors,
          );

          const feedback = await reportAiActionExecution({
            idToken,
            request: {
              workspaceId,
              prompt,
              todayIso,
              executedActions: execution.results,
            },
          });

          const finalGuidance = feedback?.aiGuidance?.trim()
            ? feedback.aiGuidance.trim()
            : execution.messageMarkdown;

          const mergedRefs = {
            tasks: Array.from(
              new Set([
                ...(data.referencedEntityIds?.tasks ?? []),
                ...execution.createdRefs.tasks,
              ]),
            ),
            goals: Array.from(
              new Set([
                ...(data.referencedEntityIds?.goals ?? []),
                ...execution.createdRefs.goals,
              ]),
            ),
            habits: Array.from(
              new Set([
                ...(data.referencedEntityIds?.habits ?? []),
                ...execution.createdRefs.habits,
              ]),
            ),
            events: Array.from(
              new Set([
                ...(data.referencedEntityIds?.events ?? []),
                ...execution.createdRefs.events,
              ]),
            ),
          };

          setTurns((prev) => [
            {
              id,
              prompt,
              createdAtIso,
              status: "action_ready",
              intent: data.intent,
              generatedWithAi: Boolean(feedback?.generatedWithAi),
              model: feedback?.model ?? data.model,
              unavailableReason: null,
              observed: data.observed,
              aiGuidance: finalGuidance,
              suggestedPriorities: [],
              executedActions: execution.results,
              referencedEntityIds: mergedRefs,
              showObservedSnapshot: false,
            },
            ...prev,
          ]);
          return;
        }

        setTurns((prev) => [
          {
            id,
            prompt,
            createdAtIso,
            status: data.status,
            intent: data.intent,
            generatedWithAi: data.generatedWithAi,
            model: data.model,
            unavailableReason: data.unavailableReason,
            observed: data.observed,
            aiGuidance: data.aiGuidance,
            suggestedPriorities: data.suggestedPriorities,
            clarificationQuestion: data.clarificationQuestion,
            referencedEntityIds: data.referencedEntityIds,
            showObservedSnapshot: data.showObservedSnapshot,
          },
          ...prev,
        ]);
      } finally {
        setSubmitting(false);
      }
    },
    [
      submitting,
      uid,
      userProfile,
      workspaceId,
      conversationId,
      turns,
      tasks,
      goals,
      habits,
      metricsByHabit,
      focusSessions,
      calendarEvents,
      todayIso,
      observed,
      modelStatus,
      actionExecutors,
    ],
  );

  return {
    backendReachable,
    modelStatus,
    statusError,
    checkingStatus,
    observed,
    turns,
    submitting,
    refreshStatus,
    askCoach,
    clearConversation,
  };
}
