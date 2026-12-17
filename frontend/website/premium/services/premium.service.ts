import { FREE_SUBSCRIPTION, isPremiumActive, type UserSubscription } from "@max/types";
import { doc, getDoc, onSnapshot } from "firebase/firestore";

import { getFirebaseDb } from "@/lib/firebase";

const USERS_COLLECTION = "users";
const SUBSCRIPTION_SUBCOLLECTION = "subscription";
const CURRENT_SUBSCRIPTION_DOC_ID = "current";

/**
 * Read-only client access to the user-level Premium entitlement at
 * `users/{uid}/subscription/current`.
 *
 * The document is keyed by the Firebase UID — never a workspace ID — so it is the
 * same record regardless of which workspace is active or which device is used.
 * Firestore rules make it read-only for the owning user; only trusted backend
 * logic (see `backend/services/premium_service.py`) can write it.
 */

function subscriptionRef(uid: string) {
  const db = getFirebaseDb();
  return doc(db, USERS_COLLECTION, uid, SUBSCRIPTION_SUBCOLLECTION, CURRENT_SUBSCRIPTION_DOC_ID);
}

function asOptionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  const toDate = (value as { toDate?: () => Date }).toDate;
  if (typeof toDate === "function") {
    try {
      return toDate.call(value).toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

/** Coerce a raw Firestore document into the canonical entitlement shape. */
export function mapSubscriptionData(
  data: Record<string, unknown> | null | undefined,
): UserSubscription {
  if (!data) return { ...FREE_SUBSCRIPTION };

  const plan = data.plan === "premium" ? "premium" : "free";
  const status =
    data.status === "pending" ||
    data.status === "active" ||
    data.status === "refunded" ||
    data.status === "revoked"
      ? data.status
      : "expired";

  return {
    plan,
    status,
    purchaseType: FREE_SUBSCRIPTION.purchaseType,
    amount: typeof data.amount === "number" ? data.amount : FREE_SUBSCRIPTION.amount,
    currency:
      typeof data.currency === "string" && data.currency
        ? data.currency
        : FREE_SUBSCRIPTION.currency,
    provider: FREE_SUBSCRIPTION.provider,
    orderId: asOptionalText(data.orderId),
    transactionReference: asOptionalText(data.transactionReference),
    activatedAt: toIso(data.activatedAt),
    updatedAt: toIso(data.updatedAt),
  };
}

/** One-shot authoritative read of the entitlement. */
export async function getPremiumSubscriptionOnce(uid: string): Promise<UserSubscription> {
  const snapshot = await getDoc(subscriptionRef(uid));
  return snapshot.exists()
    ? mapSubscriptionData(snapshot.data() as Record<string, unknown>)
    : { ...FREE_SUBSCRIPTION };
}

/**
 * Real-time entitlement listener scoped to the signed-in Firebase user.
 * Fires across devices because the document lives at the user-level path.
 */
export function subscribeToUserSubscription(
  uid: string,
  onNext: (subscription: UserSubscription) => void,
  onError: (message: string) => void,
): () => void {
  return onSnapshot(
    subscriptionRef(uid),
    (snapshot) => {
      onNext(
        snapshot.exists()
          ? mapSubscriptionData(snapshot.data() as Record<string, unknown>)
          : { ...FREE_SUBSCRIPTION },
      );
    },
    (error) => {
      onError(error.message);
    },
  );
}

/** True only for an active paid plan. */
export function isSubscriptionPremium(subscription: UserSubscription | null): boolean {
  return isPremiumActive(subscription);
}
