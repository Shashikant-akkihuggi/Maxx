import { FirebaseError } from "firebase/app";
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import type { DocumentData, QueryDocumentSnapshot, Unsubscribe } from "firebase/firestore";

import { getFirebaseDb } from "@/lib/firebase";
import type {
  Habit,
  HabitCompletion,
  HabitFrequency,
  HabitInput,
  HabitStatus,
} from "@/workspace/habits/types/habit.types";

const USERS_COLLECTION = "users";
const HABITS_SUBCOLLECTION = "habits";
const COMPLETIONS_SUBCOLLECTION = "habit-completions";

const VALID_FREQUENCIES: readonly HabitFrequency[] = ["daily", "weekdays", "custom"];
const VALID_STATUSES: readonly HabitStatus[] = ["active", "archived"];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const HABIT_TITLE_MAX_LENGTH = 140;
export const HABIT_DESCRIPTION_MAX_LENGTH = 1000;

export class HabitValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HabitValidationError";
  }
}

function userHabitsCollection(uid: string) {
  return collection(getFirebaseDb(), USERS_COLLECTION, uid, HABITS_SUBCOLLECTION);
}

function userHabitDoc(uid: string, habitId: string) {
  return doc(getFirebaseDb(), USERS_COLLECTION, uid, HABITS_SUBCOLLECTION, habitId);
}

function userCompletionsCollection(uid: string) {
  return collection(getFirebaseDb(), USERS_COLLECTION, uid, COMPLETIONS_SUBCOLLECTION);
}

export function buildHabitCompletionDocId(habitId: string, dateIso: string): string {
  return `${habitId}_${dateIso}`;
}

function userCompletionDoc(uid: string, habitId: string, dateIso: string) {
  return doc(
    getFirebaseDb(),
    USERS_COLLECTION,
    uid,
    COMPLETIONS_SUBCOLLECTION,
    buildHabitCompletionDocId(habitId, dateIso),
  );
}

function toDateOrNull(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

function mapHabitSnapshot(snapshot: QueryDocumentSnapshot<DocumentData>): Habit {
  const data = snapshot.data();
  const frequency = VALID_FREQUENCIES.includes(data.frequency as HabitFrequency)
    ? (data.frequency as HabitFrequency)
    : "daily";
  const status = VALID_STATUSES.includes(data.status as HabitStatus)
    ? (data.status as HabitStatus)
    : "active";

  const targetDaysOfWeek = Array.isArray(data.targetDaysOfWeek)
    ? data.targetDaysOfWeek.filter((d): d is number => typeof d === "number" && d >= 0 && d <= 6)
    : [];

  return {
    id: snapshot.id,
    ownerId: typeof data.ownerId === "string" ? data.ownerId : "",
    title: typeof data.title === "string" ? data.title : "",
    description: typeof data.description === "string" ? data.description : "",
    category: typeof data.category === "string" ? data.category : "",
    frequency,
    targetDaysOfWeek,
    weeklyTarget:
      typeof data.weeklyTarget === "number" && data.weeklyTarget >= 1 && data.weeklyTarget <= 7
        ? Math.round(data.weeklyTarget)
        : 7,
    dailyTarget:
      typeof data.dailyTarget === "number" && data.dailyTarget >= 1 && data.dailyTarget <= 100
        ? Math.round(data.dailyTarget)
        : 1,
    startDate:
      typeof data.startDate === "string" && ISO_DATE_RE.test(data.startDate)
        ? data.startDate
        : "2026-01-01",
    status,
    createdAt: toDateOrNull(data.createdAt),
    updatedAt: toDateOrNull(data.updatedAt),
  };
}

function mapCompletionSnapshot(snapshot: QueryDocumentSnapshot<DocumentData>): HabitCompletion {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    ownerId: typeof data.ownerId === "string" ? data.ownerId : "",
    habitId: typeof data.habitId === "string" ? data.habitId : "",
    date: typeof data.date === "string" ? data.date : "",
    count: typeof data.count === "number" && data.count >= 1 ? Math.round(data.count) : 1,
    notes: typeof data.notes === "string" ? data.notes : "",
    completedAt: toDateOrNull(data.completedAt),
    updatedAt: toDateOrNull(data.updatedAt),
  };
}

