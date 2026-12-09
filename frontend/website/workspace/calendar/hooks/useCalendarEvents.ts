import { useCallback, useEffect, useState } from "react";

import {
  createCalendarEvent,
  deleteCalendarEvent,
  mapCalendarError,
  subscribeToCalendarEvents,
  updateCalendarEvent,
} from "@/workspace/calendar/services/calendar.service";
import type {
  CalendarEvent,
  CalendarEventInput,
} from "@/workspace/calendar/types/calendar.types";

export interface UseCalendarEventsResult {
  events: CalendarEvent[];
  loading: boolean;
  mutating: boolean;
  error: string | null;
  clearError: () => void;
  retry: () => void;
  createEvent: (input: CalendarEventInput) => Promise<void>;
  updateEvent: (eventId: string, input: CalendarEventInput) => Promise<void>;
  deleteEvent: (eventId: string) => Promise<void>;
}

export function useCalendarEvents(uid: string | null): UseCalendarEventsResult {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [mutatingCount, setMutatingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!uid) {
      setEvents([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    const unsub = subscribeToCalendarEvents(
      uid,
      (next) => {
        setEvents(next);
        setLoading(false);
        setError(null);
      },
      (msg) => {
        setLoading(false);
        setError(msg);
      },
    );
    return () => unsub();
  }, [uid, revision]);

  const runMutation = useCallback(async (action: () => Promise<void>) => {
    setMutatingCount((c) => c + 1);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(mapCalendarError(err));
      throw err;
    } finally {
      setMutatingCount((c) => Math.max(0, c - 1));
    }
  }, []);

  const createEvent = useCallback(
    async (input: CalendarEventInput) => {
      if (!uid) throw new Error("Sign in to create calendar events.");
      await runMutation(async () => {
        await createCalendarEvent(uid, input);
      });
    },
    [uid, runMutation],
  );

  const updateEvent = useCallback(
    async (eventId: string, input: CalendarEventInput) => {
      if (!uid) throw new Error("Sign in to update calendar events.");
      await runMutation(() => updateCalendarEvent(uid, eventId, input));
    },
    [uid, runMutation],
  );

  const deleteEvent = useCallback(
    async (eventId: string) => {
      if (!uid) throw new Error("Sign in to delete calendar events.");
      await runMutation(() => deleteCalendarEvent(uid, eventId));
    },
    [uid, runMutation],
  );

  return {
    events,
    loading,
    mutating: mutatingCount > 0,
    error,
    clearError: () => setError(null),
    retry: () => setRevision((r) => r + 1),
    createEvent,
    updateEvent,
    deleteEvent,
  };
}

