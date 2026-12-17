import type {
  PremiumPaymentInstructions,
  PremiumPaymentOrderResponse,
  PremiumPaymentRecord,
  PremiumPaymentStatus,
} from "@max/contracts";
import {
  PREMIUM_PRICE_AMOUNT,
  PREMIUM_PRICE_CURRENCY,
  PREMIUM_PROVIDER,
  assertValidPremiumAmount,
  paiseToRupees,
} from "@max/types";

import { getFirebaseAuth } from "@/lib/firebase";

/**
 * Centralized Premium purchase service — the single place a Premium checkout is
 * initiated from, shared by every workspace type.
 *
 * Checkout is routed through the trusted MAX backend, which alone talks to YouPI-PG
 * and owns the payment record. The browser never sees merchant credentials or the
 * webhook secret, never chooses the amount, and never activates Premium: it only
 * receives a backend-generated ``checkoutUrl`` and reads its own verified payment
 * status back from the backend. The entitlement arrives separately via the
 * Firestore subscription listener once a verified settlement is activated.
 */

export interface PremiumPurchaseOffer {
  provider: typeof PREMIUM_PROVIDER;
  /** Amount in the currency's minor unit (paise). 10000 paise = ₹100. */
  amount: number;
  currency: string;
  purchaseType: "one_time";
}

export const PREMIUM_PURCHASE_OFFER: PremiumPurchaseOffer = {
  provider: PREMIUM_PROVIDER,
  amount: PREMIUM_PRICE_AMOUNT,
  currency: PREMIUM_PRICE_CURRENCY,
  purchaseType: "one_time",
};

export const PREMIUM_CHECKOUT_NOTICE =
  "Premium checkout isn't enabled on this deployment yet. Your plan stays unchanged.";

/** Outcome of starting a checkout. The browser only ever learns safe values. */
export type PremiumCheckoutStartResult =
  | {
      status: "redirecting";
      orderId: string;
      paymentId: string | null;
      checkoutUrl: string;
      message: string;
    }
  | {
      status: "manual_upi";
      orderId: string;
      paymentId: string | null;
      checkoutUrl: string | null;
      paymentInstructions: PremiumPaymentInstructions;
      paymentStatus: PremiumPaymentStatus;
      transactionReference: string | null;
      utrSubmittedAt: string | null;
      message: string;
    }
  | { status: "unavailable"; reason: string }
  | { status: "error"; reason: string };

const UTR_REGEX = /^\d{12}$/;

/** Validate strict 12-digit numeric UPI UTR format before submission. */
export function isValidUtrFormat(raw: string): boolean {
  return UTR_REGEX.test(raw.trim());
}

const PENDING_ORDER_ID_KEY = "max.premium.pendingOrderId";
const IDEMPOTENCY_KEY_KEY = "max.premium.idempotencyKey";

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

