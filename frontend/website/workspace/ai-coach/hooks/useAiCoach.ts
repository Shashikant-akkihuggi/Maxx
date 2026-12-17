import { useCallback, useEffect, useMemo, useState } from "react";

import {
  buildCoachSnapshot,
  computeClientObservedSummary,
  getCurrentUserIdToken,
  probeAiCoachStatus,
  reportAiActionExecution,
  requestAiCoachGuidance,
  resolveAuthenticatedUserProfileContext,
  streamVoiceChat,
} from "@/workspace/ai-coach/services/ai-coach.service";
import {
  executeCoachPlannedActions,
  type CoachActionExecutors,
} from "@/workspace/ai-coach/services/coach-actions.service";
import { resolveNavigationCommand } from "@/workspace/ai-coach/utils/navigation-intent";
import type {
  AiCoachHistoryMessage,
  AiCoachInteractionMode,
  AiCoachModelStatus,
  AiCoachObservedSummary,
  AiCoachOrchestrationResponse,
  AiCoachTurn,
  AiCoachUserProfileContext,
  AiCoachWorkspaceContext,
  VoiceInputLanguage,
  VoiceLanguageCode,
  VoiceResponseLanguage,
  VoiceSpeechSpeed,
} from "@/workspace/ai-coach/types/ai-coach.types";
import type { CalendarEvent } from "@/workspace/calendar/types/calendar.types";
import type { FocusSession } from "@/workspace/focus/types/focus.types";
import type { Goal } from "@/workspace/goals/types/goal.types";
import type { Habit, HabitMetrics } from "@/workspace/habits/types/habit.types";
import type { Task } from "@/workspace/tasks/types/task.types";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

export interface AskCoachOptions {
  inputLanguage?: VoiceInputLanguage;
  responseLanguage?: VoiceResponseLanguage;
  speechUncertain?: boolean;
  interactionMode?: AiCoachInteractionMode;
}

export interface AskCoachStreamOptions extends AskCoachOptions {
  voice?: string;
  speed?: VoiceSpeechSpeed;
  autoSpeak?: boolean;
  signal?: AbortSignal;
  onAudioChunk?: (chunk: {
    turnId: string;
    index: number;
    text: string;
    language: VoiceLanguageCode;
    wavBase64: string;
  }) => void;
}

export interface AiCoachTurnOutcome {
  turnId: string;
  replyText: string;
  responseLanguage: VoiceLanguageCode;
  isError: boolean;
  streamAudioDelivered?: boolean;
}

export interface UseAiCoachResult {
  uid: string | null;
  workspaceId: string;
  workspaceContext?: AiCoachWorkspaceContext | null;
  backendReachable: boolean;
  modelStatus: AiCoachModelStatus | null;
  statusError: string | null;
  checkingStatus: boolean;
  observed: AiCoachObservedSummary;
  turns: AiCoachTurn[];
  submitting: boolean;
  refreshStatus: () => Promise<void>;
  askCoach: (prompt: string, options?: AskCoachOptions) => Promise<AiCoachTurnOutcome | null>;
  askCoachStream: (
    prompt: string,
    options?: AskCoachStreamOptions,
  ) => Promise<AiCoachTurnOutcome | null>;
  clearConversation: () => void;
}

function makeConversationId(uid: string | null): string {
  return `conv_${uid ?? "anon"}_${Date.now()}`;
}

