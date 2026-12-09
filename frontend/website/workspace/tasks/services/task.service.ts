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
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import type { DocumentData, QueryDocumentSnapshot, Unsubscribe } from "firebase/firestore";

import { getFirebaseDb } from "@/lib/firebase";

import type { Task, TaskInput, TaskPriority, TaskStatus } from "@/workspace/tasks/types/task.types";

const USERS_COLLECTION = "users";
const TASKS_SUBCOLLECTION = "tasks";

const VALID_STATUSES: readonly TaskStatus[] = ["todo", "in_progress", "completed"];
const VALID_PRIORITIES: readonly TaskPriority[] = ["low", "medium", "high", "urgent"];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const TASK_TITLE_MAX_LENGTH = 160;
export const TASK_DESCRIPTION_MAX_LENGTH = 2000;
export const TASK_CATEGORY_MAX_LENGTH = 48;
export const TASK_MAX_TAGS = 12;

export class TaskValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskValidationError";
  }
}

function userTasksCollection(uid: string) {
  const db = getFirebaseDb();
  return collection(db, USERS_COLLECTION, uid, TASKS_SUBCOLLECTION);
}

function userTaskDoc(uid: string, taskId: string) {
  const db = getFirebaseDb();
  return doc(db, USERS_COLLECTION, uid, TASKS_SUBCOLLECTION, taskId);
}

function toDateOrNull(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  return null;
}

function mapTaskSnapshot(snapshot: QueryDocumentSnapshot<DocumentData>): Task {
  const data = snapshot.data();
  const status = VALID_STATUSES.includes(data.status as TaskStatus)
    ? (data.status as TaskStatus)
    : "todo";
  const priority = VALID_PRIORITIES.includes(data.priority as TaskPriority)
    ? (data.priority as TaskPriority)
    : "medium";
  const dueDate =
    typeof data.dueDate === "string" && ISO_DATE_RE.test(data.dueDate) ? data.dueDate : null;
  const dueTime =
    dueDate !== null && typeof data.dueTime === "string" && TIME_24H_RE.test(data.dueTime)
      ? data.dueTime
      : null;

  return {
    id: snapshot.id,
    ownerId: typeof data.ownerId === "string" ? data.ownerId : "",
    title: typeof data.title === "string" ? data.title : "",
    description: typeof data.description === "string" ? data.description : "",
    status,
    priority,
    category: typeof data.category === "string" ? data.category : "",
    tags: Array.isArray(data.tags)
      ? data.tags.filter((tag): tag is string => typeof tag === "string")
      : [],
    dueDate,
    dueTime,
    goalId: typeof data.goalId === "string" && data.goalId.trim().length > 0 ? data.goalId.trim() : null,
    createdAt: toDateOrNull(data.createdAt),
    updatedAt: toDateOrNull(data.updatedAt),
    completedAt: toDateOrNull(data.completedAt),
  };
}

/** Validates and normalizes task input prior to any Firestore write. */
export function validateTaskInput(input: TaskInput): TaskInput {
  const title = input.title.trim();
  if (title.length === 0) {
    throw new TaskValidationError("Task title is required.");
  }
  if (title.length > TASK_TITLE_MAX_LENGTH) {
    throw new TaskValidationError(
      `Task title must be ${TASK_TITLE_MAX_LENGTH} characters or fewer.`,
    );
  }

  const description = input.description.trim();
  if (description.length > TASK_DESCRIPTION_MAX_LENGTH) {
    throw new TaskValidationError(
      `Description must be ${TASK_DESCRIPTION_MAX_LENGTH} characters or fewer.`,
    );
  }

  if (!VALID_STATUSES.includes(input.status)) {
    throw new TaskValidationError("Invalid task status.");
  }
  if (!VALID_PRIORITIES.includes(input.priority)) {
    throw new TaskValidationError("Invalid task priority.");
  }

  const category = input.category.trim().slice(0, TASK_CATEGORY_MAX_LENGTH);
  const tags = Array.from(
    new Set(
      input.tags
        .map((tag) => tag.trim().slice(0, 24))
        .filter((tag) => tag.length > 0),
    ),
  ).slice(0, TASK_MAX_TAGS);

  const dueDate = input.dueDate ? input.dueDate.trim() : null;
  if (dueDate !== null && !ISO_DATE_RE.test(dueDate)) {
    throw new TaskValidationError("Due date must be a valid YYYY-MM-DD date.");
  }

  const rawTime = dueDate !== null && input.dueTime ? input.dueTime.trim() : null;
  if (rawTime !== null && !TIME_24H_RE.test(rawTime)) {
    throw new TaskValidationError("Due time must be a valid 24-hour HH:mm time.");
  }

  const rawGoalId = typeof input.goalId === "string" && input.goalId.trim().length > 0
    ? input.goalId.trim().slice(0, 128)
    : null;

  return {
    title,
    description,
    status: input.status,
    priority: input.priority,
    category,
    tags,
    dueDate,
    dueTime: rawTime,
    goalId: rawGoalId,
  };
}

