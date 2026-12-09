import { useCallback, useEffect, useState } from "react";

import {
  createWorkspaceItem,
  deleteWorkspaceItem,
  subscribeToWorkspaceItems,
  updateWorkspaceItem,
} from "@/workspace/services/workspace-items.service";
import type {
  WorkspaceItemInput,
  WorkspaceItemRecord,
} from "@/workspace/types/workspace.types";

export interface UseWorkspaceItemsResult {
  items: WorkspaceItemRecord[];
  loading: boolean;
  error: string | null;
  createItem: (input: Omit<WorkspaceItemInput, "workspaceId">) => Promise<string>;
  updateItem: (itemId: string, updates: Partial<WorkspaceItemInput>) => Promise<void>;
  deleteItem: (itemId: string) => Promise<void>;
}

/** Subscribes to Firestore `users/{uid}/workspace-items` scoped strictly to `workspaceId`. */
export function useWorkspaceItems(
  uid: string | null,
  workspaceId: string | null,
): UseWorkspaceItemsResult {
  const [items, setItems] = useState<WorkspaceItemRecord[]>([]);
  const [loading, setLoading] = useState(Boolean(uid && workspaceId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid || !workspaceId) {
      setItems([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    const unsub = subscribeToWorkspaceItems(
      uid,
      workspaceId,
      (next) => {
        setItems(next);
        setLoading(false);
        setError(null);
      },
      (msg) => {
        setLoading(false);
        setError(msg);
      },
    );
    return () => unsub();
  }, [uid, workspaceId]);

  const createItem = useCallback(
    async (input: Omit<WorkspaceItemInput, "workspaceId">) => {
      if (!uid || !workspaceId) throw new Error("No active workspace.");
      return createWorkspaceItem(uid, { ...input, workspaceId });
    },
    [uid, workspaceId],
  );

  const updateItem = useCallback(
    async (itemId: string, updates: Partial<WorkspaceItemInput>) => {
      if (!uid) throw new Error("Sign in required.");
      await updateWorkspaceItem(uid, itemId, updates);
    },
    [uid],
  );

  const deleteItem = useCallback(
    async (itemId: string) => {
      if (!uid) throw new Error("Sign in required.");
      await deleteWorkspaceItem(uid, itemId);
    },
    [uid],
  );

  return {
    items,
    loading,
    error,
    createItem,
    updateItem,
    deleteItem,
  };
}

