import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";

import { stripUndefinedDeep } from "@/lib/firestore-serialize";
import { getFirebaseDb } from "@/lib/firebase";
import type {
  WorkspaceItemEntryType,
  WorkspaceItemInput,
  WorkspaceItemRecord,
} from "@/workspace/types/workspace.types";

const USERS_COLLECTION = "users";
const ITEMS_SUBCOLLECTION = "workspace-items";

const VALID_TYPES: readonly WorkspaceItemEntryType[] = ["note", "tracker", "ledger", "flashcard"];

function itemsCollection(uid: string) {
  return collection(getFirebaseDb(), USERS_COLLECTION, uid, ITEMS_SUBCOLLECTION);
}

function itemDoc(uid: string, itemId: string) {
  return doc(getFirebaseDb(), USERS_COLLECTION, uid, ITEMS_SUBCOLLECTION, itemId);
}

function toIso(val: unknown): string | null {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  return null;
}

export function subscribeToWorkspaceItems(
  uid: string,
  workspaceId: string,
  onData: (items: WorkspaceItemRecord[]) => void,
  onError: (msg: string) => void,
): Unsubscribe {
  const q = query(itemsCollection(uid), where("workspaceId", "==", workspaceId));
  return onSnapshot(
    q,
    (snapshot) => {
      const records: WorkspaceItemRecord[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        const entryType = VALID_TYPES.includes(d.entryType as WorkspaceItemEntryType)
          ? (d.entryType as WorkspaceItemEntryType)
          : "tracker";
        return {
          id: snap.id,
          ownerId: typeof d.ownerId === "string" ? d.ownerId : uid,
          workspaceId: typeof d.workspaceId === "string" ? d.workspaceId : workspaceId,
          moduleId: typeof d.moduleId === "string" ? d.moduleId : "",
          entryType,
          title: typeof d.title === "string" ? d.title : "",
          content: typeof d.content === "string" ? d.content : "",
          status: typeof d.status === "string" ? d.status : "active",
          priority:
            d.priority === "low" ||
            d.priority === "medium" ||
            d.priority === "high" ||
            d.priority === "urgent"
              ? d.priority
              : null,
          category: typeof d.category === "string" ? d.category : "",
          dueDate: typeof d.dueDate === "string" ? d.dueDate : null,
          amount: typeof d.amount === "number" ? d.amount : null,
          entryKind: d.entryKind === "revenue" || d.entryKind === "expense" ? d.entryKind : null,
          progress: typeof d.progress === "number" ? d.progress : null,
          tags: Array.isArray(d.tags) ? d.tags.filter((t): t is string => typeof t === "string") : [],
          metadata:
            d.metadata && typeof d.metadata === "object"
              ? (d.metadata as Record<string, string | number | boolean>)
              : {},
          createdAtIso: toIso(d.createdAt),
          updatedAtIso: toIso(d.updatedAt),
        };
      });
      records.sort((a, b) => (b.updatedAtIso || "").localeCompare(a.updatedAtIso || ""));
      onData(records);
    },
    (err) => {
      onError(err.message || "Unable to load workspace module items.");
    },
  );
}

export async function createWorkspaceItem(
  uid: string,
  input: WorkspaceItemInput,
): Promise<string> {
  const title = input.title.trim().slice(0, 180);
  if (!title) throw new Error("Title is required.");
  const docRef = await addDoc(
    itemsCollection(uid),
    stripUndefinedDeep({
      ownerId: uid,
      workspaceId: input.workspaceId,
      moduleId: input.moduleId,
      entryType: input.entryType,
      title,
      content: (input.content ?? "").trim().slice(0, 10000),
      status: input.status ?? "active",
      priority: input.priority ?? null,
      category: (input.category ?? "").trim().slice(0, 48),
      dueDate: input.dueDate ?? null,
      amount: input.amount ?? null,
      entryKind: input.entryKind ?? null,
      progress: input.progress ?? null,
      tags: (input.tags ?? []).slice(0, 12),
      metadata: input.metadata ?? {},
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
  return docRef.id;
}

export async function updateWorkspaceItem(
  uid: string,
  itemId: string,
  updates: Partial<WorkspaceItemInput>,
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.title !== undefined) {
    const title = updates.title.trim().slice(0, 180);
    if (!title) throw new Error("Title cannot be empty.");
    payload.title = title;
  }
  if (updates.content !== undefined) payload.content = updates.content.trim().slice(0, 10000);
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.priority !== undefined) payload.priority = updates.priority;
  if (updates.category !== undefined) payload.category = updates.category.trim().slice(0, 48);
  if (updates.dueDate !== undefined) payload.dueDate = updates.dueDate;
  if (updates.amount !== undefined) payload.amount = updates.amount;
  if (updates.entryKind !== undefined) payload.entryKind = updates.entryKind;
  if (updates.progress !== undefined) payload.progress = updates.progress;
  if (updates.tags !== undefined) payload.tags = updates.tags.slice(0, 12);
  if (updates.metadata !== undefined) payload.metadata = updates.metadata;

  await updateDoc(itemDoc(uid, itemId), stripUndefinedDeep(payload));
}

export async function deleteWorkspaceItem(uid: string, itemId: string): Promise<void> {
  await deleteDoc(itemDoc(uid, itemId));
}

