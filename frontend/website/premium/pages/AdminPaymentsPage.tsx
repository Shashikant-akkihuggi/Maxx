import { useCallback, useEffect, useMemo, useState } from "react";

import type {
  AdminAuditRecord,
  AdminPaymentReviewItem,
  AdminPaymentSummaryCounts,
} from "@max/contracts";
import { Button, Input, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { AdminPaymentDetailModal } from "@/premium/components/AdminPaymentDetailModal";
import {
  AdminAuditActionBadge,
  AdminPaymentStatusBadge,
} from "@/premium/components/AdminPaymentStatusBadge";
import { isPaymentReviewable } from "@/premium/utils/admin-payment-status";
import {
  approveAdminPayment,
  fetchAdminAuditRecords,
  fetchAdminPayments,
  rejectAdminPayment,
} from "@/premium/services/admin-payments.service";
import {
  PREMIUM_PURCHASE_OFFER,
  formatPremiumPrice,
} from "@/premium/services/premium-payment.service";

export interface AdminPaymentsPageProps {
  adminEmail?: string | null;
  onBackToDashboard?: () => void;
}

type AdminSection = "overview" | "pending" | "approved" | "rejected" | "history";
type DateRangePreset = "all" | "today" | "7d" | "30d" | "custom";

const SECTION_TABS: Array<{ id: AdminSection; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "pending", label: "Pending Payments" },
  { id: "approved", label: "Approved Payments" },
  { id: "rejected", label: "Rejected Payments" },
  { id: "history", label: "Verification History" },
];

const STATUS_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "ALL", label: "All statuses" },
  { value: "PENDING_ADMIN_VERIFICATION", label: "Pending Verification" },
  { value: "MANUAL_REVIEW", label: "Manual Review" },
  { value: "INITIATED", label: "Awaiting UTR" },
  { value: "RECONCILED", label: "Approved" },
  { value: "FAILED", label: "Rejected / Failed" },
  { value: "EXPIRED", label: "Expired" },
  { value: "CANCELLED", label: "Cancelled" },
];

const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function getOrderTimestampIso(item: AdminPaymentReviewItem): string | null {
  return item.utrSubmittedAt ?? item.createdAt ?? item.updatedAt ?? null;
}

