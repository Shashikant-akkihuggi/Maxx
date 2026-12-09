import { FirebaseError } from "firebase/app";
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import type { DocumentData, QueryDocumentSnapshot, Unsubscribe } from "firebase/firestore";

import { getFirebaseDb } from "@/lib/firebase";
import type {
  Goal,
  GoalInput,
  GoalMilestone,
  GoalPriority,
  GoalProgressMode,
  GoalStatus,
} from "@/workspace/goals/types/goal.types";

const USERS_COLLECTION = "users";
const GOALS_SUBCOLLECTION = "goals";

const VALID_STATUSES: readonly GoalStatus[] = [
  "not_started",
  "in_progress",
  "completed",
  "paused",
];
const VALID_PRIORITIES: readonly GoalPriority[] = ["low", "medium", "high", "urgent"];
const VALID_PROGRESS_MODES: readonly GoalProgressMode[] = ["manual", "tasks", "milestones"];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const GOAL_TITLE_MAX_LENGTH = 160;
export const GOAL_DESCRIPTION_MAX_LENGTH = 2000;
export const GOAL_MAX_MILESTONES = 30;

export class GoalValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoalValidationError";
  }
}

function userGoalsCollection(uid: string) {
  return collection(getFirebaseDb(), USERS_COLLECTION, uid, GOALS_SUBCOLLECTION);
}

function userGoalDoc(uid: string, goalId: string) {
  return doc(getFirebaseDb(), USERS_COLLECTION, uid, GOALS_SUBCOLLECTION, goalId);
}

