import { useCallback, useEffect, useMemo, useState } from "react";

import type {
  AdminAuditRecord,
  AdminPaymentReviewItem,
  AdminPaymentSummaryCounts,
} from "@max/contracts";
import { Button, Input, LoadingState, Modal, cn } from "@max/ui";

import {
  approveAdminPayment,
  fetchAdminAuditRecords,
  fetchAdminPayments,
  rejectAdminPayment,
} from "@/premium/services/admin-payments.service";
import { PREMIUM_PURCHASE_OFFER, formatPremiumPrice } from "@/premium/services/premium-payment.service";

export interface AdminPaymentsPageProps {
  onBackToDashboard?: () => void;
}

type AdminSection =
  | "overview"
  | "pending"
  | "approved"
  | "rejected"
  | "history";

const SECTION_TABS: Array<{ id: AdminSection; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "pending", label: "Pending Payments" },
  { id: "approved", label: "Approved Payments" },
  { id: "rejected", label: "Rejected Payments" },
  { id: "history", label: "Verification History" },
];

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function deriveSummaryCounts(
  items: readonly AdminPaymentReviewItem[],
  serverCounts?: AdminPaymentSummaryCounts,
): AdminPaymentSummaryCounts {
  if (serverCounts) return serverCounts;
  let pendingVerification = 0;
  let approved = 0;
  let rejected = 0;
  let awaitingUtr = 0;
  for (const item of items) {
    if (item.status === "PENDING_ADMIN_VERIFICATION" || item.status === "MANUAL_REVIEW") {
      pendingVerification += 1;
    } else if (item.status === "RECONCILED") {
      approved += 1;
    } else if (item.status === "FAILED" || item.status === "EXPIRED" || item.status === "CANCELLED") {
      rejected += 1;
    } else {
      awaitingUtr += 1;
    }
  }
  return {
    total: items.length,
    pendingVerification,
    approved,
    rejected,
    awaitingUtr,
  };
}

/**
 * Authenticated administrator payment verification dashboard (`/admin/payments`).
 *
 * Only rendered after backend verification (`GET /premium/admin/access`), and every
 * list, audit, approve, and reject action is independently enforced server-side
 * by `require_admin_user`.
 */