/** Maps Firestore/validation errors into clear user-facing messages. */
export function mapTaskError(error: unknown): string {
  if (error instanceof TaskValidationError) {
    return error.message;
  }
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "permission-denied":
        return "You do not have permission to access or modify these tasks. Ensure Firestore rules are deployed.";
      case "unauthenticated":
        return "Your session has expired. Sign in again to manage tasks.";
      case "unavailable":
      case "deadline-exceeded":
        return "Unable to reach Firestore right now. Check your connection and try again.";
      case "not-found":
        return "This task could not be found. It may have been deleted.";
      default:
        return "Unable to save task changes right now. Please try again.";
    }
  }
  return "An unexpected error occurred while processing your task.";
}

/** Subscribes to all tasks owned by `uid`, ordered by newest creation first. */
export function subscribeToUserTasks(
  uid: string,
  onTasks: (tasks: Task[]) => void,
  onError: (message: string) => void,
): Unsubscribe {
  const tasksQuery = query(userTasksCollection(uid), orderBy("createdAt", "desc"));
  return onSnapshot(
    tasksQuery,
    (snapshot) => {
      onTasks(snapshot.docs.map(mapTaskSnapshot));
    },
    (error) => {
      onError(mapTaskError(error));
    },
  );
}

/** One-shot fetch helper for tasks belonging to `uid`. */
export async function fetchUserTasks(uid: string): Promise<Task[]> {
  const tasksQuery = query(userTasksCollection(uid), orderBy("createdAt", "desc"));
  const snapshot = await getDocs(tasksQuery);
  return snapshot.docs.map(mapTaskSnapshot);
}

/** Creates a new task document under `users/{uid}/tasks`. */
export async function createUserTask(uid: string, input: TaskInput): Promise<string> {
  const valid = validateTaskInput(input);
  const ref = await addDoc(userTasksCollection(uid), {
    ownerId: uid,
    title: valid.title,
    description: valid.description,
    status: valid.status,
    priority: valid.priority,
    category: valid.category,
    tags: valid.tags,
    dueDate: valid.dueDate,
    dueTime: valid.dueTime,
    goalId: valid.goalId ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: valid.status === "completed" ? serverTimestamp() : null,
  });
  return ref.id;
}

/** Updates an existing task belonging to `uid`, maintaining `completedAt` parity. */
export async function updateUserTask(
  uid: string,
  taskId: string,
  input: TaskInput,
): Promise<void> {
  const valid = validateTaskInput(input);
  await updateDoc(userTaskDoc(uid, taskId), {
    title: valid.title,
    description: valid.description,
    status: valid.status,
    priority: valid.priority,
    category: valid.category,
    tags: valid.tags,
    dueDate: valid.dueDate,
    dueTime: valid.dueTime,
    goalId: valid.goalId ?? null,
    updatedAt: serverTimestamp(),
    completedAt: valid.status === "completed" ? serverTimestamp() : null,
  });
}

/** Marks a pending task completed, or reopens a completed task back to `todo`. */
export async function toggleUserTaskCompletion(uid: string, task: Task): Promise<void> {
  const nextCompleted = task.status !== "completed";
  await updateDoc(userTaskDoc(uid, task.id), {
    status: nextCompleted ? "completed" : "todo",
    updatedAt: serverTimestamp(),
    completedAt: nextCompleted ? serverTimestamp() : null,
  });
}

/** Permanently removes a task document under `users/{uid}/tasks/{taskId}`. */
export async function deleteUserTask(uid: string, taskId: string): Promise<void> {
  await deleteDoc(userTaskDoc(uid, taskId));
}