function matchesDateFilter(
  iso: string | null | undefined,
  preset: DateRangePreset,
  fromDate: string,
  toDate: string,
): boolean {
  if (preset === "all") return true;
  if (!iso) return false;
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return false;

  const now = new Date();
  if (preset === "today") {
    return (
      target.getFullYear() === now.getFullYear() &&
      target.getMonth() === now.getMonth() &&
      target.getDate() === now.getDate()
    );
  }
  if (preset === "7d" || preset === "30d") {
    const days = preset === "7d" ? 7 : 30;
    const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    return target >= cutoff;
  }
  if (preset === "custom") {
    if (fromDate) {
      const start = new Date(`${fromDate}T00:00:00`);
      if (!Number.isNaN(start.getTime()) && target < start) return false;
    }
    if (toDate) {
      const end = new Date(`${toDate}T23:59:59.999`);
      if (!Number.isNaN(end.getTime()) && target > end) return false;
    }
  }
  return true;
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
    if (isPaymentReviewable(item.status)) {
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

function formatInrAmount(amountPaise: number | null | undefined): string {
  const safePaise =
    typeof amountPaise === "number" && Number.isFinite(amountPaise) && amountPaise > 0
      ? amountPaise
      : PREMIUM_PURCHASE_OFFER.amount;
  return `${formatPremiumPrice({ ...PREMIUM_PURCHASE_OFFER, amount: safePaise })}.00`;
}

/**
 * Authenticated financial administration dashboard (`/admin/payments`).
 *
 * Rendered strictly behind server-verified `GET /premium/admin/access`, and
 * every payment list, audit log, approval, and rejection is enforced
 * server-side by `require_admin_user`.
 */
export function AdminPaymentsPage({ adminEmail }: AdminPaymentsPageProps) {
  const [section, setSection] = useState<AdminSection>("overview");
  const [payments, setPayments] = useState<AdminPaymentReviewItem[]>([]);
  const [serverCounts, setServerCounts] = useState<AdminPaymentSummaryCounts | undefined>();
  const [auditEntries, setAuditEntries] = useState<AdminAuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Payment table filters & pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [datePreset, setDatePreset] = useState<DateRangePreset>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState(1);

  // Audit history filters & pagination
  const [auditSearch, setAuditSearch] = useState("");
  const [auditPage, setAuditPage] = useState(1);

  // Selected payment verification modal state
  const [selectedOrder, setSelectedOrder] = useState<AdminPaymentReviewItem | null>(null);
  const [busyOrderKey, setBusyOrderKey] = useState<string | null>(null);
  const [modalFeedback, setModalFeedback] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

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
    setLastSyncedAt(new Date().toISOString());

    if (auditRes.ok) {
      setAuditEntries(auditRes.audit);
    }

    setSelectedOrder((current) => {
      if (!current?.orderId) return current;
      return (
        paymentsRes.payments.find(
          (item) => item.uid === current.uid && item.orderId === current.orderId,
        ) ?? current
      );
    });
  }, []);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  // Reset pagination whenever filters or section change
  useEffect(() => {
    setPage(1);
  }, [section, searchQuery, statusFilter, datePreset, fromDate, toDate, pageSize]);

  useEffect(() => {
    setAuditPage(1);
  }, [auditSearch]);

  const counts = useMemo(
    () => deriveSummaryCounts(payments, serverCounts),
    [payments, serverCounts],
  );

  // Map UID -> customer email/name so Verification History can show Customer email cleanly
  const customerLookup = useMemo(() => {
    const map = new Map<string, { email: string | null; displayName: string | null }>();
    for (const item of payments) {
      if (!map.has(item.uid) && (item.userEmail || item.userDisplayName)) {
        map.set(item.uid, {
          email: item.userEmail ?? null,
          displayName: item.userDisplayName ?? null,
        });
      }
    }
    return map;
  }, [payments]);

  const pendingPayments = useMemo(
    () => payments.filter((item) => isPaymentReviewable(item.status)),
    [payments],
  );

  const sectionBasePayments = useMemo(() => {
    if (section === "pending") return pendingPayments;
    if (section === "approved") return payments.filter((item) => item.status === "RECONCILED");
    if (section === "rejected") {
      return payments.filter(
        (item) =>
          item.status === "FAILED" || item.status === "EXPIRED" || item.status === "CANCELLED",
      );
    }
    return payments;
  }, [payments, pendingPayments, section]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sectionBasePayments.filter((item) => {
      if (section === "overview" && statusFilter !== "ALL" && item.status !== statusFilter) {
        return false;
      }
      if (!matchesDateFilter(getOrderTimestampIso(item), datePreset, fromDate, toDate)) {
        return false;
      }
      if (!q) return true;
      return (
        (item.userEmail ?? "").toLowerCase().includes(q) ||
        (item.userDisplayName ?? "").toLowerCase().includes(q) ||
        item.uid.toLowerCase().includes(q) ||
        (item.orderId ?? "").toLowerCase().includes(q) ||
        (item.transactionReference ?? "").toLowerCase().includes(q)
      );
    });
  }, [sectionBasePayments, section, statusFilter, datePreset, fromDate, toDate, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedPayments = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredPayments.slice(start, start + pageSize);
  }, [filteredPayments, safePage, pageSize]);

  const filteredAuditEntries = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditEntries;
    return auditEntries.filter((entry) => {
      const custEmail = customerLookup.get(entry.uid)?.email ?? "";
      return (
        entry.orderId.toLowerCase().includes(q) ||
        entry.uid.toLowerCase().includes(q) ||
        custEmail.toLowerCase().includes(q) ||
        (entry.utr ?? "").toLowerCase().includes(q) ||
        (entry.adminEmail ?? "").toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        (entry.reason ?? "").toLowerCase().includes(q) ||
        (entry.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [auditEntries, auditSearch, customerLookup]);

  const auditTotalPages = Math.max(1, Math.ceil(filteredAuditEntries.length / pageSize));
  const safeAuditPage = Math.min(auditPage, auditTotalPages);
  const paginatedAudit = useMemo(() => {
    const start = (safeAuditPage - 1) * pageSize;
    return filteredAuditEntries.slice(start, start + pageSize);
  }, [filteredAuditEntries, safeAuditPage, pageSize]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    (section === "overview" && statusFilter !== "ALL") ||
    datePreset !== "all";

  const clearPaymentFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setDatePreset("all");
    setFromDate("");
    setToDate("");
  };

  const orderKey = (item: AdminPaymentReviewItem) => `${item.uid}:${item.orderId ?? ""}`;

  const handleOpenDetail = (item: AdminPaymentReviewItem) => {
    setModalFeedback(null);
    setSelectedOrder(item);
  };

  const handleApproveOrder = async (item: AdminPaymentReviewItem, notes: string) => {
    if (!item.orderId) return;
    const key = orderKey(item);
    setBusyOrderKey(key);
    setModalFeedback(null);
    setBannerSuccess(null);

    const res = await approveAdminPayment(item.uid, item.orderId, notes);
    setBusyOrderKey(null);
    if (!res.ok) {
      setModalFeedback(res.error);
      return;
    }

    setSelectedOrder(res.data.payment);
    setModalFeedback(
      "Approved and settled. Lifetime MAX Premium entitlement activated across all user workspaces.",
    );
    setBannerSuccess(
      `Order ${item.orderId} approved (UTR ${item.transactionReference ?? "—"}) — Premium active for ${item.userEmail || item.uid}.`,
    );
    await loadDashboardData();
  };

  const handleRejectOrder = async (item: AdminPaymentReviewItem, reason: string) => {
    if (!item.orderId) return;
    const key = orderKey(item);
    setBusyOrderKey(key);
    setModalFeedback(null);
    setBannerSuccess(null);

    const res = await rejectAdminPayment(item.uid, item.orderId, reason);
    setBusyOrderKey(null);
    if (!res.ok) {
      setModalFeedback(res.error);
      return;
    }

    setSelectedOrder(res.data.payment);
    setModalFeedback("Claim rejected and recorded in verification history.");
    setBannerSuccess(`Order ${item.orderId} rejected and logged in audit history.`);
    await loadDashboardData();
  };

  const tabCountFor = (id: AdminSection): number | null => {
    switch (id) {
      case "overview":
        return counts.total;
      case "pending":
        return counts.pendingVerification;
      case "approved":
        return counts.approved;
      case "rejected":
        return counts.rejected;
      case "history":
        return auditEntries.length;
    }
  };

  const settledTotalDisplay =
    counts.approved > 0
      ? formatPremiumPrice({
          ...PREMIUM_PURCHASE_OFFER,
          amount: counts.approved * PREMIUM_PURCHASE_OFFER.amount,
        })
      : "₹0";

  return (
    <div className="flex flex-col gap-6" data-testid="admin-payments-dashboard">
      {/* Page Intro Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <span>Financial Operations</span>
            <span>·</span>
            <span>Manual UPI Reconciliation</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Payment Verification Dashboard
          </h1>
          <p className="text-xs text-muted-foreground">
            Verify 12-digit UTR references against bank statement receipts before settling ₹100.00
            INR MAX Lifetime Premium entitlements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {lastSyncedAt && (
            <span className="text-[11px] text-muted-foreground">
              Synced {formatDateTime(lastSyncedAt)}
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void loadDashboardData()}
          >
            {loading ? (
              <SpeederLoader variant="inline" showLabel label="Refreshing…" />
            ) : (
              "Refresh ledger"
            )}
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-lg border border-border bg-card p-4 shadow-card">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Total Payments
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
            {counts.total}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">All tracked UPI orders</div>
        </div>

        <div
          className={cn(
            "rounded-lg border bg-card p-4 shadow-card transition-colors",
            counts.pendingVerification > 0
              ? "border-amber-600/45 dark:border-amber-500/45"
              : "border-border",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Pending Verification
            </span>
            {counts.pendingVerification > 0 && (
              <span
                className="h-2 w-2 rounded-full bg-amber-600 dark:bg-amber-400 animate-pulse"
                aria-hidden="true"
              />
            )}
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
            {counts.pendingVerification}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            {counts.pendingVerification > 0 ? "Requires bank check" : "Queue up to date"}
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-4 shadow-card">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Awaiting UTR
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
            {counts.awaitingUtr}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Initiated, no UTR yet</div>
        </div>

        <div className="rounded-lg border border-border bg-card p-4 shadow-card">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Approved
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
            {counts.approved}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            {settledTotalDisplay}.00 INR settled
          </div>
        </div>

        <div className="col-span-2 rounded-lg border border-border bg-card p-4 shadow-card lg:col-span-1">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Rejected
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
            {counts.rejected}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            Failed, expired or cancelled
          </div>
        </div>
      </div>

      {/* Supporting Queue Alert / Status Strip */}
      {!loading && !error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            {counts.pendingVerification > 0 ? (
              <>
                <span className="inline-flex items-center rounded border border-amber-700/35 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/45 dark:bg-amber-950/55 dark:text-amber-200">
                  Action Required
                </span>
                <span className="text-foreground">
                  <span className="font-semibold tabular-nums">{counts.pendingVerification}</span>{" "}
                  {counts.pendingVerification === 1 ? "payment claim" : "payment claims"} awaiting
                  administrator UTR reconciliation.
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">
                No unverified UTR submissions in queue. Recent verified activity:{" "}
                <span className="font-medium text-foreground">{auditEntries.length}</span> audit
                records loaded.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {adminEmail && (
              <span className="text-[11px] text-muted-foreground">
                Operator: <span className="font-medium text-foreground">{adminEmail}</span>
              </span>
            )}
            {counts.pendingVerification > 0 && section !== "pending" && (
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => setSection("pending")}
              >
                Review pending queue ({counts.pendingVerification})
              </Button>
            )}
          </div>
        </div>
      )}

      {bannerSuccess && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-700/35 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/45 dark:text-emerald-200"
        >
          <span>{bannerSuccess}</span>
          <button
            type="button"
            onClick={() => setBannerSuccess(null)}
            className="text-[11px] font-medium underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Admin payment sections"
        className="flex flex-wrap gap-1.5 border-b border-border pb-3"
      >
        {SECTION_TABS.map((tab) => {
          const active = section === tab.id;
          const badgeCount = tabCountFor(tab.id);
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSection(tab.id)}
              className={cn(
                "inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "border-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              <span>{tab.label}</span>
              {badgeCount !== null && (
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                    active
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-background-secondary text-muted-foreground",
                  )}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#A31C1B]/45 bg-[#A31C1B]/10 p-4 text-xs text-foreground dark:bg-[#A31C1B]/20"
        >
          <div className="space-y-0.5">
            <div className="font-semibold text-[#841413] dark:text-red-200">
              Unable to load payment records
            </div>
            <p className="text-muted-foreground">{error}</p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={() => void loadDashboardData()}>
            Retry
          </Button>
        </div>
      )}

      {/* Loading State */}
      {loading ? (
        <div className="rounded-lg border border-border bg-card p-10 shadow-card">
          <SpeederLoader variant="section" label="Loading payment ledger and audit records…" />
        </div>
      ) : section === "history" ? (
        /* Verification History Table */
        <section className="space-y-4 rounded-lg border border-border bg-card p-4 shadow-card sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Verification Audit History
              </h2>
              <p className="text-xs text-muted-foreground">
                Immutable administrator approval and rejection log from{" "}
                <span className="font-mono">premium-admin-audit</span>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="search"
                aria-label="Search verification history"
                placeholder="Search customer, order ID, UTR, admin…"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="h-8 w-64 text-xs"
              />
            </div>
          </div>

          {filteredAuditEntries.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-background-secondary p-8 text-center text-xs text-muted-foreground">
              {auditEntries.length === 0
                ? "No verification audit records recorded yet."
                : "No audit records match your search query."}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-md border border-border">
                <table
                  data-testid="admin-audit-table"
                  className="w-full min-w-[820px] border-collapse text-left text-xs"
                >
                  <thead className="border-b border-border bg-background-secondary text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-3.5 py-2.5">Customer</th>
                      <th className="px-3.5 py-2.5">Order ID</th>
                      <th className="px-3.5 py-2.5">UTR</th>
                      <th className="px-3.5 py-2.5">Action</th>
                      <th className="px-3.5 py-2.5">Administrator</th>
                      <th className="px-3.5 py-2.5">Timestamp</th>
                      <th className="px-3.5 py-2.5">Note / Rejection Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    {paginatedAudit.map((entry) => {
                      const customer = customerLookup.get(entry.uid);
                      return (
                        <tr
                          key={entry.id}
                          className="transition-colors hover:bg-background-secondary/70"
                        >
                          <td className="px-3.5 py-3 align-top">
                            <div className="font-medium text-foreground">
                              {customer?.email || "Account UID"}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                              {entry.uid}
                            </div>
                          </td>
                          <td className="px-3.5 py-3 align-top font-mono font-medium text-foreground">
                            {entry.orderId}
                          </td>
                          <td className="px-3.5 py-3 align-top font-mono text-foreground">
                            {entry.utr || "—"}
                          </td>
                          <td className="px-3.5 py-3 align-top">
                            <AdminAuditActionBadge action={entry.action} />
                          </td>
                          <td className="px-3.5 py-3 align-top text-foreground">
                            {entry.adminEmail || entry.adminUid || "Unknown"}
                          </td>
                          <td className="px-3.5 py-3 align-top whitespace-nowrap text-muted-foreground">
                            {formatDateTime(entry.createdAt)}
                          </td>
                          <td className="max-w-xs px-3.5 py-3 align-top text-foreground">
                            {entry.reason ? (
                              <span className="text-[#841413] dark:text-red-200">
                                {entry.reason}
                              </span>
                            ) : entry.notes ? (
                              <span>{entry.notes}</span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Audit Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>
                  Showing {(safeAuditPage - 1) * pageSize + 1}–
                  {Math.min(safeAuditPage * pageSize, filteredAuditEntries.length)} of{" "}
                  {filteredAuditEntries.length} audit entries
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safeAuditPage <= 1}
                    onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <span className="tabular-nums text-foreground">
                    Page {safeAuditPage} of {auditTotalPages}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safeAuditPage >= auditTotalPages}
                    onClick={() => setAuditPage((p) => Math.min(auditTotalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>
      ) : (
        /* Payment Management Ledger + Overview Activity */
        <div className="space-y-6">
          <section className="space-y-4 rounded-lg border border-border bg-card p-4 shadow-card sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  {section === "pending"
                    ? "Pending Verification Queue"
                    : section === "approved"
                      ? "Approved Premium Payments"
                      : section === "rejected"
                        ? "Rejected & Closed Claims"
                        : "Payment Ledger"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Select any transaction row to inspect UTR proof, UPI instructions, and execute
                  verified approval or rejection.
                </p>
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">
                {filteredPayments.length} {filteredPayments.length === 1 ? "order" : "orders"}
              </span>
            </div>

            {/* Search, Status Filter, Date Filter */}
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <Input
                  type="search"
                  aria-label="Search payments by email, order ID, or UTR"
                  placeholder="Search email, UID, order ID, or 12-digit UTR…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              {section === "overview" && (
                <div className="lg:col-span-3">
                  <select
                    aria-label="Filter by payment status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {STATUS_FILTER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={section === "overview" ? "lg:col-span-2" : "lg:col-span-4"}>
                <select
                  aria-label="Filter by submission date"
                  value={datePreset}
                  onChange={(e) => setDatePreset(e.target.value as DateRangePreset)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="all">All dates</option>
                  <option value="today">Today</option>
                  <option value="7d">Last 7 days</option>
                  <option value="30d">Last 30 days</option>
                  <option value="custom">Custom range</option>
                </select>
              </div>

              <div className={section === "overview" ? "lg:col-span-2" : "lg:col-span-3"}>
                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size} per page
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {datePreset === "custom" && (
              <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-background-secondary p-3 text-xs">
                <label className="flex items-center gap-2 text-muted-foreground">
                  <span>From</span>
                  <Input
                    type="date"
                    aria-label="Filter from date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="h-8 w-auto text-xs"
                  />
                </label>
                <label className="flex items-center gap-2 text-muted-foreground">
                  <span>To</span>
                  <Input
                    type="date"
                    aria-label="Filter to date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="h-8 w-auto text-xs"
                  />
                </label>
              </div>
            )}

            {hasActiveFilters && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span>Filters active — showing {filteredPayments.length} matching records.</span>
                <button
                  type="button"
                  onClick={clearPaymentFilters}
                  className="font-medium text-foreground underline underline-offset-2 hover:text-primary"
                >
                  Clear filters
                </button>
              </div>
            )}

            {/* Empty vs Table */}
            {filteredPayments.length === 0 ? (
              <div className="rounded-md border border-dashed border-border bg-background-secondary p-10 text-center text-xs">
                <p className="font-medium text-foreground">
                  {sectionBasePayments.length === 0
                    ? "No payment records in this view yet."
                    : "No transactions match the current search or filter criteria."}
                </p>
                {hasActiveFilters && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={clearPaymentFilters}
                    className="mt-3"
                  >
                    Reset filters
                  </Button>
                )}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-md border border-border">
                  <table
                    data-testid="admin-payments-table"
                    className="w-full min-w-[860px] border-collapse text-left text-xs"
                  >
                    <thead className="border-b border-border bg-background-secondary text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-3.5 py-2.5">Customer</th>
                        <th className="px-3.5 py-2.5">Order ID</th>
                        <th className="px-3.5 py-2.5">UTR</th>
                        <th className="px-3.5 py-2.5 text-right">Amount</th>
                        <th className="px-3.5 py-2.5">Submitted Date</th>
                        <th className="px-3.5 py-2.5">Payment Status</th>
                        <th className="px-3.5 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {paginatedPayments.map((item) => {
                        const key = orderKey(item);
                        const reviewable = isPaymentReviewable(item.status);
                        return (
                          <tr
                            key={key}
                            data-testid={`admin-payment-row-${item.orderId ?? key}`}
                            onClick={() => handleOpenDetail(item)}
                            className={cn(
                              "cursor-pointer transition-colors hover:bg-background-secondary/80",
                              reviewable &&
                                "bg-amber-50/40 shadow-[inset_3px_0_0_0_rgb(217,119,6)] dark:bg-amber-950/15 dark:shadow-[inset_3px_0_0_0_rgb(251,191,36)]",
                            )}
                          >
                            <td className="px-3.5 py-3 align-middle">
                              <div className="max-w-[220px] truncate font-medium text-foreground">
                                {item.userEmail || item.userDisplayName || "MAX Customer"}
                              </div>
                              <div className="mt-0.5 max-w-[220px] truncate font-mono text-[11px] text-muted-foreground">
                                {item.uid}
                              </div>
                            </td>
                            <td className="px-3.5 py-3 align-middle font-mono font-medium text-foreground">
                              {item.orderId || "—"}
                            </td>
                            <td className="px-3.5 py-3 align-middle">
                              {item.transactionReference ? (
                                <span className="rounded border border-border bg-background-secondary px-2 py-0.5 font-mono font-semibold text-foreground">
                                  {item.transactionReference}
                                </span>
                              ) : (
                                <span className="text-[11px] text-muted-foreground">
                                  Not submitted
                                </span>
                              )}
                            </td>
                            <td className="px-3.5 py-3 align-middle text-right font-semibold tabular-nums text-foreground">
                              {formatInrAmount(item.amountPaise)}
                              <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                                {item.currency}
                              </span>
                            </td>
                            <td className="px-3.5 py-3 align-middle whitespace-nowrap text-muted-foreground">
                              {formatDateTime(getOrderTimestampIso(item))}
                            </td>
                            <td className="px-3.5 py-3 align-middle">
                              <AdminPaymentStatusBadge status={item.status} />
                            </td>
                            <td
                              className="px-3.5 py-3 align-middle text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Button
                                type="button"
                                size="sm"
                                variant={reviewable ? "primary" : "outline"}
                                onClick={() => handleOpenDetail(item)}
                                className="h-7 px-2.5 text-[11px]"
                              >
                                {reviewable ? "Verify UTR" : "Inspect"}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span>
                    Showing {(safePage - 1) * pageSize + 1}–
                    {Math.min(safePage * pageSize, filteredPayments.length)} of{" "}
                    {filteredPayments.length} transactions
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <span className="tabular-nums text-foreground">
                      Page {safePage} of {totalPages}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* Compact Recent Verification Activity on Overview */}
          {section === "overview" && (
            <section className="space-y-3 rounded-lg border border-border bg-card p-4 shadow-card sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Recent Verification Activity
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Latest approvals and rejections committed to the audit log.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSection("history")}
                >
                  Open Verification History →
                </Button>
              </div>

              {auditEntries.length === 0 ? (
                <div className="rounded-md border border-dashed border-border bg-background-secondary p-6 text-center text-xs text-muted-foreground">
                  No verification audit records recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border">
                  {auditEntries.slice(0, 5).map((entry) => {
                    const customer = customerLookup.get(entry.uid);
                    return (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <AdminAuditActionBadge action={entry.action} />
                          <span className="font-mono font-medium text-foreground">
                            {entry.orderId}
                          </span>
                          {entry.utr && (
                            <span className="font-mono text-muted-foreground">
                              UTR {entry.utr}
                            </span>
                          )}
                          <span className="text-muted-foreground">
                            for {customer?.email || entry.uid}
                          </span>
                        </div>
                        <span className="text-[11px] text-muted-foreground">
                          {entry.adminEmail || entry.adminUid || "Admin"} ·{" "}
                          {formatDateTime(entry.createdAt)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Payment Verification Detail Modal */}
      <AdminPaymentDetailModal
        order={selectedOrder}
        busy={selectedOrder !== null && busyOrderKey === orderKey(selectedOrder)}
        feedback={modalFeedback}
        onClose={() => {
          setSelectedOrder(null);
          setModalFeedback(null);
        }}
        onApprove={handleApproveOrder}
        onReject={handleRejectOrder}
      />
    </div>
  );
}
