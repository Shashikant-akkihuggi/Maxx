import type {
  AdminAccessResponse,
  AdminAuditListResponse,
  AdminAuditRecord,
  AdminPaymentDecisionResponse,
  AdminPaymentListResponse,
  AdminPaymentReviewItem,
  AdminPaymentSummaryCounts,
} from "@max/contracts";

import { getFirebaseAuth } from "@/lib/firebase";

function getBackendBaseUrl(): string {
  const raw = import.meta.env.VITE_API_BASE_URL;
  return typeof raw === "string" && raw.trim().length > 0
    ? raw.trim().replace(/\/+$/, "")
    : "http://localhost:8000";
}

async function getCurrentUserIdToken(): Promise<string | null> {
  const user = getFirebaseAuth().currentUser;
  if (!user) return null;
  return user.getIdToken();
}

async function safeJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readErrorMessage(body: Record<string, unknown> | null, fallback: string): string {
  const detail = body?.detail;
  if (detail && typeof detail === "object" && "message" in detail) {
    const msg = (detail as { message?: unknown }).message;
    if (typeof msg === "string" && msg.trim()) return msg;
  }
  return fallback;
}

/** Check with the backend whether the current signed-in user holds admin access. */
export async function checkAdminAccess(): Promise<boolean> {
  const idToken = await getCurrentUserIdToken();
  if (!idToken) return false;
  try {
    const res = await fetch(`${getBackendBaseUrl()}/premium/admin/access`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return false;
    const data = (await safeJson(res)) as AdminAccessResponse | null;
    return data?.isAdmin === true;
  } catch {
    return false;
  }
}

/** Fetch manual UPI payment orders and summary counts for administrator review. */
export async function fetchAdminPayments(
  statusFilter?: string,
): Promise<
  | {
      ok: true;
      payments: AdminPaymentReviewItem[];
      counts?: AdminPaymentSummaryCounts;
    }
  | { ok: false; error: string }
> {
  const idToken = await getCurrentUserIdToken();
  if (!idToken) return { ok: false, error: "Sign in with an administrator account." };

  const query = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
  try {
    const res = await fetch(`${getBackendBaseUrl()}/premium/admin/payments${query}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const body = await safeJson(res);
    if (!res.ok) {
      return { ok: false, error: readErrorMessage(body, "Unable to load payment reviews.") };
    }
    const parsed = body as AdminPaymentListResponse | null;
    return {
      ok: true,
      payments: Array.isArray(parsed?.payments) ? parsed.payments : [],
      counts: parsed?.counts,
    };
  } catch {
    return { ok: false, error: "Could not reach MAX admin payment service." };
  }
}

/** Fetch permanent server-side verification audit entries from `premium-admin-audit`. */
export async function fetchAdminAuditRecords(
  limit = 100,
): Promise<{ ok: true; audit: AdminAuditRecord[] } | { ok: false; error: string }> {
  const idToken = await getCurrentUserIdToken();
  if (!idToken) return { ok: false, error: "Sign in with an administrator account." };

  try {
    const res = await fetch(
      `${getBackendBaseUrl()}/premium/admin/audit?limit=${encodeURIComponent(String(limit))}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
      },
    );
    const body = await safeJson(res);
    if (!res.ok) {
      return { ok: false, error: readErrorMessage(body, "Unable to load verification history.") };
    }
    const parsed = body as AdminAuditListResponse | null;
    return { ok: true, audit: Array.isArray(parsed?.audit) ? parsed.audit : [] };
  } catch {
    return { ok: false, error: "Could not reach MAX admin audit service." };
  }
}

/** Approve a pending manual payment after verifying the UTR against bank records. */
export async function approveAdminPayment(
  uid: string,
  orderId: string,
  notes?: string,
): Promise<{ ok: true; data: AdminPaymentDecisionResponse } | { ok: false; error: string }> {
  const idToken = await getCurrentUserIdToken();
  if (!idToken) return { ok: false, error: "Sign in with an administrator account." };

  try {
    const res = await fetch(
      `${getBackendBaseUrl()}/premium/admin/payments/${encodeURIComponent(uid)}/${encodeURIComponent(orderId)}/approve`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ notes: notes?.trim() || undefined }),
      },
    );
    const body = await safeJson(res);
    if (!res.ok) {
      return { ok: false, error: readErrorMessage(body, "Could not approve payment.") };
    }
    return { ok: true, data: body as unknown as AdminPaymentDecisionResponse };
  } catch {
    return { ok: false, error: "Could not reach MAX admin payment service." };
  }
}

/** Reject a pending payment claim with an explicit reason. */
export async function rejectAdminPayment(
  uid: string,
  orderId: string,
  reason: string,
): Promise<{ ok: true; data: AdminPaymentDecisionResponse } | { ok: false; error: string }> {
  const idToken = await getCurrentUserIdToken();
  if (!idToken) return { ok: false, error: "Sign in with an administrator account." };

  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { ok: false, error: "Please enter a rejection reason." };
  }

  try {
    const res = await fetch(
      `${getBackendBaseUrl()}/premium/admin/payments/${encodeURIComponent(uid)}/${encodeURIComponent(orderId)}/reject`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ reason: cleanReason }),
      },
    );
    const body = await safeJson(res);
    if (!res.ok) {
      return { ok: false, error: readErrorMessage(body, "Could not reject payment.") };
    }
    return { ok: true, data: body as unknown as AdminPaymentDecisionResponse };
  } catch {
    return { ok: false, error: "Could not reach MAX admin payment service." };
  }
}

