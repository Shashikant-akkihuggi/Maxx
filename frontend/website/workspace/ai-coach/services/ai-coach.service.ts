import type {
  AiCoachExecutionFeedbackRequest,
  AiCoachExecutionFeedbackResponse,
  AiCoachModelStatus,
  AiCoachObservedSummary,
  AiCoachOrchestrationRequest,
  AiCoachOrchestrationResponse,
  AiCoachUserProfileContext,
  VoiceChatStreamRequest,
  VoiceInputLanguage,
  VoiceLanguageCode,
  VoiceStatusResponse,
  VoiceStreamEvent,
  VoiceSynthesizeRequest,
  VoiceTranscribeResponse,
} from "@max/contracts";

import { getUserProfile } from "@/authentication/services/profile.service";
import type { CalendarEvent } from "@/workspace/calendar/types/calendar.types";
import { getFirebaseAuth } from "@/lib/firebase";
import type { FocusSession } from "@/workspace/focus/types/focus.types";
import { computeFocusStats } from "@/workspace/focus/utils/focus-timer";
import type { Goal } from "@/workspace/goals/types/goal.types";
import { computeGoalProgress } from "@/workspace/goals/utils/goal-progress";
import type { Habit, HabitMetrics } from "@/workspace/habits/types/habit.types";
import type { Task } from "@/workspace/tasks/types/task.types";
import { isTaskDueToday, isTaskOverdue } from "@/workspace/tasks/utils/task-filters";

export function getBackendBaseUrl(): string {
  const raw = import.meta.env.VITE_API_BASE_URL;
  return typeof raw === "string" && raw.trim().length > 0
    ? raw.trim().replace(/\/+$/, "")
    : "http://localhost:8000";
}

export function buildCoachSnapshot(params: {
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  metricsByHabit: Map<string, HabitMetrics>;
  focusSessions: readonly FocusSession[];
  calendarEvents?: readonly CalendarEvent[];
  todayIso: string;
}): AiCoachOrchestrationRequest["snapshot"] {
  const {
    tasks,
    goals,
    habits,
    metricsByHabit,
    focusSessions,
    calendarEvents = [],
    todayIso,
  } = params;

  return {
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      category: t.category,
      tags: t.tags,
      dueDate: t.dueDate,
      dueTime: t.dueTime,
      goalId: t.goalId,
    })),
    goals: goals.map((g) => {
      const linked = tasks.filter((t) => t.goalId === g.id);
      const breakdown = computeGoalProgress(g, linked, todayIso);
      return {
        id: g.id,
        title: g.title,
        description: g.description,
        status: g.status,
        priority: g.priority,
        category: g.category,
        progressPercent: breakdown.overallPercent,
        targetDate: g.targetDate,
        milestoneCount: breakdown.milestoneCount,
        completedMilestoneCount: breakdown.completedMilestoneCount,
      };
    }),
    habits: habits.map((h) => {
      const m = metricsByHabit.get(h.id);
      return {
        id: h.id,
        title: h.title,
        category: h.category,
        frequency: h.frequency,
        status: h.status,
        dailyTarget: h.dailyTarget,
        todayCount: m?.todayCount ?? 0,
        completedToday: m?.completedToday ?? false,
        currentStreak: m?.currentStreak ?? 0,
        bestStreak: m?.bestStreak ?? 0,
        weeklyRate: m?.weeklyRatePercent ?? 0,
      };
    }),
    focusSessions: focusSessions.map((s) => ({
      id: s.id,
      mode: s.mode,
      status: s.status,
      durationMinutes: Math.round(s.completedDurationSeconds / 60),
      date: s.date,
      taskId: s.taskId,
      taskTitle: s.taskTitle,
      notes: s.notes,
    })),
    calendarEvents: calendarEvents.map((e) => ({
      id: e.id,
      title: e.title,
      description: e.description,
      date: e.date,
      endDate: e.endDate,
      allDay: e.allDay,
      startTime: e.startTime,
      endTime: e.endTime,
      linkedTaskId: e.linkedTaskId,
      linkedGoalId: e.linkedGoalId,
    })),
  };
}

