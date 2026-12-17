import { useEffect, useState } from "react";

import type { AdminPaymentReviewItem } from "@max/contracts";
import { Button, Input, Modal } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { AdminPaymentStatusBadge } from "@/premium/components/AdminPaymentStatusBadge";
import {
  PREMIUM_PURCHASE_OFFER,
  formatPremiumPrice,
} from "@/premium/services/premium-payment.service";
import { isPaymentReviewable } from "@/premium/utils/admin-payment-status";

export interface AdminPaymentDetailModalProps {
  order: AdminPaymentReviewItem | null;
  busy: boolean;
  feedback?: string | null;
  onClose: () => void;
  onApprove: (order: AdminPaymentReviewItem, notes: string) => Promise<void>;
  onReject: (order: AdminPaymentReviewItem, reason: string) => Promise<void>;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Dedicated financial verification modal for inspecting a single UPI order,
 * checking its 12-digit UTR and UPI receiving details, and executing explicitly
 * confirmed Approve / Reject decisions via the backend admin APIs.
 */
export function AdminPaymentDetailModal({
  order,
  busy,
  feedback,
  onClose,
  onApprove,
  onReject,
}: AdminPaymentDetailModalProps) {
  const [notes, setNotes] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"approve" | "reject" | null>(null);
  const [copiedUtr, setCopiedUtr] = useState(false);

  const orderUid = order?.uid;
  const orderId = order?.orderId;

  useEffect(() => {
    setNotes("");
    setRejectReason("");
    setLocalError(null);
    setConfirmAction(null);
    setCopiedUtr(false);
  }, [orderUid, orderId]);

  const handleCopyUtr = async () => {
    if (!order?.transactionReference) return;
    try {
      await navigator.clipboard.writeText(order.transactionReference);
      setCopiedUtr(true);
      window.setTimeout(() => setCopiedUtr(false), 1800);
    } catch {
      setCopiedUtr(false);
    }
  };

  const handleStartApprove = () => {
    if (!order?.transactionReference) {
      setLocalError("Cannot approve an order without a submitted 12-digit UTR.");
      return;
    }
    setLocalError(null);
    setConfirmAction("approve");
  };

  const handleStartReject = () => {
    if (!rejectReason.trim()) {
      setLocalError("A mandatory rejection reason is required before rejecting a claim.");
      return;
    }
    setLocalError(null);
    setConfirmAction("reject");
  };

  const handleConfirmApprove = async () => {
    if (!order) return;
    setLocalError(null);
    await onApprove(order, notes.trim());
    setConfirmAction(null);
  };

  const handleConfirmReject = async () => {
    if (!order) return;
    const clean = rejectReason.trim();
    if (!clean) {
      setLocalError("A mandatory rejection reason is required.");
      setConfirmAction(null);
      return;
    }
    setLocalError(null);
    await onReject(order, clean);
    setConfirmAction(null);
  };

  const reviewable = order ? isPaymentReviewable(order.status) : false;
  const formattedAmount = order
    ? formatPremiumPrice({
        ...PREMIUM_PURCHASE_OFFER,
        amount: order.amountPaise || PREMIUM_PURCHASE_OFFER.amount,
      })
    : "₹100";

  return (
    <Modal
      open={order !== null}
      onClose={busy ? undefined : onClose}
      size="xl"
      title={
        order ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-base font-semibold tracking-tight">
              {order.orderId}
            </span>
            <AdminPaymentStatusBadge status={order.status} />
          </div>
        ) : (
          "Payment Verification Details"
        )
      }
      description={
        order
          ? `Settlement: ${order.settlementStatus ?? "NOT_RECONCILED"} · Method: ${order.paymentMethod || "DIRECT_UPI"}`
          : undefined
      }
      footer={
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>
          Close
        </Button>
      }
    >
      {order && (
        <div className="max-h-[72vh] space-y-5 overflow-y-auto pr-1 text-xs">
          {/* Amount & UTR Spotlight */}
          <div className="grid gap-3 rounded-xl border border-border bg-background-secondary p-4 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Fixed Verification Amount
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums text-foreground">
                  {formattedAmount}.00
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">
                  {order.currency || "INR"} · One-time Lifetime Premium
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Submitted 12-Digit UTR / Reference
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-border bg-card px-2.5 py-1 font-mono text-sm font-semibold tracking-wide text-foreground">
                  {order.transactionReference || "Not submitted"}
                </span>
                {order.transactionReference && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopyUtr()}
                    className="h-7 px-2.5 text-[11px]"
                  >
                    {copiedUtr ? "Copied" : "Copy UTR"}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Customer & Receiving Metadata */}
          <dl className="grid gap-3.5 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Customer Email
              </dt>
              <dd className="mt-1 break-all font-medium text-foreground">
                {order.userEmail || "Not available"}
              </dd>
              {order.userDisplayName && (
                <dd className="mt-0.5 text-[11px] text-muted-foreground">
                  {order.userDisplayName}
                </dd>
              )}
            </div>

            <div>
              <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Customer UID
              </dt>
              <dd className="mt-1 break-all font-mono text-foreground">{order.uid}</dd>
            </div>

            <div>
              <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Submission Timestamp
              </dt>
              <dd className="mt-1 text-foreground">
                {formatDateTime(order.utrSubmittedAt ?? order.createdAt)}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">
                UPI Receiving Account
              </dt>
              <dd className="mt-1 font-mono text-foreground">
                {order.paymentInstructions?.payeeVpa || "8310984372-3@ybl"}
              </dd>
              <dd className="mt-0.5 text-[11px] text-muted-foreground">
                Payee: {order.paymentInstructions?.payeeName || "Shashi"}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Order Created
              </dt>
              <dd className="mt-1 text-foreground">{formatDateTime(order.createdAt)}</dd>
            </div>

            <div>
              <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Reviewer
              </dt>
              <dd className="mt-1 break-all text-foreground">
                {order.reviewedByEmail || order.reviewedByUid || "Awaiting administrator review"}
              </dd>
            </div>
          </dl>

          {order.rejectionReason && (
            <div className="rounded-xl border border-[#A31C1B]/40 bg-[#A31C1B]/10 p-3.5 text-foreground dark:bg-[#A31C1B]/20">
              <div className="font-semibold text-[#841413] dark:text-red-200">
                Recorded Rejection Reason
              </div>
              <p className="mt-1 text-xs text-foreground">{order.rejectionReason}</p>
            </div>
          )}

          {/* Review Action Controls */}
          {reviewable ? (
            <div
              data-testid="admin-detail-actions"
              className="space-y-4 rounded-xl border border-border bg-background-secondary p-4"
            >
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-foreground">
                  Administrator Verification Decision
                </h3>
                <p className="text-xs text-muted-foreground">
                  Independently verify UTR{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {order.transactionReference || "—"}
                  </span>{" "}
                  against the receiving bank statement before settling. Approving atomically
                  activates Lifetime Premium across all workspaces owned by this user.
                </p>
              </div>

              {(localError || feedback) && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#A31C1B]/40 bg-[#A31C1B]/10 px-3 py-2 text-xs text-foreground dark:bg-[#A31C1B]/20"
                >
                  {localError || feedback}
                </div>
              )}

              {confirmAction === "approve" ? (
                <div
                  data-testid="confirm-approve-panel"
                  className="space-y-3 rounded-lg border border-emerald-700/40 bg-emerald-50/70 p-3.5 dark:border-emerald-500/45 dark:bg-emerald-950/35"
                >
                  <div className="font-semibold text-emerald-950 dark:text-emerald-200">
                    Confirm Bank Settlement &amp; Lifetime Premium Activation
                  </div>
                  <p className="text-xs text-emerald-900 dark:text-emerald-100/90">
                    Verify that {formattedAmount}.00 INR (UTR{" "}
                    <span className="font-mono font-semibold">{order.transactionReference}</span>)
                    is settled in your bank statement. This records an immutable audit entry and
                    unlocks Premium across every workspace for{" "}
                    <span className="font-medium">{order.userEmail || order.uid}</span>.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={busy}
                      onClick={() => void handleConfirmApprove()}
                      className="bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:text-white dark:hover:bg-emerald-500"
                    >
                      {busy ? (
                        <SpeederLoader variant="inline" showLabel label="Settling…" />
                      ) : (
                        "Confirm approval & activate Premium"
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setConfirmAction(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : confirmAction === "reject" ? (
                <div
                  data-testid="confirm-reject-panel"
                  className="space-y-3 rounded-lg border border-[#A31C1B]/45 bg-[#A31C1B]/10 p-3.5 dark:bg-[#A31C1B]/20"
                >
                  <div className="font-semibold text-[#841413] dark:text-red-200">
                    Confirm Claim Rejection
                  </div>
                  <p className="text-xs text-foreground">
                    Order <span className="font-mono font-semibold">{order.orderId}</span> will be
                    marked rejected with reason: &ldquo;{rejectReason.trim()}&rdquo;. Premium will
                    not be activated.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() => void handleConfirmReject()}
                    >
                      {busy ? (
                        <SpeederLoader variant="inline" showLabel label="Rejecting…" />
                      ) : (
                        "Confirm rejection"
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setConfirmAction(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2 rounded-lg border border-border bg-card p-3.5">
                    <label
                      htmlFor="admin-verify-note"
                      className="block font-medium text-foreground"
                    >
                      Optional verification note
                    </label>
                    <Input
                      id="admin-verify-note"
                      type="text"
                      placeholder="e.g. Verified in SBI statement on 17 Dec"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      disabled={busy}
                      className="text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={busy || !order.transactionReference}
                      onClick={handleStartApprove}
                      className="w-full"
                    >
                      Approve payment
                    </Button>
                  </div>

                  <div className="space-y-2 rounded-lg border border-border bg-card p-3.5">
                    <label
                      htmlFor="admin-reject-reason"
                      className="block font-medium text-foreground"
                    >
                      Rejection reason (required)
                    </label>
                    <Input
                      id="admin-reject-reason"
                      type="text"
                      placeholder="e.g. UTR not found in bank statement"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      disabled={busy}
                      className="text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={handleStartReject}
                      className="w-full border-[#A31C1B]/50 text-[#841413] hover:bg-[#A31C1B]/10 dark:text-red-200 dark:hover:bg-[#A31C1B]/25"
                    >
                      Reject payment
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            feedback && (
              <div className="rounded-xl border border-border bg-background-secondary p-3 text-xs text-foreground">
                {feedback}
              </div>
            )
          )}

          {/* Order Verification Timeline */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Order Verification History
            </h3>
            {order.verificationHistory && order.verificationHistory.length > 0 ? (
              <ol className="divide-y divide-border rounded-xl border border-border bg-card">
                {order.verificationHistory.map((entry, idx) => (
                  <li
                    key={`${entry.action}-${entry.timestamp}-${idx}`}
                    className="flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">{entry.action}</span>
                        {entry.utr && (
                          <span className="font-mono text-[11px] text-muted-foreground">
                            UTR {entry.utr}
                          </span>
                        )}
                        {(entry.actorEmail || entry.actorUid) && (
                          <span className="text-muted-foreground">
                            by{" "}
                            <span className="text-foreground">
                              {entry.actorEmail || entry.actorUid}
                            </span>
                          </span>
                        )}
                      </div>
                      {entry.reason && (
                        <p className="text-[#841413] dark:text-red-200">Reason: {entry.reason}</p>
                      )}
                      {entry.notes && (
                        <p className="text-muted-foreground">Note: {entry.notes}</p>
                      )}
                    </div>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {formatDateTime(entry.timestamp)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="rounded-xl border border-border bg-card p-3.5 text-muted-foreground">
                No per-order audit events recorded yet.
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

