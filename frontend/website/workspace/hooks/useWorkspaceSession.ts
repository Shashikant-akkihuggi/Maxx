import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { WorkspaceKind } from "@max/types";

import {
  archiveWorkspace,
  createAdditionalWorkspace,
  deleteWorkspace,
  duplicateWorkspace,
  initializeUserWorkspace,
  resolveUserWorkspaceBootstrap,
  restoreWorkspace,
  setDefaultWorkspace,
  switchActiveWorkspace,
  updateWorkspaceConfig,
  type InitializeCustomWorkspaceOptions,
} from "@/workspace/services/workspace-onboarding.service";
import type {
  CustomWorkspaceConfigInput,
  UserWorkspaceRecord,
  WorkspaceSessionStatus,
} from "@/workspace/types/workspace.types";

export interface UseWorkspaceSessionResult {
  status: WorkspaceSessionStatus;
  activeWorkspace: UserWorkspaceRecord | null;
  workspaces: UserWorkspaceRecord[];
  activeWorkspaces: UserWorkspaceRecord[];
  archivedWorkspaces: UserWorkspaceRecord[];
  error: string | null;
  submitting: boolean;
  refresh: () => Promise<void>;
  completeOnboarding: (
    kind: WorkspaceKind,
    customOptions?: InitializeCustomWorkspaceOptions,
  ) => Promise<UserWorkspaceRecord | null>;
  saveWorkspaceSetup: (
    updates: Partial<CustomWorkspaceConfigInput>,
  ) => Promise<UserWorkspaceRecord | null>;
  createWorkspace: (
    kind: WorkspaceKind,
    customOptions?: InitializeCustomWorkspaceOptions,
  ) => Promise<UserWorkspaceRecord | null>;
  switchWorkspace: (workspaceId: string) => Promise<UserWorkspaceRecord | null>;
  duplicateExistingWorkspace: (
    sourceId: string,
    newName?: string,
  ) => Promise<UserWorkspaceRecord | null>;
  archiveExistingWorkspace: (workspaceId: string) => Promise<boolean>;
  restoreArchivedWorkspace: (workspaceId: string) => Promise<boolean>;
  deleteExistingWorkspace: (workspaceId: string) => Promise<boolean>;
  makeDefaultWorkspace: (workspaceId: string) => Promise<boolean>;
}

/**
 * Loads onboarding and multi-workspace state for the signed-in user `uid`,
 * enforcing onboarding completion and atomic workspace switching/management.
 */