/**
 * Deterministic client-side observed summary matching `ai-engine` logic,
 * strictly grounded in real Firestore records (never invents AI text).
 */
export function computeClientObservedSummary(params: {
  tasks: readonly Task[];
  goals: readonly Goal[];
  habits: readonly Habit[];
  metricsByHabit: Map<string, HabitMetrics>;
  focusSessions: readonly FocusSession[];
  todayIso: string;
}): AiCoachObservedSummary {
  const { tasks, goals, habits, metricsByHabit, focusSessions, todayIso } = params;

  const pendingTasks = tasks.filter((t) => t.status !== "completed");
  const overdue = pendingTasks.filter((t) => isTaskOverdue(t, todayIso));
  const dueToday = pendingTasks.filter((t) => isTaskDueToday(t, todayIso));

  const activeGoals = goals.filter((g) => g.status === "in_progress" || g.status === "not_started");
  const completedGoals = goals.filter((g) => g.status === "completed");
  const goalSummaries = goals.slice(0, 8).map((g) => {
    const linked = tasks.filter((t) => t.goalId === g.id);
    return {
      title: g.title,
      status: g.status,
      progressPercent: computeGoalProgress(g, linked, todayIso).overallPercent,
      targetDate: g.targetDate,
    };
  });

  const activeHabits = habits.filter((h) => h.status === "active");
  const habitConsistencyPercent =
    activeHabits.length > 0
      ? Math.round(
          activeHabits.reduce(
            (sum, h) => sum + (metricsByHabit.get(h.id)?.weeklyRatePercent ?? 0),
            0,
          ) / activeHabits.length,
        )
      : 0;
  const topHabitStreak = activeHabits.reduce(
    (max, h) => Math.max(max, metricsByHabit.get(h.id)?.currentStreak ?? 0),
    0,
  );

  const focusStats = computeFocusStats(focusSessions, todayIso);

  const observedPatterns: string[] = [];
  if (overdue.length > 0) {
    observedPatterns.push(`${overdue.length} pending task(s) are past their due date.`);
  }
  if (dueToday.length > 0) {
    observedPatterns.push(`${dueToday.length} pending task(s) are due today (${todayIso}).`);
  }
  if (activeHabits.length > 0) {
    observedPatterns.push(
      `Weekly habit consistency is ${habitConsistencyPercent}% across ${activeHabits.length} active habit(s).`,
    );
  }
  if (focusStats.totalCompletedSessions > 0) {
    observedPatterns.push(
      `${focusStats.totalCompletedSessions} completed focus session(s) totaling ${focusStats.totalFocusMinutes} min.`,
    );
  }
  if (
    tasks.length === 0 &&
    goals.length === 0 &&
    habits.length === 0 &&
    focusSessions.length === 0
  ) {
    observedPatterns.push("No tasks, goals, habits, or focus sessions are recorded yet.");
  }

  return {
    todayIso,
    totalTasks: tasks.length,
    completedTasks: tasks.length - pendingTasks.length,
    pendingTasks: pendingTasks.length,
    dueTodayTasks: dueToday.length,
    overdueTasks: overdue.length,
    overdueTaskTitles: overdue.slice(0, 6).map((t) => t.title),
    dueTodayTaskTitles: dueToday.slice(0, 6).map((t) => t.title),
    activeGoals: activeGoals.length,
    completedGoals: completedGoals.length,
    goalSummaries,
    activeHabits: activeHabits.length,
    habitConsistencyPercent,
    topHabitStreak,
    completedFocusSessions: focusStats.totalCompletedSessions,
    totalFocusMinutes: focusStats.totalFocusMinutes,
    dailyFocusMinutes: focusStats.dailyFocusMinutes,
    weeklyFocusMinutes: focusStats.weeklyFocusMinutes,
    observedPatterns,
  };
}

export interface ProbeStatusResult {
  backendReachable: boolean;
  modelStatus: AiCoachModelStatus | null;
  error: string | null;
}

