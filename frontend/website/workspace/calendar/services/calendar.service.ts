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
  CalendarEvent,
  CalendarEventInput,
} from "@/workspace/calendar/types/calendar.types";

const USERS_COLLECTION = "users";
const EVENTS_SUBCOLLECTION = "calendar-events";
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const CALENDAR_TITLE_MAX_LENGTH = 160;
export const CALENDAR_DESCRIPTION_MAX_LENGTH = 2000;

export class CalendarValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CalendarValidationError";
  }
}

function userEventsCollection(uid: string) {
  return collection(getFirebaseDb(), USERS_COLLECTION, uid, EVENTS_SUBCOLLECTION);
}

function userEventDoc(uid: string, eventId: string) {
  return doc(getFirebaseDb(), USERS_COLLECTION, uid, EVENTS_SUBCOLLECTION, eventId);
}

function toDateOrNull(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

function mapEventSnapshot(snapshot: QueryDocumentSnapshot<DocumentData>): CalendarEvent {
  const data = snapshot.data();
  const allDay = Boolean(data.allDay);
  const date = typeof data.date === "string" && ISO_DATE_RE.test(data.date) ? data.date : "";
  const endDate =
    typeof data.endDate === "string" && ISO_DATE_RE.test(data.endDate) ? data.endDate : date;

  return {
    id: snapshot.id,
    ownerId: typeof data.ownerId === "string" ? data.ownerId : "",
    title: typeof data.title === "string" ? data.title : "",
    description: typeof data.description === "string" ? data.description : "",
    date,
    endDate,
    allDay,
    startTime:
      !allDay && typeof data.startTime === "string" && TIME_24H_RE.test(data.startTime)
        ? data.startTime
        : null,
    endTime:
      !allDay && typeof data.endTime === "string" && TIME_24H_RE.test(data.endTime)
        ? data.endTime
        : null,
    linkedTaskId:
      typeof data.linkedTaskId === "string" && data.linkedTaskId.trim()
        ? data.linkedTaskId
        : null,
    linkedGoalId:
      typeof data.linkedGoalId === "string" && data.linkedGoalId.trim()
        ? data.linkedGoalId
        : null,
    createdAt: toDateOrNull(data.createdAt),
    updatedAt: toDateOrNull(data.updatedAt),
  };
}

export function validateCalendarEventInput(input: CalendarEventInput): CalendarEventInput {
  const title = input.title.trim();
  if (!title) throw new CalendarValidationError("Event title is required.");
  if (title.length > CALENDAR_TITLE_MAX_LENGTH) {
    throw new CalendarValidationError(
      `Event title must be ${CALENDAR_TITLE_MAX_LENGTH} characters or fewer.`,
    );
  }

  const description = input.description.trim();
  if (description.length > CALENDAR_DESCRIPTION_MAX_LENGTH) {
    throw new CalendarValidationError(
      `Description must be ${CALENDAR_DESCRIPTION_MAX_LENGTH} characters or fewer.`,
    );
  }

  const date = input.date.trim();
  if (!ISO_DATE_RE.test(date)) {
    throw new CalendarValidationError("Start date must be a valid YYYY-MM-DD date.");
  }
  const endDate = (input.endDate || date).trim();
  if (!ISO_DATE_RE.test(endDate)) {
    throw new CalendarValidationError("End date must be a valid YYYY-MM-DD date.");
  }
  if (endDate < date) {
    throw new CalendarValidationError("End date cannot be earlier than start date.");
  }

  const allDay = Boolean(input.allDay);
  let startTime: string | null = null;
  let endTime: string | null = null;

  if (!allDay) {
    startTime = input.startTime ? input.startTime.trim() : null;
    endTime = input.endTime ? input.endTime.trim() : null;
    if (startTime !== null && !TIME_24H_RE.test(startTime)) {
      throw new CalendarValidationError("Start time must be a valid HH:mm time.");
    }
    if (endTime !== null && !TIME_24H_RE.test(endTime)) {
      throw new CalendarValidationError("End time must be a valid HH:mm time.");
    }
    if (date === endDate && startTime && endTime && endTime < startTime) {
      throw new CalendarValidationError("End time cannot be earlier than start time.");
    }
  }

  return {
    title,
    description,
    date,
    endDate,
    allDay,
    startTime,
    endTime,
    linkedTaskId: input.linkedTaskId?.trim() ? input.linkedTaskId.trim().slice(0, 128) : null,
    linkedGoalId: input.linkedGoalId?.trim() ? input.linkedGoalId.trim().slice(0, 128) : null,
  };
}

export function mapCalendarError(error: unknown): string {
  if (error instanceof CalendarValidationError) return error.message;
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "permission-denied":
        return "You do not have permission to access calendar events. Ensure updated Firestore rules are deployed.";
      case "unauthenticated":
        return "Your session has expired. Sign in again to manage calendar events.";
      case "unavailable":
      case "deadline-exceeded":
        return "Unable to reach Firestore right now. Check your connection and try again.";
      default:
        return "Unable to save calendar event right now.";
    }
  }
  return "An unexpected error occurred in the calendar.";
}

export function subscribeToCalendarEvents(
  uid: string,
  onEvents: (events: CalendarEvent[]) => void,
  onError: (message: string) => void,
): Unsubscribe {
  const q = query(userEventsCollection(uid), orderBy("date", "asc"));
  return onSnapshot(
    q,
    (snapshot) => onEvents(snapshot.docs.map(mapEventSnapshot)),
    (error) => onError(mapCalendarError(error)),
  );
}

export async function createCalendarEvent(
  uid: string,
  input: CalendarEventInput,
): Promise<string> {
  const valid = validateCalendarEventInput(input);
  const ref = await addDoc(userEventsCollection(uid), {
    ownerId: uid,
    ...valid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateCalendarEvent(
  uid: string,
  eventId: string,
  input: CalendarEventInput,
): Promise<void> {
  const valid = validateCalendarEventInput(input);
  await updateDoc(userEventDoc(uid, eventId), {
    ...valid,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCalendarEvent(uid: string, eventId: string): Promise<void> {
  await deleteDoc(userEventDoc(uid, eventId));
}