export function useWorkspaceSession(uid: string | null): UseWorkspaceSessionResult {
  const [status, setStatus] = useState<WorkspaceSessionStatus>(uid ? "loading" : "needs_onboarding");
  const [activeWorkspace, setActiveWorkspace] = useState<UserWorkspaceRecord | null>(null);
  const [workspaces, setWorkspaces] = useState<UserWorkspaceRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeUidRef = useRef<string | null>(uid);
  const initInFlightRef = useRef(false);

  const loadSession = useCallback(async () => {
    activeUidRef.current = uid;
    if (!uid) {
      setStatus("needs_onboarding");
      setActiveWorkspace(null);
      setWorkspaces([]);
      setError(null);
      return;
    }

    setStatus("loading");
    setError(null);
    try {
      const result = await resolveUserWorkspaceBootstrap(uid);
      if (activeUidRef.current !== uid) return;

      setWorkspaces(result.workspaces);
      setActiveWorkspace(result.activeWorkspace);
      setStatus(result.status);
    } catch (err) {
      if (activeUidRef.current !== uid) return;
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Unable to verify your workspace right now. Please try again.";
      setError(message);
      setStatus("error");
    }
  }, [uid]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const completeOnboarding = useCallback(
    async (
      kind: WorkspaceKind,
      customOptions?: InitializeCustomWorkspaceOptions,
    ): Promise<UserWorkspaceRecord | null> => {
      if (!uid || initInFlightRef.current) return null;
      initInFlightRef.current = true;
      setSubmitting(true);
      setError(null);
      try {
        const created = await initializeUserWorkspace(uid, kind, customOptions);
        if (activeUidRef.current !== uid) return null;
        setActiveWorkspace(created);
        setWorkspaces((prev) =>
          prev.some((w) => w.id === created.id)
            ? prev.map((w) => (w.id === created.id ? created : w))
            : [...prev, created],
        );
        setStatus("ready");
        return created;
      } catch (err) {
        if (activeUidRef.current !== uid) return null;
        setError(
          err instanceof Error && err.message
            ? err.message
            : "Workspace initialization failed. You can safely retry.",
        );
        return null;
      } finally {
        initInFlightRef.current = false;
        setSubmitting(false);
      }
    },
    [uid],
  );

  const saveWorkspaceSetup = useCallback(
    async (updates: Partial<CustomWorkspaceConfigInput>): Promise<UserWorkspaceRecord | null> => {
      if (!uid || !activeWorkspace) return null;
      setSubmitting(true);
      setError(null);
      try {
        const updated = await updateWorkspaceConfig(uid, activeWorkspace.id, updates);
        if (activeUidRef.current !== uid) return null;
        setActiveWorkspace(updated);
        setWorkspaces((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
        return updated;
      } catch (err) {
        if (activeUidRef.current !== uid) return null;
        setError(
          err instanceof Error && err.message
            ? err.message
            : "Unable to save workspace configuration.",
        );
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [uid, activeWorkspace],
  );

  const createWorkspace = useCallback(
    async (
      kind: WorkspaceKind,
      customOptions?: InitializeCustomWorkspaceOptions,
    ): Promise<UserWorkspaceRecord | null> => {
      if (!uid || submitting) return null;
      setSubmitting(true);
      setError(null);
      try {
        const created = await createAdditionalWorkspace(uid, kind, customOptions);
        if (activeUidRef.current !== uid) return null;
        setWorkspaces((prev) => [...prev, created]);
        setActiveWorkspace(created);
        setStatus("ready");
        return created;
      } catch (err) {
        if (activeUidRef.current !== uid) return null;
        setError(err instanceof Error ? err.message : "Could not create workspace.");
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [uid, submitting],
  );

  const switchWorkspace = useCallback(
    async (workspaceId: string): Promise<UserWorkspaceRecord | null> => {
      if (!uid || submitting) return null;
      setSubmitting(true);
      setError(null);
      try {
        const next = await switchActiveWorkspace(uid, workspaceId);
        if (activeUidRef.current !== uid) return null;
        setActiveWorkspace(next);
        setWorkspaces((prev) => prev.map((w) => (w.id === next.id ? next : w)));
        return next;
      } catch (err) {
        if (activeUidRef.current !== uid) return null;
        setError(err instanceof Error ? err.message : "Could not switch workspace.");
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [uid, submitting],
  );

  const duplicateExistingWorkspace = useCallback(
    async (sourceId: string, newName?: string): Promise<UserWorkspaceRecord | null> => {
      if (!uid || submitting) return null;
      setSubmitting(true);
      setError(null);
      try {
        const copy = await duplicateWorkspace(uid, sourceId, newName);
        if (activeUidRef.current !== uid) return null;
        setWorkspaces((prev) => [...prev, copy]);
        return copy;
      } catch (err) {
        if (activeUidRef.current !== uid) return null;
        setError(err instanceof Error ? err.message : "Could not duplicate workspace.");
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [uid, submitting],
  );

  const archiveExistingWorkspace = useCallback(
    async (workspaceId: string): Promise<boolean> => {
      if (!uid || submitting) return false;
      setSubmitting(true);
      setError(null);
      try {
        const res = await archiveWorkspace(uid, workspaceId);
        if (activeUidRef.current !== uid) return false;
        setWorkspaces(res.workspaces);
        if (activeWorkspace?.id === workspaceId) {
          setActiveWorkspace(res.nextActive);
        }
        return true;
      } catch (err) {
        if (activeUidRef.current !== uid) return false;
        setError(err instanceof Error ? err.message : "Could not archive workspace.");
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [uid, submitting, activeWorkspace?.id],
  );

  const restoreArchivedWorkspace = useCallback(
    async (workspaceId: string): Promise<boolean> => {
      if (!uid || submitting) return false;
      setSubmitting(true);
      setError(null);
      try {
        const restored = await restoreWorkspace(uid, workspaceId);
        if (activeUidRef.current !== uid) return false;
        setWorkspaces((prev) => prev.map((w) => (w.id === restored.id ? restored : w)));
        return true;
      } catch (err) {
        if (activeUidRef.current !== uid) return false;
        setError(err instanceof Error ? err.message : "Could not restore workspace.");
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [uid, submitting],
  );

  const deleteExistingWorkspace = useCallback(
    async (workspaceId: string): Promise<boolean> => {
      if (!uid || submitting) return false;
      setSubmitting(true);
      setError(null);
      try {
        const res = await deleteWorkspace(uid, workspaceId);
        if (activeUidRef.current !== uid) return false;
        setWorkspaces(res.remaining);
        if (res.remaining.length === 0) {
          setActiveWorkspace(null);
          setStatus("needs_onboarding");
        } else if (activeWorkspace?.id === workspaceId) {
          setActiveWorkspace(res.nextActive);
        }
        return true;
      } catch (err) {
        if (activeUidRef.current !== uid) return false;
        setError(err instanceof Error ? err.message : "Could not delete workspace.");
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [uid, submitting, activeWorkspace?.id],
  );

  const makeDefaultWorkspace = useCallback(
    async (workspaceId: string): Promise<boolean> => {
      if (!uid || submitting) return false;
      setSubmitting(true);
      setError(null);
      try {
        const updated = await setDefaultWorkspace(uid, workspaceId);
        if (activeUidRef.current !== uid) return false;
        setWorkspaces(updated);
        if (activeWorkspace) {
          setActiveWorkspace(updated.find((w) => w.id === activeWorkspace.id) ?? activeWorkspace);
        }
        return true;
      } catch (err) {
        if (activeUidRef.current !== uid) return false;
        setError(err instanceof Error ? err.message : "Could not set default workspace.");
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [uid, submitting, activeWorkspace],
  );

  const activeWorkspaces = useMemo(
    () => workspaces.filter((w) => w.status === "active"),
    [workspaces],
  );
  const archivedWorkspaces = useMemo(
    () => workspaces.filter((w) => w.status === "archived"),
    [workspaces],
  );

  return {
    status,
    activeWorkspace,
    workspaces,
    activeWorkspaces,
    archivedWorkspaces,
    error,
    submitting,
    refresh: loadSession,
    completeOnboarding,
    saveWorkspaceSetup,
    createWorkspace,
    switchWorkspace,
    duplicateExistingWorkspace,
    archiveExistingWorkspace,
    restoreArchivedWorkspace,
    deleteExistingWorkspace,
    makeDefaultWorkspace,
  };
}