function toDateOrNull(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

function parseMilestones(raw: unknown): GoalMilestone[] {
  if (!Array.isArray(raw)) return [];
  const items: GoalMilestone[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : "";
    const title = typeof rec.title === "string" ? rec.title.trim() : "";
    if (!id || !title) continue;
    items.push({
      id,
      title: title.slice(0, 140),
      completed: Boolean(rec.completed),
      completedAt: typeof rec.completedAt === "string" ? rec.completedAt : null,
    });
  }
  return items.slice(0, GOAL_MAX_MILESTONES);
}

function mapGoalSnapshot(snapshot: QueryDocumentSnapshot<DocumentData>): Goal {
  const data = snapshot.data();
  const status = VALID_STATUSES.includes(data.status as GoalStatus)
    ? (data.status as GoalStatus)
    : "not_started";
  const priority = VALID_PRIORITIES.includes(data.priority as GoalPriority)
    ? (data.priority as GoalPriority)
    : "medium";
  const progressMode = VALID_PROGRESS_MODES.includes(data.progressMode as GoalProgressMode)
    ? (data.progressMode as GoalProgressMode)
    : "manual";

  return {
    id: snapshot.id,
    ownerId: typeof data.ownerId === "string" ? data.ownerId : "",
    title: typeof data.title === "string" ? data.title : "",
    description: typeof data.description === "string" ? data.description : "",
    category: typeof data.category === "string" ? data.category : "",
    startDate:
      typeof data.startDate === "string" && ISO_DATE_RE.test(data.startDate)
        ? data.startDate
        : null,
    targetDate:
      typeof data.targetDate === "string" && ISO_DATE_RE.test(data.targetDate)
        ? data.targetDate
        : null,
    status,
    priority,
    targetValue:
      typeof data.targetValue === "number" && data.targetValue > 0 ? data.targetValue : 100,
    currentValue:
      typeof data.currentValue === "number" && data.currentValue >= 0 ? data.currentValue : 0,
    unit: typeof data.unit === "string" ? data.unit : "",
    progressMode,
    milestones: parseMilestones(data.milestones),
    createdAt: toDateOrNull(data.createdAt),
    updatedAt: toDateOrNull(data.updatedAt),
    completedAt: toDateOrNull(data.completedAt),
  };
}

export function validateGoalInput(input: GoalInput): GoalInput {
  const title = input.title.trim();
  if (!title) throw new GoalValidationError("Goal title is required.");
  if (title.length > GOAL_TITLE_MAX_LENGTH) {
    throw new GoalValidationError(
      `Goal title must be ${GOAL_TITLE_MAX_LENGTH} characters or fewer.`,
    );
  }

  const description = input.description.trim();
  if (description.length > GOAL_DESCRIPTION_MAX_LENGTH) {
    throw new GoalValidationError(
      `Description must be ${GOAL_DESCRIPTION_MAX_LENGTH} characters or fewer.`,
    );
  }

  if (!VALID_STATUSES.includes(input.status)) {
    throw new GoalValidationError("Invalid goal status.");
  }
  if (!VALID_PRIORITIES.includes(input.priority)) {
    throw new GoalValidationError("Invalid goal priority.");
  }
  if (!VALID_PROGRESS_MODES.includes(input.progressMode)) {
    throw new GoalValidationError("Invalid progress tracking mode.");
  }

  const startDate = input.startDate ? input.startDate.trim() : null;
  if (startDate !== null && !ISO_DATE_RE.test(startDate)) {
    throw new GoalValidationError("Start date must be a valid YYYY-MM-DD date.");
  }

  const targetDate = input.targetDate ? input.targetDate.trim() : null;
  if (targetDate !== null && !ISO_DATE_RE.test(targetDate)) {
    throw new GoalValidationError("Target date must be a valid YYYY-MM-DD date.");
  }

  if (startDate && targetDate && targetDate < startDate) {
    throw new GoalValidationError("Target date cannot be earlier than start date.");
  }

  const targetValue = Number(input.targetValue);
  const currentValue = Number(input.currentValue);
  if (!Number.isFinite(targetValue) || targetValue <= 0 || targetValue > 1_000_000) {
    throw new GoalValidationError("Target value must be greater than 0.");
  }
  if (!Number.isFinite(currentValue) || currentValue < 0 || currentValue > 1_000_000) {
    throw new GoalValidationError("Current progress value must be 0 or greater.");
  }

  const milestones = input.milestones
    .map((m) => ({
      id: m.id.trim(),
      title: m.title.trim().slice(0, 140),
      completed: Boolean(m.completed),
      completedAt: m.completed ? m.completedAt || new Date().toISOString() : null,
    }))
    .filter((m) => m.id.length > 0 && m.title.length > 0)
    .slice(0, GOAL_MAX_MILESTONES);

  return {
    title,
    description,
    category: input.category.trim().slice(0, 48),
    startDate,
    targetDate,
    status: input.status,
    priority: input.priority,
    targetValue,
    currentValue,
    unit: input.unit.trim().slice(0, 24),
    progressMode: input.progressMode,
    milestones,
  };
}

export function mapGoalError(error: unknown): string {
  if (error instanceof GoalValidationError) return error.message;
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "permission-denied":
        return "You do not have permission to access goals. Ensure updated Firestore rules are deployed.";
      case "unauthenticated":
        return "Your session has expired. Sign in again to manage goals.";
      case "unavailable":
      case "deadline-exceeded":
        return "Unable to reach Firestore right now. Check your connection and try again.";
      case "not-found":
        return "Goal record not found.";
      default:
        return "Unable to save goal changes right now. Please try again.";
    }
  }
  return "An unexpected error occurred while processing your goal.";
}

export function subscribeToUserGoals(
  uid: string,
  onGoals: (goals: Goal[]) => void,
  onError: (message: string) => void,
): Unsubscribe {
  const q = query(userGoalsCollection(uid), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => onGoals(snapshot.docs.map(mapGoalSnapshot)),
    (error) => onError(mapGoalError(error)),
  );
}

export async function createUserGoal(uid: string, input: GoalInput): Promise<string> {
  const valid = validateGoalInput(input);
  const ref = await addDoc(userGoalsCollection(uid), {
    ownerId: uid,
    ...valid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: valid.status === "completed" ? serverTimestamp() : null,
  });
  return ref.id;
}

export async function updateUserGoal(
  uid: string,
  goalId: string,
  input: GoalInput,
): Promise<void> {
  const valid = validateGoalInput(input);
  await updateDoc(userGoalDoc(uid, goalId), {
    ...valid,
    updatedAt: serverTimestamp(),
    completedAt: valid.status === "completed" ? serverTimestamp() : null,
  });
}

export async function deleteUserGoal(uid: string, goalId: string): Promise<void> {
  await deleteDoc(userGoalDoc(uid, goalId));
}

