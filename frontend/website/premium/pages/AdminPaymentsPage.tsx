import { useCallback, useEffect, useState } from "react";

import type { AdminPaymentReviewItem } from "@max/contracts";
import { Button, Input, LoadingState, cn } from "@max/ui";

import { PREMIUM_PURCHASE_OFFER, formatPremiumPrice } from "@/premium/services/premium-payment.service";
import {
  approveAdminPayment,
  fetchAdminPayments,
  rejectAdminPayment,
} from "@/premium/services/admin-payments.service";

export interface AdminPaymentsPageProps {
  onBackToDashboard?: () => void;
}

type StatusFilter = "PENDING_ADMIN_VERIFICATION" | "ALL" | "RECONCILED" | "FAILED";

const FILTER_TABS: Array<{ id: StatusFilter; label: string }> = [
  { id: "PENDING_ADMIN_VERIFICATION", label: "Pending Verification" },
  { id: "ALL", label: "All Orders" },
  { id: "RECONCILED", label: "Approved" },
  { id: "FAILED", label: "Rejected" },
];

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Authenticated administrator payment-review workspace.
 *
 * Only rendered for users verified as administrators by `GET /premium/admin/access`,
 * and every action is independently authorized server-side via `require_admin_user`.
 */
export function AdminPaymentsPage({ onBackToDashboard }: AdminPaymentsPageProps) {
  const [filter, setFilter] = useState<StatusFilter>("PENDING_ADMIN_VERIFICATION");
  const [payments, setPayments] = useState<AdminPaymentReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyOrderKey, setBusyOrderKey] = useState<string | null>(null);
  const [notesByOrder, setNotesByOrder] = useState<Record<string, string>>({});
  const [rejectReasonByOrder, setRejectReasonByOrder] = useState<Record<string, string>>({});
  const [feedbackByOrder, setFeedbackByOrder] = useState<Record<string, string>>({});

  const loadPayments = useCallback(async (selectedFilter: StatusFilter) => {
    setLoading(true);
    setError(null);
    const res = await fetchAdminPayments(selectedFilter === "ALL" ? undefined : selectedFilter);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      setPayments([]);
      return;
    }
    setPayments(res.payments);
  }, []);

  useEffect(() => {
    void loadPayments(filter);
  }, [filter, loadPayments]);

  const orderKey = (item: AdminPaymentReviewItem) => `${item.uid}:${item.orderId ?? ""}`;

  const handleApprove = async (item: AdminPaymentReviewItem) => {
    if (!item.orderId) return;
    const key = orderKey(item);
    setBusyOrderKey(key);
    setFeedbackByOrder((prev) => ({ ...prev, [key]: "" }));

    const res = await approveAdminPayment(item.uid, item.orderId, notesByOrder[key]);
    setBusyOrderKey(null);
    if (!res.ok) {
      setFeedbackByOrder((prev) => ({ ...prev, [key]: res.error }));
      return;
    }

    setFeedbackByOrder((prev) => ({
      ...prev,
      [key]: "Approved and activated Premium atomically.",
    }));
    await loadPayments(filter);
  };

  const handleReject = async (item: AdminPaymentReviewItem) => {
    if (!item.orderId) return;
    const key = orderKey(item);
    const reason = (rejectReasonByOrder[key] ?? "").trim();
    if (!reason) {
      setFeedbackByOrder((prev) => ({
        ...prev,
        [key]: "Enter a rejection reason before rejecting.",
      }));
      return;
    }

    setBusyOrderKey(key);
    setFeedbackByOrder((prev) => ({ ...prev, [key]: "" }));

    const res = await rejectAdminPayment(item.uid, item.orderId, reason);
    setBusyOrderKey(null);
    if (!res.ok) {
      setFeedbackByOrder((prev) => ({ ...prev, [key]: res.error }));
      return;
    }

    setFeedbackByOrder((prev) => ({ ...prev, [key]: "Payment claim rejected." }));
    await loadPayments(filter);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Payment Verification Review
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Verify each submitted 12-digit UTR in the receiving bank statement before approving
            Premium.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void loadPayments(filter)}
          >
            {loading ? "Refreshing…" : "Refresh"}
          </Button>
          {onBackToDashboard && (
            <Button type="button" variant="outline" size="sm" onClick={onBackToDashboard}>
              Back to dashboard
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Payment review filter">
        {FILTER_TABS.map((tab) => (
          <Button
            key={tab.id}
            type="button"
            size="sm"
            variant={filter === tab.id ? "primary" : "outline"}
            onClick={() => setFilter(tab.id)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-card p-4 text-xs text-destructive">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-border bg-card p-8">
          <LoadingState label="Loading payment review queue…" />
        </div>
      ) : payments.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No payment records match the selected filter.
        </div>
      ) : (
        <div className="space-y-4">
          {payments.map((item) => {
            const key = orderKey(item);
            const isReviewable =
              item.status === "PENDING_ADMIN_VERIFICATION" || item.status === "MANUAL_REVIEW";
            const isBusy = busyOrderKey === key;
            const feedback = feedbackByOrder[key];

            return (
              <section
                key={key}
                className="rounded-2xl border border-border bg-card p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-foreground">
                        {item.orderId}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                          item.status === "RECONCILED"
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : item.status === "FAILED"
                              ? "border-destructive/40 text-destructive"
                              : "border-border bg-background-secondary text-foreground",
                        )}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {item.userDisplayName || "MAX User"}{" "}
                      {item.userEmail ? `(${item.userEmail})` : ""} · UID:{" "}
                      <span className="font-mono">{item.uid}</span>
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="text-lg font-semibold text-foreground">
                      {formatPremiumPrice({
                        ...PREMIUM_PURCHASE_OFFER,
                        amount: item.amountPaise || PREMIUM_PURCHASE_OFFER.amount,
                      })}
                    </div>
                    <div className="text-[11px] text-muted-foreground">{item.currency}</div>
                  </div>
                </div>

                <dl className="grid gap-3 rounded-xl border border-border bg-background-secondary p-3.5 text-xs sm:grid-cols-4">
                  <div>
                    <dt className="text-muted-foreground">Submitted UTR</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-foreground">
                      {item.transactionReference || "Not submitted yet"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">UTR Submitted At</dt>
                    <dd className="mt-0.5 text-foreground">
                      {formatDateTime(item.utrSubmittedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Created At</dt>
                    <dd className="mt-0.5 text-foreground">{formatDateTime(item.createdAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Reviewed By</dt>
                    <dd className="mt-0.5 text-foreground">
                      {item.reviewedByEmail || item.reviewedByUid || "Pending"}
                    </dd>
                  </div>
                </dl>

                {item.rejectionReason && (
                  <p className="rounded-lg border border-destructive/30 bg-background-secondary p-2.5 text-xs text-foreground">
                    <span className="font-medium text-destructive">Rejection reason: </span>
                    {item.rejectionReason}
                  </p>
                )}

                {item.verificationHistory && item.verificationHistory.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Verification History
                    </div>
                    <ul className="space-y-1 text-xs text-muted-foreground">
                      {item.verificationHistory.map((entry, idx) => (
                        <li key={`${key}-hist-${idx}`} className="flex flex-wrap gap-x-2">
                          <span className="font-medium text-foreground">{entry.action}</span>
                          {entry.utr && <span className="font-mono">UTR {entry.utr}</span>}
                          {entry.actorEmail && <span>by {entry.actorEmail}</span>}
                          {!entry.actorEmail && entry.actorUid && (
                            <span className="font-mono">by {entry.actorUid}</span>
                          )}
                          {entry.reason && <span>({entry.reason})</span>}
                          {entry.notes && <span>[{entry.notes}]</span>}
                          <span>· {formatDateTime(entry.timestamp)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {isReviewable && (
                  <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Input
                        type="text"
                        placeholder="Optional verification note (e.g. Verified in SBI statement)"
                        value={notesByOrder[key] ?? ""}
                        onChange={(e) =>
                          setNotesByOrder((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        disabled={isBusy}
                        className="text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy || !item.transactionReference}
                        onClick={() => void handleApprove(item)}
                      >
                        {isBusy ? "Processing…" : "Approve & Activate Premium"}
                      </Button>
                    </div>

                    <div className="space-y-2">
                      <Input
                        type="text"
                        placeholder="Rejection reason (required to reject)"
                        value={rejectReasonByOrder[key] ?? ""}
                        onChange={(e) =>
                          setRejectReasonByOrder((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        disabled={isBusy}
                        className="text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => void handleReject(item)}
                      >
                        Reject Payment
                      </Button>
                    </div>
                  </div>
                )}

                {feedback && <p className="text-xs text-muted-foreground">{feedback}</p>}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