function readDetailCode(body: Record<string, unknown> | null): string | null {
  const detail = body?.detail;
  if (detail && typeof detail === "object" && "code" in detail) {
    const code = (detail as { code?: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}

function readDetailMessage(body: Record<string, unknown> | null): string | null {
  const detail = body?.detail;
  if (detail && typeof detail === "object" && "message" in detail) {
    const message = (detail as { message?: unknown }).message;
    return typeof message === "string" && message.trim() ? message : null;
  }
  return null;
}

/** A fresh idempotency key, reused across retries until an order is created. */
function currentIdempotencyKey(): string {
  try {
    const existing = window.localStorage.getItem(IDEMPOTENCY_KEY_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `idem_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    window.localStorage.setItem(IDEMPOTENCY_KEY_KEY, generated);
    return generated;
  } catch {
    return `idem_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  }
}

function clearIdempotencyKey(): void {
  try {
    window.localStorage.removeItem(IDEMPOTENCY_KEY_KEY);
  } catch {
    /* ignore storage errors */
  }
}

/** Remember the in-flight order so a returning user can be shown its status. */
export function savePendingOrderId(orderId: string): void {
  try {
    window.localStorage.setItem(PENDING_ORDER_ID_KEY, orderId);
  } catch {
    /* ignore storage errors */
  }
}

export function getPendingOrderId(): string | null {
  try {
    return window.localStorage.getItem(PENDING_ORDER_ID_KEY);
  } catch {
    return null;
  }
}

export function clearPendingOrderId(): void {
  try {
    window.localStorage.removeItem(PENDING_ORDER_ID_KEY);
  } catch {
    /* ignore storage errors */
  }
}

/** Begin the centralized Premium checkout via the trusted backend. */
export async function startPremiumCheckout(): Promise<PremiumCheckoutStartResult> {
  const idToken = await getCurrentUserIdToken();
  if (!idToken) {
    return { status: "error", reason: "Please sign in to upgrade to Premium." };
  }

  let response: Response;
  try {
    response = await fetch(`${getBackendBaseUrl()}/premium/payments/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
        "Idempotency-Key": currentIdempotencyKey(),
      },
    });
  } catch {
    return {
      status: "error",
      reason: "Could not reach the MAX payment service. Please check your connection and retry.",
    };
  }

  const body = await safeJson(response);
  const code = readDetailCode(body);

  if (response.status === 503 && code === "PAYMENT_INTEGRATION_DISABLED") {
    return { status: "unavailable", reason: PREMIUM_CHECKOUT_NOTICE };
  }
  if (!response.ok) {
    return {
      status: "error",
      reason: readDetailMessage(body) ?? "We could not start checkout. Please try again.",
    };
  }

  const order = body as unknown as PremiumPaymentOrderResponse | null;
  if (!order?.orderId) {
    return { status: "error", reason: "The payment service returned an unexpected response." };
  }

  clearIdempotencyKey();
  savePendingOrderId(order.orderId);

  if (order.paymentInstructions?.payeeVpa) {
    return {
      status: "manual_upi",
      orderId: order.orderId,
      paymentId: order.paymentId,
      checkoutUrl: order.checkoutUrl,
      paymentInstructions: order.paymentInstructions,
      paymentStatus: order.status,
      transactionReference: order.transactionReference ?? null,
      utrSubmittedAt: order.utrSubmittedAt ?? null,
      message: order.message,
    };
  }

  if (!order.checkoutUrl) {
    return { status: "error", reason: "The payment service returned an unexpected response." };
  }
  return {
    status: "redirecting",
    orderId: order.orderId,
    paymentId: order.paymentId,
    checkoutUrl: order.checkoutUrl,
    message: order.message,
  };
}

export type SubmitUtrResult =
  | { ok: true; payment: PremiumPaymentRecord }
  | { ok: false; code: string | null; reason: string };

/** Submit a user-entered 12-digit UTR for an existing manual UPI payment order. */
export async function submitPaymentUtr(
  orderId: string,
  utr: string,
): Promise<SubmitUtrResult> {
  const cleanUtr = utr.trim();
  if (!isValidUtrFormat(cleanUtr)) {
    return {
      ok: false,
      code: "INVALID_UTR",
      reason: "Enter a valid 12-digit numeric UTR number.",
    };
  }

  const idToken = await getCurrentUserIdToken();
  if (!idToken) {
    return { ok: false, code: "UNAUTHENTICATED", reason: "Please sign in to submit your UTR." };
  }

  let response: Response;
  try {
    response = await fetch(
      `${getBackendBaseUrl()}/premium/payments/orders/${encodeURIComponent(orderId)}/utr`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ utr: cleanUtr }),
      },
    );
  } catch {
    return {
      ok: false,
      code: "NETWORK_ERROR",
      reason: "Could not reach the MAX payment service. Please retry.",
    };
  }

  const body = await safeJson(response);
  if (!response.ok) {
    return {
      ok: false,
      code: readDetailCode(body),
      reason: readDetailMessage(body) ?? "Could not submit your UTR. Please check and retry.",
    };
  }

  const payment = body?.payment;
  if (!payment || typeof payment !== "object") {
    return {
      ok: false,
      code: "INVALID_RESPONSE",
      reason: "Unexpected response from payment verification service.",
    };
  }
  savePendingOrderId(orderId);
  return { ok: true, payment: payment as PremiumPaymentRecord };
}

/** Fetch the authenticated user's recent payment orders from the MAX backend. */
export async function fetchRecentPremiumPayments(
  limit = 5,
): Promise<PremiumPaymentRecord[]> {
  const idToken = await getCurrentUserIdToken();
  if (!idToken) return [];

  let response: Response;
  try {
    response = await fetch(
      `${getBackendBaseUrl()}/premium/payments?limit=${encodeURIComponent(String(limit))}`,
      { headers: { Authorization: `Bearer ${idToken}` } },
    );
  } catch {
    return [];
  }
  if (!response.ok) return [];

  const body = await safeJson(response);
  const items = body?.payments;
  return Array.isArray(items) ? (items as PremiumPaymentRecord[]) : [];
}

/** Read the caller's own verified payment status from the MAX backend. */
export async function fetchPremiumPaymentStatus(
  orderId: string,
): Promise<PremiumPaymentRecord | null> {
  const idToken = await getCurrentUserIdToken();
  if (!idToken) return null;

  let response: Response;
  try {
    response = await fetch(
      `${getBackendBaseUrl()}/premium/payments/${encodeURIComponent(orderId)}`,
      { headers: { Authorization: `Bearer ${idToken}` } },
    );
  } catch {
    return null;
  }
  if (!response.ok) return null;

  const body = await safeJson(response);
  const payment = body?.payment;
  return payment && typeof payment === "object" ? (payment as PremiumPaymentRecord) : null;
}

/** Whether a payment status is still in flight (safe to keep refreshing). */
export function isPendingPaymentStatus(status: string): boolean {
  return (
    status === "INITIATED" ||
    status === "ACTIVE" ||
    status === "PENDING_ADMIN_VERIFICATION" ||
    status === "MANUAL_REVIEW" ||
    status === "OBSERVED_SUCCESS"
  );
}

/** Whether a status is terminal and will not change without a new order. */
export function isTerminalPaymentStatus(status: string): boolean {
  return (
    status === "RECONCILED" ||
    status === "FAILED" ||
    status === "EXPIRED" ||
    status === "CANCELLED"
  );
}

/**
 * Format the one-time Premium price in the configured currency (e.g. ₹100).
 *
 * The offer amount is stored in minor units (paise); it is converted to major
 * units (rupees) before formatting. Invalid amounts are rejected so a wrong
 * value can never be displayed.
 */
export function formatPremiumPrice(offer: PremiumPurchaseOffer = PREMIUM_PURCHASE_OFFER): string {
  assertValidPremiumAmount(offer.amount);
  const amountInRupees = paiseToRupees(offer.amount);
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: offer.currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amountInRupees);
  } catch {
    return `${offer.currency} ${amountInRupees.toLocaleString("en-IN")}`;
  }
}
