import { FirebaseError } from "firebase/app";
import {
  Timestamp,
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import type { DocumentData, QueryDocumentSnapshot, Unsubscribe } from "firebase/firestore";

import { getFirebaseDb } from "@/lib/firebase";
import type {
  FocusMode,
  FocusSession,
  FocusSessionStatus,
  FocusTimerConfig,
  StartFocusSessionInput,
} from "@/workspace/focus/types/focus.types";
import {
  DEFAULT_FOCUS_CONFIG,
  computeFocusElapsedSeconds,
} from "@/workspace/focus/utils/focus-timer";
import { getLocalTodayIso } from "@/workspace/tasks/utils/task-filters";

const USERS_COLLECTION = "users";
const FOCUS_SUBCOLLECTION = "focus-sessions";
const VALID_MODES: readonly FocusMode[] = ["focus", "short_break", "long_break"];
const VALID_STATUSES: readonly FocusSessionStatus[] = [
  "running",
  "paused",
  "completed",
  "cancelled",
];

export class FocusValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FocusValidationError";
  }
}

function userFocusCollection(uid: string) {
  return collection(getFirebaseDb(), USERS_COLLECTION, uid, FOCUS_SUBCOLLECTION);
}

function userFocusDoc(uid: string, sessionId: string) {
  return doc(getFirebaseDb(), USERS_COLLECTION, uid, FOCUS_SUBCOLLECTION, sessionId);
}

function toDateOrNull(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

function mapFocusSnapshot(snapshot: QueryDocumentSnapshot<DocumentData>): FocusSession {
  const data = snapshot.data();
  const mode = VALID_MODES.includes(data.mode as FocusMode) ? (data.mode as FocusMode) : "focus";
  const status = VALID_STATUSES.includes(data.status as FocusSessionStatus)
    ? (data.status as FocusSessionStatus)
    : "completed";

  return {
    id: snapshot.id,
    ownerId: typeof data.ownerId === "string" ? data.ownerId : "",
    mode,
    status,
    plannedDurationSeconds:
      typeof data.plannedDurationSeconds === "number" ? data.plannedDurationSeconds : 1500,
    completedDurationSeconds:
      typeof data.completedDurationSeconds === "number" ? data.completedDurationSeconds : 0,
    startedAtMs: typeof data.startedAtMs === "number" ? data.startedAtMs : Date.now(),
    pausedAtMs: typeof data.pausedAtMs === "number" ? data.pausedAtMs : null,
    accumulatedPausedMs:
      typeof data.accumulatedPausedMs === "number" ? data.accumulatedPausedMs : 0,
    date: typeof data.date === "string" ? data.date : getLocalTodayIso(),
    taskId: typeof data.taskId === "string" && data.taskId.trim() ? data.taskId : null,
    taskTitle: typeof data.taskTitle === "string" ? data.taskTitle : "",
    notes: typeof data.notes === "string" ? data.notes : "",
    createdAt: toDateOrNull(data.createdAt),
    updatedAt: toDateOrNull(data.updatedAt),
    endedAt: toDateOrNull(data.endedAt),
  };
}

export function loadFocusConfig(uid: string | null): FocusTimerConfig {
  if (typeof window === "undefined") return DEFAULT_FOCUS_CONFIG;
  try {
    const raw = window.localStorage.getItem(`max:focus-config:${uid ?? "anon"}`);
    if (!raw) return DEFAULT_FOCUS_CONFIG;
    const parsed = JSON.parse(raw) as Partial<FocusTimerConfig>;
    return {
      focusMinutes: clampInt(parsed.focusMinutes, 1, 180, DEFAULT_FOCUS_CONFIG.focusMinutes),
      shortBreakMinutes: clampInt(
        parsed.shortBreakMinutes,
        1,
        60,
        DEFAULT_FOCUS_CONFIG.shortBreakMinutes,
      ),
      longBreakMinutes: clampInt(
        parsed.longBreakMinutes,
        1,
        90,
        DEFAULT_FOCUS_CONFIG.longBreakMinutes,
      ),
    };
  } catch {
    return DEFAULT_FOCUS_CONFIG;
  }
}

export function saveFocusConfig(uid: string | null, config: FocusTimerConfig): FocusTimerConfig {
  const clean: FocusTimerConfig = {
    focusMinutes: clampInt(config.focusMinutes, 1, 180, DEFAULT_FOCUS_CONFIG.focusMinutes),
    shortBreakMinutes: clampInt(
      config.shortBreakMinutes,
      1,
      60,
      DEFAULT_FOCUS_CONFIG.shortBreakMinutes,
    ),
    longBreakMinutes: clampInt(config.longBreakMinutes, 1, 90, DEFAULT_FOCUS_CONFIG.longBreakMinutes),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(`max:focus-config:${uid ?? "anon"}`, JSON.stringify(clean));
    } catch {
      // ignore storage quota
    }
  }
  return clean;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function mapFocusError(error: unknown): string {
  if (error instanceof FocusValidationError) return error.message;
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "permission-denied":
        return "You do not have permission to access focus sessions. Ensure updated Firestore rules are deployed.";
      case "unauthenticated":
        return "Your session has expired. Sign in again to track focus sessions.";
      case "unavailable":
      case "deadline-exceeded":
        return "Unable to reach Firestore right now. Check your connection and try again.";
      default:
        return "Unable to save focus session right now.";
    }
  }
  return "An unexpected error occurred in the focus timer.";
}