export async function probeAiCoachStatus(): Promise<ProbeStatusResult> {
  const baseUrl = getBackendBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/ai-coach/status`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return {
        backendReachable: true,
        modelStatus: null,
        error: `Backend API responded with status ${res.status}.`,
      };
    }
    const modelStatus = (await res.json()) as AiCoachModelStatus;
    return {
      backendReachable: true,
      modelStatus,
      error: null,
    };
  } catch {
    return {
      backendReachable: false,
      modelStatus: null,
      error: `MAX Backend API (${baseUrl}) is unreachable. Start FastAPI backend + Ollama to run AI inference.`,
    };
  }
}

export async function getCurrentUserIdToken(): Promise<string | null> {
  const currentUser = getFirebaseAuth().currentUser;
  if (!currentUser) return null;
  return currentUser.getIdToken();
}

function cleanOptionalText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Retrieves the currently authenticated user's profile strictly for `uid` from
 * Firestore (`users/{uid}` via `profile.service.ts`) and Firebase Authentication.
 * Never returns another user's profile or invents a fallback display name.
 */
export async function resolveAuthenticatedUserProfileContext(
  uid: string,
  cachedProfile?: AiCoachUserProfileContext | null,
): Promise<AiCoachUserProfileContext | null> {
  const currentUser = getFirebaseAuth().currentUser;
  if (!currentUser || currentUser.uid !== uid) {
    return null;
  }

  let firestoreProfile = null;
  let firestoreLoaded = false;
  try {
    firestoreProfile = await getUserProfile(uid);
    firestoreLoaded = true;
  } catch {
    firestoreProfile = null;
  }

  const safeCached = cachedProfile && cachedProfile.uid === uid ? cachedProfile : null;
  const displayName = firestoreLoaded
    ? cleanOptionalText(firestoreProfile?.displayName) ?? cleanOptionalText(currentUser.displayName)
    : cleanOptionalText(safeCached?.displayName) ?? cleanOptionalText(currentUser.displayName);
  const email = firestoreLoaded
    ? cleanOptionalText(firestoreProfile?.email) ?? cleanOptionalText(currentUser.email)
    : cleanOptionalText(currentUser.email) ?? cleanOptionalText(safeCached?.email);

  return {
    uid,
    displayName,
    email,
  };
}

export async function requestAiCoachGuidance(params: {
  idToken: string;
  request: AiCoachOrchestrationRequest;
}): Promise<
  | { reachable: true; data: AiCoachOrchestrationResponse }
  | { reachable: false; error: string }
> {
  const baseUrl = getBackendBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/ai-coach/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify(params.request),
    });

    if (!res.ok) {
      let msg = `Backend returned HTTP ${res.status}.`;
      try {
        const body = (await res.json()) as { detail?: { message?: string }; message?: string };
        msg = body.detail?.message ?? body.message ?? msg;
      } catch {
        // ignore JSON parse failure
      }
      return { reachable: false, error: msg };
    }

    const data = (await res.json()) as AiCoachOrchestrationResponse;
    return { reachable: true, data };
  } catch {
    return {
      reachable: false,
      error: `Unable to reach MAX Backend API at ${baseUrl}. AI coaching was not generated.`,
    };
  }
}

export async function reportAiActionExecution(params: {
  idToken: string;
  request: AiCoachExecutionFeedbackRequest;
}): Promise<AiCoachExecutionFeedbackResponse | null> {
  const baseUrl = getBackendBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/ai-coach/confirm`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify(params.request),
    });
    if (!res.ok) return null;
    return (await res.json()) as AiCoachExecutionFeedbackResponse;
  } catch {
    return null;
  }
}

