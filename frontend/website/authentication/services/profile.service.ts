import type { WorkspaceKind } from "@max/types";
import type { User } from "firebase/auth";
import { doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import type { Timestamp } from "firebase/firestore";

import { getFirebaseDb } from "@/lib/firebase";

import type { UserProfile } from "@/authentication/types/auth.types";

const USERS_COLLECTION = "users";

function extractProviderIds(user: User): string[] {
  const ids = user.providerData
    .map((entry) => entry.providerId)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
  return Array.from(new Set(ids));
}

function parseWorkspaceKind(value: unknown): WorkspaceKind | null {
  return value === "custom" || value === "prebuilt" ? value : null;
}

function mapSnapshotToProfile(uid: string, data: Record<string, unknown>): UserProfile {
  return {
    uid: typeof data.uid === "string" ? data.uid : uid,
    displayName: typeof data.displayName === "string" ? data.displayName : null,
    email: typeof data.email === "string" ? data.email : null,
    photoURL: typeof data.photoURL === "string" ? data.photoURL : null,
    providerIds: Array.isArray(data.providerIds)
      ? data.providerIds.filter((item): item is string => typeof item === "string")
      : [],
    onboardingCompleted: data.onboardingCompleted === true,
    selectedWorkspaceType: parseWorkspaceKind(data.selectedWorkspaceType),
    activeWorkspaceId:
      typeof data.activeWorkspaceId === "string" && data.activeWorkspaceId.trim().length > 0
        ? data.activeWorkspaceId
        : null,
    completedAt: (data.completedAt as Timestamp | undefined) ?? null,
    createdAt: (data.createdAt as Timestamp | undefined) ?? null,
    updatedAt: (data.updatedAt as Timestamp | undefined) ?? null,
  };
}

/**
 * Fetches an existing user profile from `users/{uid}` without mutating it.
 * Returns `null` when the profile document has not been created yet.
 */
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const db = getFirebaseDb();
  const profileRef = doc(db, USERS_COLLECTION, uid);
  const snapshot = await getDoc(profileRef);
  if (!snapshot.exists()) return null;
  return mapSnapshotToProfile(uid, snapshot.data() as Record<string, unknown>);
}

/**
 * Creates the initial `users/{uid}` profile on registration or first Google sign-in.
 * Uses a Firestore transaction so existing profiles are never overwritten on
 * subsequent logins and concurrent calls cannot create duplicate writes.
 */
export async function ensureUserProfile(
  user: User,
  overrides?: { displayName?: string | null },
): Promise<UserProfile> {
  const db = getFirebaseDb();
  const profileRef = doc(db, USERS_COLLECTION, user.uid);

  return runTransaction(db, async (transaction) => {
    const existing = await transaction.get(profileRef);
    if (existing.exists()) {
      return mapSnapshotToProfile(user.uid, existing.data() as Record<string, unknown>);
    }

    const resolvedName = overrides?.displayName?.trim() || user.displayName || null;
    const providerIds = extractProviderIds(user);

    const newProfilePayload = {
      uid: user.uid,
      displayName: resolvedName,
      email: user.email ?? null,
      photoURL: user.photoURL ?? null,
      providerIds,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    transaction.set(profileRef, newProfilePayload);

    return {
      uid: user.uid,
      displayName: resolvedName,
      email: user.email ?? null,
      photoURL: user.photoURL ?? null,
      providerIds,
      onboardingCompleted: false,
      selectedWorkspaceType: null,
      activeWorkspaceId: null,
      completedAt: null,
      createdAt: null,
      updatedAt: null,
    };
  });
}