export function subscribeToFocusSessions(
  uid: string,
  onSessions: (sessions: FocusSession[]) => void,
  onError: (message: string) => void,
): Unsubscribe {
  const q = query(userFocusCollection(uid), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => onSessions(snapshot.docs.map(mapFocusSnapshot)),
    (error) => onError(mapFocusError(error)),
  );
}

export async function startFocusSession(
  uid: string,
  input: StartFocusSessionInput,
): Promise<string> {
  const durationMinutes = Math.round(Number(input.durationMinutes));
  if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 240) {
    throw new FocusValidationError("Duration must be between 1 and 240 minutes.");
  }

  const nowMs = Date.now();
  const ref = await addDoc(userFocusCollection(uid), {
    ownerId: uid,
    mode: input.mode,
    status: "running",
    plannedDurationSeconds: durationMinutes * 60,
    completedDurationSeconds: 0,
    startedAtMs: nowMs,
    pausedAtMs: null,
    accumulatedPausedMs: 0,
    date: getLocalTodayIso(new Date(nowMs)),
    taskId: input.taskId || null,
    taskTitle: input.taskTitle.trim().slice(0, 160),
    notes: input.notes.trim().slice(0, 1000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    endedAt: null,
  });
  return ref.id;
}

export async function pauseFocusSession(uid: string, session: FocusSession): Promise<void> {
  if (session.status !== "running") return;
  const nowMs = Date.now();
  const elapsedSeconds = computeFocusElapsedSeconds(session, nowMs);
  await updateDoc(userFocusDoc(uid, session.id), {
    status: "paused",
    pausedAtMs: nowMs,
    completedDurationSeconds: elapsedSeconds,
    updatedAt: serverTimestamp(),
  });
}

export async function resumeFocusSession(uid: string, session: FocusSession): Promise<void> {
  if (session.status !== "paused" || session.pausedAtMs === null) return;
  const pausedDeltaMs = Math.max(0, Date.now() - session.pausedAtMs);
  await updateDoc(userFocusDoc(uid, session.id), {
    status: "running",
    pausedAtMs: null,
    accumulatedPausedMs: session.accumulatedPausedMs + pausedDeltaMs,
    updatedAt: serverTimestamp(),
  });
}

export async function updateFocusSessionNotes(
  uid: string,
  sessionId: string,
  notes: string,
): Promise<void> {
  await updateDoc(userFocusDoc(uid, sessionId), {
    notes: notes.trim().slice(0, 1000),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Completes a running/paused session atomically via Firestore transaction,
 * preventing duplicate completions across tabs or re-renders.
 */
export async function completeFocusSession(
  uid: string,
  sessionId: string,
  notes?: string,
): Promise<boolean> {
  const db = getFirebaseDb();
  const ref = userFocusDoc(uid, sessionId);
  let completedNow = false;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const data = snap.data();
    const status = data.status as FocusSessionStatus;
    if (status !== "running" && status !== "paused") {
      return;
    }

    const sessionLike = {
      status,
      startedAtMs: Number(data.startedAtMs),
      pausedAtMs: typeof data.pausedAtMs === "number" ? data.pausedAtMs : null,
      accumulatedPausedMs: Number(data.accumulatedPausedMs ?? 0),
      plannedDurationSeconds: Number(data.plannedDurationSeconds),
      completedDurationSeconds: Number(data.completedDurationSeconds ?? 0),
    };
    const elapsedSeconds = computeFocusElapsedSeconds(sessionLike, Date.now());
    const finalSeconds = Math.max(1, elapsedSeconds || sessionLike.plannedDurationSeconds);

    tx.update(ref, {
      status: "completed",
      pausedAtMs: null,
      completedDurationSeconds: Math.min(sessionLike.plannedDurationSeconds, finalSeconds),
      notes: notes !== undefined ? notes.trim().slice(0, 1000) : String(data.notes ?? ""),
      updatedAt: serverTimestamp(),
      endedAt: serverTimestamp(),
    });
    completedNow = true;
  });

  return completedNow;
}

export async function cancelFocusSession(uid: string, session: FocusSession): Promise<void> {
  if (session.status !== "running" && session.status !== "paused") return;
  const db = getFirebaseDb();
  const ref = userFocusDoc(uid, session.id);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const status = snap.data()?.status as FocusSessionStatus;
    if (status !== "running" && status !== "paused") return;
    const elapsed = computeFocusElapsedSeconds(session, Date.now());
    tx.update(ref, {
      status: "cancelled",
      pausedAtMs: null,
      completedDurationSeconds: elapsed,
      updatedAt: serverTimestamp(),
      endedAt: serverTimestamp(),
    });
  });
}