export async function probeVoiceStatus(): Promise<VoiceStatusResponse | null> {
  const baseUrl = getBackendBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/ai-coach/voice/status`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as VoiceStatusResponse;
  } catch {
    return null;
  }
}

export async function transcribeVoiceAudio(params: {
  idToken: string;
  workspaceId: string;
  language: VoiceInputLanguage;
  audioBlob: Blob;
  filename?: string;
}): Promise<
  | { ok: true; data: VoiceTranscribeResponse }
  | { ok: false; error: string }
> {
  const baseUrl = getBackendBaseUrl();
  const formData = new FormData();
  formData.append("workspaceId", params.workspaceId);
  formData.append("language", params.language);
  formData.append("audio", params.audioBlob, params.filename ?? "recording.wav");

  try {
    const res = await fetch(`${baseUrl}/ai-coach/voice/transcribe`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.idToken}`,
      },
      body: formData,
    });
    if (!res.ok) {
      let msg = `Voice transcription failed (HTTP ${res.status}).`;
      try {
        const body = (await res.json()) as { detail?: { message?: string }; message?: string };
        msg = body.detail?.message ?? body.message ?? msg;
      } catch {
        // ignore JSON parse failure
      }
      return { ok: false, error: msg };
    }
    const data = (await res.json()) as VoiceTranscribeResponse;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error: `Unable to reach MAX Backend API at ${baseUrl} for local speech recognition.`,
    };
  }
}

export async function synthesizeVoiceSpeech(params: {
  idToken: string;
  request: VoiceSynthesizeRequest;
  signal?: AbortSignal;
}): Promise<
  | { ok: true; audioBlob: Blob; responseLanguage?: VoiceLanguageCode }
  | { ok: false; error: string; aborted?: boolean }
> {
  const baseUrl = getBackendBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/ai-coach/voice/synthesize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify(params.request),
      signal: params.signal,
    });
    if (!res.ok) {
      let msg = `Local speech synthesis failed (HTTP ${res.status}).`;
      try {
        const body = (await res.json()) as { detail?: { message?: string }; message?: string };
        msg = body.detail?.message ?? body.message ?? msg;
      } catch {
        // ignore parse failure
      }
      return { ok: false, error: msg };
    }
    const audioBlob = await res.blob();
    const headerLang = res.headers.get("X-Voice-Language") as VoiceLanguageCode | null;
    return {
      ok: true,
      audioBlob,
      responseLanguage: headerLang ?? params.request.language,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, error: "Speech synthesis cancelled.", aborted: true };
    }
    return {
      ok: false,
      error: `Unable to reach MAX Backend API at ${baseUrl} for local speech synthesis.`,
    };
  }
}

export async function streamVoiceChat(params: {
  idToken: string;
  request: VoiceChatStreamRequest;
  onEvent: (event: VoiceStreamEvent) => void;
  signal?: AbortSignal;
}): Promise<{ ok: true } | { ok: false; error: string; aborted?: boolean }> {
  const baseUrl = getBackendBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/ai-coach/voice/chat-stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify(params.request),
      signal: params.signal,
    });

    if (!res.ok) {
      let msg = `Backend streaming failed (HTTP ${res.status}).`;
      try {
        const body = (await res.json()) as { detail?: { message?: string }; message?: string };
        msg = body.detail?.message ?? body.message ?? msg;
      } catch {
        // ignore JSON parse failure
      }
      return { ok: false, error: msg };
    }

    if (!res.body) {
      return { ok: false, error: "Streaming response body was unavailable." };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nlIdx = buffer.indexOf("\n");
      while (nlIdx !== -1) {
        const line = buffer.slice(0, nlIdx).trim();
        buffer = buffer.slice(nlIdx + 1);
        if (line) {
          try {
            params.onEvent(JSON.parse(line) as VoiceStreamEvent);
          } catch {
            // ignore malformed frame
          }
        }
        nlIdx = buffer.indexOf("\n");
      }
    }

    const tail = buffer.trim();
    if (tail) {
      try {
        params.onEvent(JSON.parse(tail) as VoiceStreamEvent);
      } catch {
        // ignore
      }
    }

    return { ok: true };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, error: "Voice stream cancelled.", aborted: true };
    }
    return {
      ok: false,
      error: `Unable to reach MAX Backend API at ${baseUrl}.`,
    };
  }
}
