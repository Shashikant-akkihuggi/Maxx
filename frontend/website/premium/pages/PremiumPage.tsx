import { useCallback, useEffect, useState } from "react";

import type { PremiumPaymentInstructions, PremiumPaymentRecord } from "@max/contracts";
import { Button, Input, Label, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { PremiumBadge } from "@/premium/components/PremiumBadge";
import { usePremium } from "@/premium/hooks/usePremium";
import {
  PREMIUM_CHECKOUT_NOTICE,
  PREMIUM_PURCHASE_OFFER,
  clearPendingOrderId,
  fetchPremiumPaymentStatus,
  fetchRecentPremiumPayments,
  formatPremiumPrice,
  getPendingOrderId,
  isValidUtrFormat,
  startPremiumCheckout,
  submitPaymentUtr,
} from "@/premium/services/premium-payment.service";

export interface PremiumPageProps {
  onBackToDashboard?: () => void;
}

const PREMIUM_FEATURES = [
  "Advanced AI — Deep Productivity Intelligence, Cross-Workspace Intelligence, Intelligent Planning, Predictive Insights, and Personalized AI Strategy",
  "Basic AI Productivity Coach remains free for every authenticated account",
  "Works in every workspace: pre-built, student, professional, developer, entrepreneur, personal and custom",
  "One entitlement per account — never reset by switching, creating, duplicating or archiving workspaces",
];

type CheckoutPhase =
  | "idle"
  | "preparing"
  | "awaiting_utr"
  | "submitting_utr"
  | "pending_admin_verification"
  | "redirecting"
  | "pending"
  | "detected"
  | "verification_pending"
  | "manual_review"
  | "failed"
  | "expired"
  | "cancelled"
  | "error";

const PHASE_MESSAGES: Record<CheckoutPhase, string> = {
  idle: "One-time ₹100 UPI payment. Verified manually against bank records before Premium activates.",
  preparing: "Preparing UPI payment instructions…",
  awaiting_utr: "Complete the ₹100 UPI transfer, then submit your 12-digit UTR below.",
  submitting_utr: "Submitting your UTR for administrator verification…",
  pending_admin_verification:
    "Your UTR has been submitted and is pending manual administrator verification.",
  redirecting: "Redirecting you to secure payment…",
  pending: "Payment pending — complete the checkout, then refresh your status.",
  detected: "Payment detected — verification pending.",
  verification_pending: "Payment Approved — Activating Premium",
  manual_review: "Payment is awaiting manual administrator review.",
  failed: "Payment was rejected or failed — no completed payment was verified.",
  expired: "Payment expired. You can start a new checkout.",
  cancelled: "Payment cancelled.",
  error: "",
};

function phaseFromPaymentStatus(status: string): CheckoutPhase {
  switch (status) {
    case "ACTIVE":
    case "INITIATED":
      return "awaiting_utr";
    case "PENDING_ADMIN_VERIFICATION":
      return "pending_admin_verification";
    case "OBSERVED_SUCCESS":
      return "detected";
    case "RECONCILED":
      return "verification_pending";
    case "MANUAL_REVIEW":
      return "manual_review";
    case "FAILED":
      return "failed";
    case "EXPIRED":
      return "expired";
    case "CANCELLED":
      return "cancelled";
    default:
      return "pending";
  }
}

const BUSY_PHASES: CheckoutPhase[] = ["preparing", "submitting_utr", "redirecting"];
const TERMINAL_PHASES: CheckoutPhase[] = ["failed", "expired", "cancelled"];
const PENDING_REVIEW_PHASES: CheckoutPhase[] = [
  "pending_admin_verification",
  "manual_review",
  "pending",
  "detected",
  "verification_pending",
];

function formatDateLong(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

function formatDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function toQrDataUri(svg: string | null | undefined): string | null {
  if (!svg || !svg.includes("<svg")) return null;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Centralized Premium purchase page — shared by every workspace type.
 *
 * Uses the manual UPI verification flow:
 * 1. Create a server-owned ₹100 MANUAL_UPI order with YouPI-PG payment instructions.
 * 2. Display QR / UPI ID / payment destination.
 * 3. User pays via UPI and submits a 12-digit numeric UTR (`PENDING_ADMIN_VERIFICATION`).
 * 4. An administrator verifies against bank records and activates `users/{uid}/subscription/current`.
 */
export function PremiumPage({ onBackToDashboard }: PremiumPageProps) {
  const { subscription, isPremium, status, refresh: refreshSubscription } = usePremium();
  const [phase, setPhase] = useState<CheckoutPhase>("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const [payment, setPayment] = useState<PremiumPaymentRecord | null>(null);
  const [instructions, setInstructions] = useState<PremiumPaymentInstructions | null>(null);
  const [utrInput, setUtrInput] = useState("");
  const [utrError, setUtrError] = useState<string | null>(null);
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const applyPaymentRecord = useCallback(
    async (record: PremiumPaymentRecord) => {
      setPayment(record);
      if (record.paymentInstructions) {
        setInstructions(record.paymentInstructions);
      }
      setPhase(phaseFromPaymentStatus(record.status));
      if (record.status === "RECONCILED") {
        await refreshSubscription();
      }
    },
    [refreshSubscription],
  );

  useEffect(() => {
    if (isPremium) {
      clearPendingOrderId();
    }
  }, [isPremium]);

  const refreshStatus = useCallback(async () => {
    const orderId = getPendingOrderId();
    setRefreshing(true);
    if (orderId) {
      const record = await fetchPremiumPaymentStatus(orderId);
      if (record) {
        await applyPaymentRecord(record);
        setRefreshing(false);
        setNotice(null);
        return;
      }
    }
    const recent = await fetchRecentPremiumPayments(5);
    const activeOrPending = recent.find(
      (p) =>
        p.status === "RECONCILED" ||
        p.status === "PENDING_ADMIN_VERIFICATION" ||
        p.status === "MANUAL_REVIEW" ||
        p.status === "ACTIVE" ||
        p.status === "INITIATED",
    );
    const candidate = activeOrPending ?? recent[0] ?? null;
    if (candidate) {
      await applyPaymentRecord(candidate);
      setRefreshing(false);
      setNotice(null);
      return;
    }
    if (orderId) {
      await refreshSubscription();
      setNotice("We couldn't refresh your payment status yet. Please try again shortly.");
    }
    setRefreshing(false);
  }, [applyPaymentRecord, refreshSubscription]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && (getPendingOrderId() || !isPremium)) {
        void refreshStatus();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refreshStatus, isPremium]);

  useEffect(() => {
    if (isPremium || !PENDING_REVIEW_PHASES.includes(phase)) return;
    const delayMs = phase === "verification_pending" ? 4000 : 15000;
    const interval = window.setInterval(() => {
      void refreshStatus();
      if (phase === "verification_pending") {
        void refreshSubscription();
      }
    }, delayMs);
    return () => window.clearInterval(interval);
  }, [isPremium, phase, refreshStatus, refreshSubscription]);

  const handleUpgrade = async () => {
    setNotice(null);
    setUtrError(null);
    setUtrInput("");
    setPayment(null);
    setInstructions(null);
    setPhase("preparing");

    const result = await startPremiumCheckout();
    if (result.status === "manual_upi") {
      setInstructions(result.paymentInstructions);
      const record: PremiumPaymentRecord = {
        orderId: result.orderId,
        paymentId: result.paymentId,
        status: result.paymentStatus,
        amountPaise: PREMIUM_PURCHASE_OFFER.amount,
        currency: PREMIUM_PURCHASE_OFFER.currency,
        provider: PREMIUM_PURCHASE_OFFER.provider,
        observedStatus: null,
        settlementStatus: null,
        paymentMethod: "DIRECT_UPI",
        transactionReference: result.transactionReference,
        utrSubmittedAt: result.utrSubmittedAt,
        paymentInstructions: result.paymentInstructions,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        lastWebhookAt: null,
      };
      applyPaymentRecord(record);
      return;
    }
    if (result.status === "redirecting") {
      setNotice(result.message);
      setPhase("redirecting");
      window.location.assign(result.checkoutUrl);
      return;
    }
    if (result.status === "unavailable") {
      setPhase("idle");
      setNotice(PREMIUM_CHECKOUT_NOTICE);
      return;
    }
    setPhase("error");
    setNotice(result.reason);
  };

  const handleSubmitUtr = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!payment?.orderId) return;

    const clean = utrInput.trim();
    if (!isValidUtrFormat(clean)) {
      setUtrError("Enter a valid 12-digit numeric UTR/reference number from your UPI app.");
      return;
    }

    setUtrError(null);
    setNotice(null);
    setPhase("submitting_utr");

    const res = await submitPaymentUtr(payment.orderId, clean);
    if (!res.ok) {
      setPhase("awaiting_utr");
      setUtrError(res.reason);
      return;
    }

    await applyPaymentRecord(res.payment);
    setUtrInput("");
  };

  const handleCopyVpa = async () => {
    if (!activeInstructions?.payeeVpa) return;
    try {
      await navigator.clipboard.writeText(activeInstructions.payeeVpa);
      setCopiedVpa(true);
      setTimeout(() => setCopiedVpa(false), 2000);
    } catch {
      /* ignore clipboard denial */
    }
  };

  const handleRetry = () => {
    clearPendingOrderId();
    setPayment(null);
    setInstructions(null);
    setUtrInput("");
    setUtrError(null);
    setNotice(null);
    setPhase("idle");
  };

  const activeInstructions = payment?.paymentInstructions ?? instructions;
  const qrDataUri = toQrDataUri(activeInstructions?.qrSvg);
  const activatedOn = formatDateLong(subscription?.activatedAt);
  const utrSubmittedAt = formatDateTime(payment?.utrSubmittedAt);
  const reviewedAt = formatDateTime(payment?.reviewedAt);
  const updatedAt = formatDateTime(payment?.updatedAt ?? payment?.lastWebhookAt);
  const isBusy = BUSY_PHASES.includes(phase);
  const hasOpenOrder =
    !isPremium &&
    payment !== null &&
    (phase === "awaiting_utr" ||
      phase === "submitting_utr" ||
      PENDING_REVIEW_PHASES.includes(phase));
  const phaseMessage = phase === "error" ? notice : PHASE_MESSAGES[phase];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">MAX Premium</h1>
          {isPremium && <PremiumBadge />}
        </div>
        {onBackToDashboard && (
          <Button type="button" variant="outline" size="sm" onClick={onBackToDashboard}>
            Back to dashboard
          </Button>
        )}
      </div>

      {status === "loading" ? (
        <div className="rounded-2xl border border-border bg-card p-8">
          <SpeederLoader variant="section" label="Checking your Premium status…" />
        </div>
      ) : (
        <>
          <section className="rounded-2xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Your plan
                </div>
                <div className="mt-1 text-lg font-semibold text-foreground">
                  {isPremium
                    ? "MAX Premium Active — Lifetime Access"
                    : payment?.status === "RECONCILED"
                      ? "Payment Approved — Activating Premium"
                      : "Free"}
                </div>
              </div>
              <span
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium",
                  isPremium
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border bg-background-secondary text-muted-foreground",
                )}
              >
                {isPremium ? "Active" : payment?.status === "RECONCILED" ? "Activating" : "Not active"}
              </span>
            </div>

            {status === "error" && !isPremium && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background-secondary px-3 py-2 text-xs text-muted-foreground">
                <span>Could not sync latest subscription status from server.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void refreshSubscription()}
                >
                  Retry status check
                </Button>
              </div>
            )}

            {isPremium && (
              <dl className="mt-4 grid gap-2 text-xs text-muted-foreground sm:grid-cols-4">
                {activatedOn && (
                  <div>
                    <dt className="font-medium text-foreground">Activated</dt>
                    <dd>{activatedOn}</dd>
                  </div>
                )}
                {subscription?.orderId && (
                  <div>
                    <dt className="font-medium text-foreground">Order</dt>
                    <dd className="truncate font-mono">{subscription.orderId}</dd>
                  </div>
                )}
                {subscription?.transactionReference && (
                  <div>
                    <dt className="font-medium text-foreground">Verified UTR</dt>
                    <dd className="font-mono">{subscription.transactionReference}</dd>
                  </div>
                )}
                <div>
                  <dt className="font-medium text-foreground">Type</dt>
                  <dd>One-time lifetime</dd>
                </div>
              </dl>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-3xl font-semibold text-foreground">
                {formatPremiumPrice(PREMIUM_PURCHASE_OFFER)}
              </span>
              <span className="text-sm text-muted-foreground">one-time · lifetime access</span>
            </div>

            <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
              {PREMIUM_FEATURES.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-1 text-primary">
                    ●
                  </span>
                  <span>{feature}</span>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex flex-col gap-4">
              {!isPremium && !hasOpenOrder && (
                <Button
                  type="button"
                  size="lg"
                  disabled={isBusy}
                  onClick={() => void handleUpgrade()}
                  className="w-full sm:w-auto sm:self-start"
                >
                  {isBusy ? (
                    <SpeederLoader variant="inline" showLabel label={PHASE_MESSAGES[phase]} />
                  ) : (
                    `Upgrade for ${formatPremiumPrice(PREMIUM_PURCHASE_OFFER)}`
                  )}
                </Button>
              )}

              {isPremium && (
                <Button
                  type="button"
                  size="lg"
                  disabled
                  className="w-full sm:w-auto sm:self-start"
                >
                  You&apos;re on Premium
                </Button>
              )}

              {phaseMessage && (
                <p
                  className={cn(
                    "text-xs",
                    phase === "error" || phase === "failed"
                      ? "text-destructive"
                      : "text-muted-foreground",
                  )}
                >
                  {phaseMessage}
                </p>
              )}

              {/* Step 1: Payment Instructions + UTR submission form */}
              {!isPremium &&
                (phase === "awaiting_utr" || phase === "submitting_utr") &&
                payment && (
                  <div className="rounded-xl border border-border bg-background-secondary p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          Pay {formatPremiumPrice(PREMIUM_PURCHASE_OFFER)} via UPI
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Order <span className="font-mono">{payment.orderId}</span> · Manual
                          verification against bank records
                        </p>
                      </div>
                      <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                        Awaiting UTR
                      </span>
                    </div>

                    {activeInstructions && (
                      <div className="grid gap-4 sm:grid-cols-[auto_1fr] items-start">
                        {qrDataUri && (
                          <div className="inline-flex flex-col items-center rounded-xl border border-border bg-white p-3">
                            <img
                              src={qrDataUri}
                              alt="UPI QR code for ₹100 payment"
                              className="h-44 w-44"
                            />
                            <span className="mt-1.5 text-[11px] font-medium text-neutral-700">
                              Scan with any UPI app
                            </span>
                          </div>
                        )}

                        <div className="space-y-3 text-xs">
                          <div className="rounded-lg border border-border bg-card p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">Payee Name</span>
                              <span className="font-medium text-foreground">
                                {activeInstructions.payeeName}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">UPI ID</span>
                              <div className="flex items-center gap-2">
                                <code
                                  data-testid="upi-payee-vpa"
                                  className="rounded bg-background-secondary px-1.5 py-0.5 font-mono text-foreground"
                                >
                                  {activeInstructions.payeeVpa}
                                </code>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => void handleCopyVpa()}
                                >
                                  {copiedVpa ? "Copied" : "Copy UPI ID"}
                                </Button>
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">Fixed Amount</span>
                              <span className="font-semibold text-foreground">
                                ₹{activeInstructions.amount} {activeInstructions.currency} (One-time lifetime)
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">Payment Reference</span>
                              <code className="truncate rounded bg-background-secondary px-1.5 py-0.5 font-mono text-foreground">
                                {payment.orderId}
                              </code>
                            </div>
                          </div>

                          {activeInstructions.upiUri && (
                            <div className="flex flex-wrap items-center gap-2">
                              <a
                                href={activeInstructions.upiUri}
                                className="inline-flex items-center justify-center rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition-colors"
                              >
                                Open in compatible UPI app
                              </a>
                              <span className="text-[11px] text-muted-foreground">
                                Works with Google Pay, PhonePe, Paytm, BHIM &amp; bank UPI apps
                              </span>
                            </div>
                          )}

                          <div className="rounded-lg border border-border bg-card/60 p-3 space-y-1.5 text-[11px] leading-relaxed text-muted-foreground">
                            <p className="font-medium text-foreground">
                              How to pay with Google Pay, PhonePe, Paytm, or another UPI app:
                            </p>
                            <ol className="list-decimal space-y-1 pl-4">
                              <li>
                                Scan the QR code above or copy UPI ID{" "}
                                <span className="font-mono text-foreground">
                                  {activeInstructions.payeeVpa}
                                </span>{" "}
                                to pay exact ₹{activeInstructions.amount}.
                              </li>
                              <li>
                                In your UPI receipt, locate the 12-digit UTR / UPI reference number
                                (shown as <strong>UPI Transaction ID</strong> in Google Pay or{" "}
                                <strong>UTR / UPI Ref No.</strong> in PhonePe &amp; Paytm).
                              </li>
                              <li>
                                Submit that 12-digit UTR below. Displaying the QR or opening a UPI
                                app does not confirm payment — an administrator verifies your UTR
                                against the receiving bank statement before activating Premium.
                              </li>
                            </ol>
                          </div>
                        </div>
                      </div>
                    )}

                    <form onSubmit={(e) => void handleSubmitUtr(e)} className="space-y-2.5 pt-2 border-t border-border">
                      <Label htmlFor="max-utr-input" className="text-xs font-medium text-foreground">
                        12-digit UTR / Reference Number
                      </Label>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <Input
                          id="max-utr-input"
                          type="text"
                          inputMode="numeric"
                          pattern="\d{12}"
                          maxLength={12}
                          autoComplete="off"
                          placeholder="Enter 12-digit UTR (e.g. 412345678901)"
                          value={utrInput}
                          onChange={(e) => {
                            setUtrInput(e.target.value.replace(/\D/g, "").slice(0, 12));
                            if (utrError) setUtrError(null);
                          }}
                          disabled={phase === "submitting_utr"}
                          className="font-mono sm:max-w-xs"
                        />
                        <Button
                          type="submit"
                          disabled={phase === "submitting_utr" || !isValidUtrFormat(utrInput)}
                        >
                          {phase === "submitting_utr" ? (
                            <SpeederLoader variant="inline" showLabel label="Submitting…" />
                          ) : (
                            "Submit UTR"
                          )}
                        </Button>
                      </div>
                      {utrError && <p className="text-xs text-destructive">{utrError}</p>}
                    </form>
                  </div>
                )}

              {/* Step 2: Pending administrator verification OR Approved activation sync */}
              {!isPremium && PENDING_REVIEW_PHASES.includes(phase) && payment && (
                <div className="rounded-xl border border-border bg-background-secondary p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {payment.status === "RECONCILED"
                        ? "Payment Approved — Activating Premium"
                        : "Pending Administrator Verification"}
                    </span>
                    <span className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                      {payment.status.replace(/_/g, " ")}
                    </span>
                  </div>

                  <dl className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                    <div>
                      <dt className="font-medium text-foreground">Order ID</dt>
                      <dd className="truncate font-mono">{payment.orderId}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-foreground">Amount</dt>
                      <dd>{formatPremiumPrice({ ...PREMIUM_PURCHASE_OFFER, amount: payment.amountPaise })}</dd>
                    </div>
                    {payment.transactionReference && (
                      <div>
                        <dt className="font-medium text-foreground">Submitted UTR</dt>
                        <dd className="font-mono">{payment.transactionReference}</dd>
                      </div>
                    )}
                    {(utrSubmittedAt || updatedAt) && (
                      <div>
                        <dt className="font-medium text-foreground">Submitted</dt>
                        <dd>{utrSubmittedAt ?? updatedAt}</dd>
                      </div>
                    )}
                  </dl>

                  <p className="text-xs text-muted-foreground">
                    {payment.status === "RECONCILED"
                      ? "Your ₹100 payment has been verified and approved. Syncing your lifetime MAX Premium entitlement across all workspaces…"
                      : "An administrator will cross-check your UTR against our bank statement. Premium activates automatically across all your workspaces once approved."}
                  </p>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={refreshing}
                    onClick={() => void refreshStatus()}
                  >
                    {refreshing ? (
                      <SpeederLoader variant="inline" showLabel label="Syncing…" />
                    ) : payment.status === "RECONCILED" ? (
                      "Sync Premium status"
                    ) : (
                      "Refresh status"
                    )}
                  </Button>
                </div>
              )}

              {/* Step 3: Rejected / Terminal state */}
              {!isPremium && TERMINAL_PHASES.includes(phase) && payment && (
                <div className="rounded-xl border border-destructive/40 bg-background-secondary p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {payment.rejectionReason ? "Payment Verification Rejected" : "Payment Not Completed"}
                    </span>
                    <span className="rounded-full border border-destructive/40 px-2.5 py-0.5 text-[11px] font-medium text-destructive">
                      {payment.status}
                    </span>
                  </div>

                  {payment.rejectionReason && (
                    <p className="rounded-lg border border-border bg-card p-2.5 text-xs text-foreground">
                      <span className="font-medium">Reason: </span>
                      {payment.rejectionReason}
                    </p>
                  )}

                  <dl className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
                    <div>
                      <dt className="font-medium text-foreground">Order ID</dt>
                      <dd className="truncate font-mono">{payment.orderId}</dd>
                    </div>
                    {payment.transactionReference && (
                      <div>
                        <dt className="font-medium text-foreground">UTR</dt>
                        <dd className="font-mono">{payment.transactionReference}</dd>
                      </div>
                    )}
                    {(reviewedAt || updatedAt) && (
                      <div>
                        <dt className="font-medium text-foreground">Updated</dt>
                        <dd>{reviewedAt ?? updatedAt}</dd>
                      </div>
                    )}
                  </dl>

                  <p className="text-xs leading-relaxed text-muted-foreground">
                    If you already completed a ₹100 transfer and believe this rejection is a
                    mistake, contact the MAX administrator with your Order ID and 12-digit UTR.
                    Otherwise, verify your UPI receipt and start a new valid ₹100 payment below.
                  </p>

                  <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
                    Start new ₹100 payment
                  </Button>
                </div>
              )}

              <p className="text-xs text-muted-foreground">
                Payments are verified by the MAX backend against bank records. Premium stays off
                until a payment is approved.
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