function fallbackOutcomeLang(options?: AskCoachOptions): VoiceLanguageCode {
  if (options?.responseLanguage && options.responseLanguage !== "same") {
    return options.responseLanguage;
  }
  if (options?.inputLanguage && options.inputLanguage !== "auto") {
    return options.inputLanguage;
  }
  return "en";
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
  workspaceContext?: AiCoachWorkspaceContext | null;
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
    workspaceContext = null,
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
  const [turnsByScope, setTurnsByScope] = useState<Record<string, AiCoachTurn[]>>({});
  const [conversationIdByScope, setConversationIdByScope] = useState<Record<string, string>>({});

  const scopeKey = `${uid ?? "anon"}::${workspaceId}`;
  const turns = useMemo(() => turnsByScope[scopeKey] ?? [], [turnsByScope, scopeKey]);
  const conversationId = conversationIdByScope[scopeKey] ?? makeConversationId(uid);

  const setTurns = useCallback(
    (updater: AiCoachTurn[] | ((prev: AiCoachTurn[]) => AiCoachTurn[])) => {
      setTurnsByScope((prevMap) => {
        const current = prevMap[scopeKey] ?? [];
        const next = typeof updater === "function" ? updater(current) : updater;
        return { ...prevMap, [scopeKey]: next };
      });
    },
    [scopeKey],
  );

  // Isolate conversations strictly per signed-in user across sign-out / account switches.
  useEffect(() => {
    setTurnsByScope({});
    setConversationIdByScope({});
  }, [uid]);

  useEffect(() => {
    setConversationIdByScope((prev) =>
      prev[scopeKey] ? prev : { ...prev, [scopeKey]: makeConversationId(uid) },
    );
  }, [scopeKey, uid]);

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
    setConversationIdByScope((prev) => ({
      ...prev,
      [scopeKey]: makeConversationId(uid),
    }));
  }, [scopeKey, setTurns, uid]);

  const askCoach = useCallback(
    async (rawPrompt: string, options?: AskCoachOptions): Promise<AiCoachTurnOutcome | null> => {
      const prompt = rawPrompt.trim();
      if (!prompt || submitting) return null;

      setSubmitting(true);
      const createdAtIso = new Date().toISOString();
      const id = `turn_${Date.now()}`;
      const defaultLang = fallbackOutcomeLang(options);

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
              responseLanguage: defaultLang,
            },
            ...prev,
          ]);
          return {
            turnId: id,
            replyText: nav.question,
            responseLanguage: defaultLang,
            isError: false,
          };
        }

        if (nav.kind === "navigate") {
          if (!actionExecutors?.navigateToModule) {
            const msg = "Workspace navigation is currently unavailable.";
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
                aiGuidance: msg,
                suggestedPriorities: [],
                showObservedSnapshot: false,
                responseLanguage: defaultLang,
              },
              ...prev,
            ]);
            return {
              turnId: id,
              replyText: msg,
              responseLanguage: defaultLang,
              isError: true,
            };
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
              responseLanguage: defaultLang,
            },
            ...prev,
          ]);
          return {
            turnId: id,
            replyText: nav.confirmation,
            responseLanguage: defaultLang,
            isError: false,
          };
        }

        const idToken = uid ? await getCurrentUserIdToken() : null;
        if (!uid || !idToken) {
          const authErr = "Sign in to request AI coaching.";
          setTurns((prev) => [
            {
              id,
              prompt,
              createdAtIso,
              status: "backend_unreachable",
              generatedWithAi: false,
              model: modelStatus?.configuredModel ?? "qwen2.5:1.5b",
              unavailableReason: authErr,
              observed,
              aiGuidance: "",
              suggestedPriorities: [],
              responseLanguage: defaultLang,
            },
            ...prev,
          ]);
          return {
            turnId: id,
            replyText: authErr,
            responseLanguage: defaultLang,
            isError: true,
          };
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
            workspaceContext: workspaceContext ?? undefined,
            conversationId,
            prompt,
            todayIso,
            inputLanguage: options?.inputLanguage,
            responseLanguage: options?.responseLanguage,
            speechUncertain: options?.speechUncertain,
            interactionMode: options?.interactionMode ?? "text",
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
              responseLanguage: defaultLang,
            },
            ...prev,
          ]);
          return {
            turnId: id,
            replyText: result.error,
            responseLanguage: defaultLang,
            isError: true,
          };
        }

        const data = result.data;
        const resolvedLang = data.responseLanguage ?? defaultLang;
        setBackendReachable(true);

        if (data.status === "action_ready" && (data.plannedActions?.length ?? 0) > 0) {
          if (!actionExecutors) {
            const msg = "Workspace action services are not connected here.";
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
                aiGuidance: msg,
                suggestedPriorities: [],
                referencedEntityIds: data.referencedEntityIds,
                showObservedSnapshot: false,
                responseLanguage: resolvedLang,
              },
              ...prev,
            ]);
            return {
              turnId: id,
              replyText: msg,
              responseLanguage: resolvedLang,
              isError: true,
            };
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
              inputLanguage: options?.inputLanguage,
              responseLanguage: options?.responseLanguage,
              executedActions: execution.results,
            },
          });

          const finalGuidance = feedback?.aiGuidance?.trim()
            ? feedback.aiGuidance.trim()
            : execution.messageMarkdown;
          const actionLang = feedback?.responseLanguage ?? resolvedLang;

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
              responseLanguage: actionLang,
            },
            ...prev,
          ]);
          return {
            turnId: id,
            replyText: finalGuidance,
            responseLanguage: actionLang,
            isError: false,
          };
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
            responseLanguage: resolvedLang,
          },
          ...prev,
        ]);
        const spokenReply =
          data.aiGuidance?.trim() ||
          data.clarificationQuestion?.trim() ||
          data.unavailableReason?.trim() ||
          "";
        return {
          turnId: id,
          replyText: spokenReply,
          responseLanguage: resolvedLang,
          isError: data.status === "model_unavailable",
        };
      } finally {
        setSubmitting(false);
      }
    },
    [
      submitting,
      uid,
      userProfile,
      workspaceId,
      workspaceContext,
      conversationId,
      turns,
      setTurns,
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

  const askCoachStream = useCallback(
    async (
      rawPrompt: string,
      options?: AskCoachStreamOptions,
    ): Promise<AiCoachTurnOutcome | null> => {
      const prompt = rawPrompt.trim();
      if (!prompt || submitting) return null;

      setSubmitting(true);
      const createdAtIso = new Date().toISOString();
      const id = `turn_${Date.now()}`;
      const defaultLang = fallbackOutcomeLang(options);

      try {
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
              responseLanguage: defaultLang,
            },
            ...prev,
          ]);
          return {
            turnId: id,
            replyText: nav.question,
            responseLanguage: defaultLang,
            isError: false,
            streamAudioDelivered: false,
          };
        }

        if (nav.kind === "navigate") {
          if (!actionExecutors?.navigateToModule) {
            const msg = "Workspace navigation is currently unavailable.";
            return {
              turnId: id,
              replyText: msg,
              responseLanguage: defaultLang,
              isError: true,
              streamAudioDelivered: false,
            };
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
              responseLanguage: defaultLang,
            },
            ...prev,
          ]);
          return {
            turnId: id,
            replyText: nav.confirmation,
            responseLanguage: defaultLang,
            isError: false,
            streamAudioDelivered: false,
          };
        }

        const idToken = uid ? await getCurrentUserIdToken() : null;
        if (!uid || !idToken) {
          return {
            turnId: id,
            replyText: "Sign in to request AI coaching.",
            responseLanguage: defaultLang,
            isError: true,
            streamAudioDelivered: false,
          };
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

        let turnInserted = false;
        let streamedGuidance = "";
        const payloadHolder: { current: AiCoachOrchestrationResponse | null } = { current: null };
        let audioDeliveredCount = 0;

        const upsertStreamingTurn = (patch: Partial<AiCoachTurn>) => {
          setTurns((prev) => {
            if (!turnInserted) {
              turnInserted = true;
              const initialTurn: AiCoachTurn = {
                id,
                prompt,
                createdAtIso,
                status: "ok",
                generatedWithAi: true,
                model: modelStatus?.configuredModel ?? "qwen2.5:1.5b",
                unavailableReason: null,
                observed,
                aiGuidance: "",
                suggestedPriorities: [],
                responseLanguage: defaultLang,
                ...patch,
              };
              return [initialTurn, ...prev];
            }
            return prev.map((t) => (t.id === id ? { ...t, ...patch } : t));
          });
        };

        const streamResult = await streamVoiceChat({
          idToken,
          signal: options?.signal,
          request: {
            workspaceId,
            workspaceContext: workspaceContext ?? undefined,
            conversationId,
            prompt,
            todayIso,
            inputLanguage: options?.inputLanguage,
            responseLanguage: options?.responseLanguage,
            speechUncertain: options?.speechUncertain,
            interactionMode: "voice",
            userProfile: resolvedUserProfile ?? undefined,
            history,
            snapshot,
            voice: options?.voice ?? "auto",
            speed: options?.speed ?? "normal",
            autoSpeak: options?.autoSpeak ?? true,
          },
          onEvent: (ev) => {
            if (ev.type === "meta") {
              setBackendReachable(true);
              upsertStreamingTurn({
                status: ev.payload.status,
                intent: ev.payload.intent,
                generatedWithAi: ev.payload.generatedWithAi,
                model: ev.payload.model,
                observed: ev.payload.observed,
                referencedEntityIds: ev.payload.referencedEntityIds,
                showObservedSnapshot: ev.payload.showObservedSnapshot,
                responseLanguage: ev.payload.responseLanguage ?? defaultLang,
              });
            } else if (ev.type === "text_delta") {
              streamedGuidance += ev.delta;
              upsertStreamingTurn({ aiGuidance: streamedGuidance });
            } else if (ev.type === "immediate") {
              setBackendReachable(true);
              payloadHolder.current = ev.payload;
              if (ev.payload.status !== "action_ready") {
                upsertStreamingTurn({
                  status: ev.payload.status,
                  intent: ev.payload.intent,
                  generatedWithAi: ev.payload.generatedWithAi,
                  model: ev.payload.model,
                  unavailableReason: ev.payload.unavailableReason,
                  observed: ev.payload.observed,
                  aiGuidance: ev.payload.aiGuidance,
                  suggestedPriorities: ev.payload.suggestedPriorities,
                  clarificationQuestion: ev.payload.clarificationQuestion,
                  referencedEntityIds: ev.payload.referencedEntityIds,
                  showObservedSnapshot: ev.payload.showObservedSnapshot,
                  responseLanguage: ev.payload.responseLanguage ?? defaultLang,
                });
              }
            } else if (ev.type === "audio_chunk") {
              audioDeliveredCount += 1;
              options?.onAudioChunk?.({
                turnId: id,
                index: ev.index,
                text: ev.text,
                language: ev.language,
                wavBase64: ev.wavBase64,
              });
            } else if (ev.type === "done") {
              payloadHolder.current = ev.payload;
              if (ev.payload.status !== "action_ready") {
                upsertStreamingTurn({
                  status: ev.payload.status,
                  intent: ev.payload.intent,
                  generatedWithAi: ev.payload.generatedWithAi,
                  model: ev.payload.model,
                  unavailableReason: ev.payload.unavailableReason,
                  observed: ev.payload.observed,
                  aiGuidance: ev.payload.aiGuidance || streamedGuidance,
                  suggestedPriorities: ev.payload.suggestedPriorities,
                  clarificationQuestion: ev.payload.clarificationQuestion,
                  referencedEntityIds: ev.payload.referencedEntityIds,
                  showObservedSnapshot: ev.payload.showObservedSnapshot,
                  responseLanguage: ev.payload.responseLanguage ?? defaultLang,
                });
              }
            }
          },
        });

        if (!streamResult.ok) {
          if (streamResult.aborted) {
            return {
              turnId: id,
              replyText: streamedGuidance.trim(),
              responseLanguage: defaultLang,
              isError: false,
              streamAudioDelivered: audioDeliveredCount > 0,
            };
          }
          upsertStreamingTurn({
            status: "backend_unreachable",
            generatedWithAi: false,
            unavailableReason: streamResult.error,
            aiGuidance: "",
          });
          return {
            turnId: id,
            replyText: streamResult.error,
            responseLanguage: defaultLang,
            isError: true,
            streamAudioDelivered: false,
          };
        }

        const data = payloadHolder.current;
        if (!data) {
          return {
            turnId: id,
            replyText: streamedGuidance.trim(),
            responseLanguage: defaultLang,
            isError: false,
            streamAudioDelivered: audioDeliveredCount > 0,
          };
        }

        const resolvedLang = data.responseLanguage ?? defaultLang;
        if (data.status === "action_ready" && (data.plannedActions?.length ?? 0) > 0) {
          if (!actionExecutors) {
            const msg = "Workspace action services are not connected here.";
            upsertStreamingTurn({
              status: "needs_clarification",
              intent: data.intent,
              generatedWithAi: false,
              model: data.model,
              observed: data.observed,
              aiGuidance: msg,
              responseLanguage: resolvedLang,
            });
            return {
              turnId: id,
              replyText: msg,
              responseLanguage: resolvedLang,
              isError: true,
              streamAudioDelivered: false,
            };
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
              inputLanguage: options?.inputLanguage,
              responseLanguage: options?.responseLanguage,
              interactionMode: "voice",
              executedActions: execution.results,
            },
          });
          const finalGuidance = feedback?.aiGuidance?.trim()
            ? feedback.aiGuidance.trim()
            : execution.messageMarkdown;
          const actionLang = feedback?.responseLanguage ?? resolvedLang;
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
          upsertStreamingTurn({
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
            responseLanguage: actionLang,
          });
          return {
            turnId: id,
            replyText: finalGuidance,
            responseLanguage: actionLang,
            isError: false,
            streamAudioDelivered: false,
          };
        }

        const spokenReply =
          data.aiGuidance?.trim() ||
          data.clarificationQuestion?.trim() ||
          data.unavailableReason?.trim() ||
          streamedGuidance.trim();
        return {
          turnId: id,
          replyText: spokenReply,
          responseLanguage: resolvedLang,
          isError: data.status === "model_unavailable",
          streamAudioDelivered: audioDeliveredCount > 0,
        };
      } finally {
        setSubmitting(false);
      }
    },
    [
      submitting,
      uid,
      userProfile,
      workspaceId,
      workspaceContext,
      conversationId,
      turns,
      setTurns,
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
  };
}