export function validateHabitInput(input: HabitInput): HabitInput {
  const title = input.title.trim();
  if (!title) throw new HabitValidationError("Habit title is required.");
  if (title.length > HABIT_TITLE_MAX_LENGTH) {
    throw new HabitValidationError(
      `Habit title must be ${HABIT_TITLE_MAX_LENGTH} characters or fewer.`,
    );
  }

  const description = input.description.trim();
  if (description.length > HABIT_DESCRIPTION_MAX_LENGTH) {
    throw new HabitValidationError(
      `Description must be ${HABIT_DESCRIPTION_MAX_LENGTH} characters or fewer.`,
    );
  }

  if (!VALID_FREQUENCIES.includes(input.frequency)) {
    throw new HabitValidationError("Invalid habit frequency.");
  }
  if (!VALID_STATUSES.includes(input.status)) {
    throw new HabitValidationError("Invalid habit status.");
  }

  const startDate = input.startDate.trim();
  if (!ISO_DATE_RE.test(startDate)) {
    throw new HabitValidationError("Start date must be a valid YYYY-MM-DD date.");
  }

  let targetDaysOfWeek: number[];
  let weeklyTarget: number;
  if (input.frequency === "daily") {
    targetDaysOfWeek = [0, 1, 2, 3, 4, 5, 6];
    weeklyTarget = 7;
  } else if (input.frequency === "weekdays") {
    targetDaysOfWeek = Array.from(
      new Set(input.targetDaysOfWeek.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
    ).sort((a, b) => a - b);
    if (targetDaysOfWeek.length === 0) {
      throw new HabitValidationError("Select at least one weekday for weekday frequency.");
    }
    weeklyTarget = targetDaysOfWeek.length;
  } else {
    targetDaysOfWeek = [];
    weeklyTarget = Math.round(Number(input.weeklyTarget));
    if (!Number.isFinite(weeklyTarget) || weeklyTarget < 1 || weeklyTarget > 7) {
      throw new HabitValidationError("Custom weekly target must be between 1 and 7 days per week.");
    }
  }

  const dailyTarget = Math.round(Number(input.dailyTarget));
  if (!Number.isFinite(dailyTarget) || dailyTarget < 1 || dailyTarget > 100) {
    throw new HabitValidationError("Daily target must be between 1 and 100.");
  }

  return {
    title,
    description,
    category: input.category.trim().slice(0, 48),
    frequency: input.frequency,
    targetDaysOfWeek,
    weeklyTarget,
    dailyTarget,
    startDate,
    status: input.status,
  };
}

export function mapHabitError(error: unknown): string {
  if (error instanceof HabitValidationError) return error.message;
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "permission-denied":
        return "You do not have permission to access habits. Ensure updated Firestore rules are deployed.";
      case "unauthenticated":
        return "Your session has expired. Sign in again to manage habits.";
      case "unavailable":
      case "deadline-exceeded":
        return "Unable to reach Firestore right now. Check your connection and try again.";
      default:
        return "Unable to save habit changes right now. Please try again.";
    }
  }
  return "An unexpected error occurred while processing your habit.";
}

export function subscribeToUserHabits(
  uid: string,
  onHabits: (habits: Habit[]) => void,
  onError: (message: string) => void,
): Unsubscribe {
  const q = query(userHabitsCollection(uid), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => onHabits(snapshot.docs.map(mapHabitSnapshot)),
    (error) => onError(mapHabitError(error)),
  );
}

export function subscribeToHabitCompletions(
  uid: string,
  onCompletions: (completions: HabitCompletion[]) => void,
  onError: (message: string) => void,
): Unsubscribe {
  const q = query(userCompletionsCollection(uid), orderBy("date", "desc"));
  return onSnapshot(
    q,
    (snapshot) => onCompletions(snapshot.docs.map(mapCompletionSnapshot)),
    (error) => onError(mapHabitError(error)),
  );
}

export async function createUserHabit(uid: string, input: HabitInput): Promise<string> {
  const valid = validateHabitInput(input);
  const ref = await addDoc(userHabitsCollection(uid), {
    ownerId: uid,
    ...valid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateUserHabit(
  uid: string,
  habitId: string,
  input: HabitInput,
): Promise<void> {
  const valid = validateHabitInput(input);
  await updateDoc(userHabitDoc(uid, habitId), {
    ...valid,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteUserHabit(uid: string, habitId: string): Promise<void> {
  const db = getFirebaseDb();
  const related = await getDocs(
    query(userCompletionsCollection(uid), where("habitId", "==", habitId)),
  );
  const batch = writeBatch(db);
  batch.delete(userHabitDoc(uid, habitId));
  for (const snap of related.docs) {
    batch.delete(snap.ref);
  }
  await batch.commit();
}

/**
 * Records or increments a single deterministic completion document at
 * `users/{uid}/habit-completions/{habitId}_{dateIso}` inside a transaction so
 * duplicate completion records for the same habit + date cannot be created.
 */
export async function completeHabitForDate(
  uid: string,
  habit: Habit,
  dateIso: string,
): Promise<void> {
  if (!ISO_DATE_RE.test(dateIso)) {
    throw new HabitValidationError("Completion date must be a valid YYYY-MM-DD date.");
  }
  const db = getFirebaseDb();
  const completionRef = userCompletionDoc(uid, habit.id, dateIso);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(completionRef);
    if (!snap.exists()) {
      tx.set(completionRef, {
        ownerId: uid,
        habitId: habit.id,
        date: dateIso,
        count: 1,
        notes: "",
        completedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const currentCount = Number(snap.data()?.count ?? 1);
    const nextCount = Math.min(habit.dailyTarget, Math.max(1, currentCount + 1));
    if (nextCount !== currentCount) {
      tx.update(completionRef, {
        count: nextCount,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

/**
 * Undoes completion for a habit on `dateIso` cleanly: removes the record if
 * count is 1 (or when `removeEntirely` is true), or decrements by 1.
 */
export async function undoHabitCompletionForDate(
  uid: string,
  habitId: string,
  dateIso: string,
  removeEntirely = true,
): Promise<void> {
  const completionRef = userCompletionDoc(uid, habitId, dateIso);
  if (removeEntirely) {
    await deleteDoc(completionRef);
    return;
  }

  const db = getFirebaseDb();
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(completionRef);
    if (!snap.exists()) return;
    const currentCount = Number(snap.data()?.count ?? 1);
    if (currentCount <= 1) {
      tx.delete(completionRef);
    } else {
      tx.update(completionRef, {
        count: currentCount - 1,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