export function AdminPaymentsPage({ onBackToDashboard }: AdminPaymentsPageProps) {
  const [section, setSection] = useState<AdminSection>("overview");
  const [payments, setPayments] = useState<AdminPaymentReviewItem[]>([]);
  const [serverCounts, setServerCounts] = useState<AdminPaymentSummaryCounts | undefined>();
  const [auditEntries, setAuditEntries] = useState<AdminAuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyOrderKey, setBusyOrderKey] = useState<string | null>(null);
  const [notesByOrder, setNotesByOrder] = useState<Record<string, string>>({});
  const [rejectReasonByOrder, setRejectReasonByOrder] = useState<Record<string, string>>({});
  const [feedbackByOrder, setFeedbackByOrder] = useState<Record<string, string>>({});
  const [selectedOrder, setSelectedOrder] = useState<AdminPaymentReviewItem | null>(null);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [paymentsRes, auditRes] = await Promise.all([
      fetchAdminPayments(),
      fetchAdminAuditRecords(100),
    ]);
    setLoading(false);

    if (!paymentsRes.ok) {
      setError(paymentsRes.error);
      setPayments([]);
      setServerCounts(undefined);
      return;
    }

    setPayments(paymentsRes.payments);
    setServerCounts(paymentsRes.counts);
    if (auditRes.ok) {
      setAuditEntries(auditRes.audit);
    }
  }, []);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const counts = useMemo(
    () => deriveSummaryCounts(payments, serverCounts),
    [payments, serverCounts],
  );

  const pendingPayments = useMemo(
    () =>
      payments.filter(
        (item) =>
          item.status === "PENDING_ADMIN_VERIFICATION" || item.status === "MANUAL_REVIEW",
      ),
    [payments],
  );

  const approvedPayments = useMemo(
    () => payments.filter((item) => item.status === "RECONCILED"),
    [payments],
  );

  const rejectedPayments = useMemo(
    () =>
      payments.filter(
        (item) =>
          item.status === "FAILED" ||
          item.status === "EXPIRED" ||
          item.status === "CANCELLED",
      ),
    [payments],
  );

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
    await loadDashboardData();
  };

  const handleReject = async (item: AdminPaymentReviewItem) => {
    if (!item.orderId) return;
    const key = orderKey(item);
    const reason = (rejectReasonByOrder[key] ?? "").trim();
    if (!reason) {
      setFeedbackByOrder((prev) => ({
        ...prev,
        [key]: "Enter a mandatory rejection reason before rejecting.",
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
    await loadDashboardData();
  };

  const renderPaymentCard = (item: AdminPaymentReviewItem) => {
    const key = orderKey(item);
    const isReviewable =
      item.status === "PENDING_ADMIN_VERIFICATION" || item.status === "MANUAL_REVIEW";
    const isBusy = busyOrderKey === key;
    const feedback = feedbackByOrder[key];

    return (
      <section
        key={key}
        data-testid={`admin-payment-card-${item.orderId ?? key}`}
        className="space-y-4 rounded-2xl border border-border bg-card p-5"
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
              {item.userEmail ? `(${item.userEmail})` : ""} · Customer UID:{" "}
              <span className="font-mono text-foreground">{item.uid}</span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-lg font-semibold text-foreground">
                {formatPremiumPrice({
                  ...PREMIUM_PURCHASE_OFFER,
                  amount: item.amountPaise || PREMIUM_PURCHASE_OFFER.amount,
                })}
              </div>
              <div className="text-[11px] text-muted-foreground">{item.currency}</div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSelectedOrder(item)}
            >
              View payment details
            </Button>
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
            <dt className="text-muted-foreground">Submission Timestamp</dt>
            <dd className="mt-0.5 text-foreground">
              {formatDateTime(item.utrSubmittedAt ?? item.createdAt)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Customer Email</dt>
            <dd className="mt-0.5 truncate text-foreground">
              {item.userEmail || "Not available"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Reviewed By</dt>
            <dd className="mt-0.5 truncate text-foreground">
              {item.reviewedByEmail || item.reviewedByUid || "Pending review"}
            </dd>
          </div>
        </dl>

        {item.rejectionReason && (
          <p className="rounded-lg border border-destructive/30 bg-background-secondary p-2.5 text-xs text-foreground">
            <span className="font-medium text-destructive">Rejection reason: </span>
            {item.rejectionReason}
          </p>
        )}

        {isReviewable && (
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Input
                type="text"
                placeholder="Optional bank-statement note (e.g. Verified in SBI statement)"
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
                variant="primary"
                disabled={isBusy || !item.transactionReference}
                onClick={() => void handleApprove(item)}
              >
                {isBusy ? "Processing…" : "Approve payment"}
              </Button>
            </div>

            <div className="space-y-2">
              <Input
                type="text"
                placeholder="Rejection reason (mandatory)"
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
                Reject payment
              </Button>
            </div>
          </div>
        )}

        {feedback && <p className="text-xs text-muted-foreground">{feedback}</p>}
      </section>
    );
  };

  const renderSectionContent = () => {
    if (section === "overview") {
      return (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                Pending Bank-Statement Verification ({pendingPayments.length})
              </h2>
              {pendingPayments.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSection("pending")}
                >
                  Open queue →
                </Button>
              )}
            </div>
            {pendingPayments.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
                No payments are currently awaiting verification.
              </div>
            ) : (
              <div className="space-y-4">
                {pendingPayments.slice(0, 3).map(renderPaymentCard)}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                Recent Verification Activity
              </h2>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSection("history")}
              >
                Full history →
              </Button>
            </div>
            {auditEntries.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
                No approval or rejection audit records recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-border rounded-2xl border border-border bg-card">
                {auditEntries.slice(0, 5).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <span className="font-semibold text-foreground">{entry.action}</span>{" "}
                      <span className="font-mono text-muted-foreground">{entry.orderId}</span>
                      {entry.utr && (
                        <span className="ml-2 font-mono text-muted-foreground">
                          UTR {entry.utr}
                        </span>
                      )}
                      {entry.reason && (
                        <p className="text-muted-foreground">Reason: {entry.reason}</p>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      );
    }

    if (section === "pending") {
      return pendingPayments.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No pending UTR submissions awaiting verification.
        </div>
      ) : (
        <div className="space-y-4">{pendingPayments.map(renderPaymentCard)}</div>
      );
    }

    if (section === "approved") {
      return approvedPayments.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No approved payments recorded yet.
        </div>
      ) : (
        <div className="space-y-4">{approvedPayments.map(renderPaymentCard)}</div>
      );
    }

    if (section === "rejected") {
      return rejectedPayments.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No rejected payment claims recorded.
        </div>
      ) : (
        <div className="space-y-4">{rejectedPayments.map(renderPaymentCard)}</div>
      );
    }

    // Verification History section
    return auditEntries.length === 0 ? (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        No verification audit records recorded yet.
      </div>
    ) : (
      <div className="divide-y divide-border rounded-2xl border border-border bg-card">
        {auditEntries.map((entry) => (
          <div key={entry.id} className="space-y-1.5 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[10.5px] font-semibold uppercase",
                    entry.action === "APPROVED"
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-destructive/40 text-destructive",
                  )}
                >
                  {entry.action}
                </span>
                <span className="font-mono font-semibold text-foreground">{entry.orderId}</span>
                {entry.utr && (
                  <span className="font-mono text-muted-foreground">UTR {entry.utr}</span>
                )}
              </div>
              <span className="text-[11px] text-muted-foreground">
                {formatDateTime(entry.createdAt)}
              </span>
            </div>
            <div className="text-muted-foreground">
              Customer UID: <span className="font-mono text-foreground">{entry.uid}</span> ·
              Admin:{" "}
              <span className="text-foreground">
                {entry.adminEmail || entry.adminUid || "Unknown"}
              </span>
            </div>
            {entry.reason && (
              <p className="text-foreground">
                <span className="text-destructive">Reason:</span> {entry.reason}
              </p>
            )}
            {entry.notes && (
              <p className="text-muted-foreground">Verification note: {entry.notes}</p>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6" data-testid="admin-payments-dashboard">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Payment Verification Dashboard
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Check each 12-digit UTR against the receiving bank statement before approving MAX
            Premium (₹100.00 INR).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void loadDashboardData()}
          >
            {loading ? "Refreshing…" : "Refresh"}
          </Button>
          {onBackToDashboard && (
            <Button type="button" variant="outline" size="sm" onClick={onBackToDashboard}>
              Back to Workspace
            </Button>
          )}
        </div>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: "Total Orders", value: counts.total },
          { label: "Pending", value: counts.pendingVerification },
          { label: "Approved", value: counts.approved },
          { label: "Rejected", value: counts.rejected },
          { label: "Awaiting UTR", value: counts.awaitingUtr },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-border bg-card px-4 py-3"
          >
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              {card.label}
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-foreground">
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Sections */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Admin payment sections">
        {SECTION_TABS.map((tab) => (
          <Button
            key={tab.id}
            type="button"
            size="sm"
            variant={section === tab.id ? "primary" : "outline"}
            onClick={() => setSection(tab.id)}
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
          <LoadingState label="Loading payment verification records…" />
        </div>
      ) : (
        renderSectionContent()
      )}

      {/* Payment Details Modal */}
      <Modal
        open={selectedOrder !== null}
        onClose={() => setSelectedOrder(null)}
        size="lg"
        title={selectedOrder ? `Order ${selectedOrder.orderId}` : "Payment Details"}
        description={
          selectedOrder
            ? `Status: ${selectedOrder.status} · Settlement: ${selectedOrder.settlementStatus ?? "NOT_RECONCILED"}`
            : undefined
        }
        footer={
          <Button type="button" variant="outline" size="sm" onClick={() => setSelectedOrder(null)}>
            Close
          </Button>
        }
      >
        {selectedOrder && (
          <div className="space-y-4 text-xs">
            <dl className="grid gap-3 rounded-xl border border-border bg-background-secondary p-4 sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Customer UID</dt>
                <dd className="mt-0.5 font-mono text-foreground">{selectedOrder.uid}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Customer Email</dt>
                <dd className="mt-0.5 text-foreground">
                  {selectedOrder.userEmail || "Not available"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="mt-0.5 font-semibold text-foreground">
                  {formatPremiumPrice({
                    ...PREMIUM_PURCHASE_OFFER,
                    amount: selectedOrder.amountPaise || PREMIUM_PURCHASE_OFFER.amount,
                  })}{" "}
                  ({selectedOrder.currency})
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Submitted UTR</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {selectedOrder.transactionReference || "Not submitted"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">UPI Payee VPA</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {selectedOrder.paymentInstructions?.payeeVpa || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Submission Timestamp</dt>
                <dd className="mt-0.5 text-foreground">
                  {formatDateTime(selectedOrder.utrSubmittedAt)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Order Created</dt>
                <dd className="mt-0.5 text-foreground">
                  {formatDateTime(selectedOrder.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Reviewed By</dt>
                <dd className="mt-0.5 text-foreground">
                  {selectedOrder.reviewedByEmail || selectedOrder.reviewedByUid || "Pending"}
                </dd>
              </div>
            </dl>

            {selectedOrder.rejectionReason && (
              <div className="rounded-lg border border-destructive/30 bg-background-secondary p-3 text-foreground">
                <span className="font-semibold text-destructive">Rejection reason: </span>
                {selectedOrder.rejectionReason}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="font-semibold uppercase tracking-wider text-muted-foreground">
                Order Verification History
              </div>
              {selectedOrder.verificationHistory && selectedOrder.verificationHistory.length > 0 ? (
                <ul className="space-y-1.5 rounded-xl border border-border bg-background-secondary p-3">
                  {selectedOrder.verificationHistory.map((entry, idx) => (
                    <li key={idx} className="flex flex-wrap gap-x-2 text-muted-foreground">
                      <span className="font-semibold text-foreground">{entry.action}</span>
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
              ) : (
                <p className="text-muted-foreground">No verification history recorded.</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
