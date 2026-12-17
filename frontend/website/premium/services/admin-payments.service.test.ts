import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AdminAuditActionBadge,
  AdminPaymentStatusBadge,
} from "@/premium/components/AdminPaymentStatusBadge";
import { AdminPaymentsPage } from "@/premium/pages/AdminPaymentsPage";
import {
  getPaymentStatusSpec,
  isPaymentReviewable,
} from "@/premium/utils/admin-payment-status";
import {
  approveAdminPayment,
  checkAdminAccess,
  fetchAdminAuditRecords,
  fetchAdminPayments,
  rejectAdminPayment,
} from "@/premium/services/admin-payments.service";
import { WorkspaceSidebar } from "@/workspace/components/WorkspaceSidebar";

const { getIdTokenMock, authState } = vi.hoisted(() => {
  const getIdTokenMock = vi.fn<() => Promise<string>>();
  const authState: { currentUser: { getIdToken: () => Promise<string> } | null } = {
    currentUser: null,
  };
  return { getIdTokenMock, authState };
});

vi.mock("@/lib/firebase", () => ({
  getFirebaseAuth: () => authState,
}));

describe("Admin Panel navigation visibility", () => {
  it("shows Admin Panel in sidebar only when server-verified isAdmin is true", () => {
    const baseProps = {
      activeModule: "dashboard",
      onSelectModule: () => {},
      activeWorkspaceName: "My Workspace",
      userName: "Shashi",
      userEmail: "shashi@example.com",
      onLogout: () => {},
      isLoggingOut: false,
      mobileOpen: false,
      onCloseMobile: () => {},
    };

    const nonAdminHtml = renderToStaticMarkup(
      createElement(WorkspaceSidebar, { ...baseProps, isAdmin: false }),
    );
    expect(nonAdminHtml).not.toContain("Admin Panel");

    const adminHtml = renderToStaticMarkup(
      createElement(WorkspaceSidebar, { ...baseProps, isAdmin: true }),
    );
    expect(adminHtml).toContain("Admin Panel");
  });

  it("renders redesigned AdminPaymentsPage with KPI strip, sections, and verification status badges", () => {
    const html = renderToStaticMarkup(
      createElement(AdminPaymentsPage, {
        adminEmail: "admin@max.local",
        onBackToDashboard: () => {},
      }),
    );

    expect(html).toContain("Payment Verification Dashboard");
    expect(html).toContain("Total Payments");
    expect(html).toContain("Pending Verification");
    expect(html).toContain("Awaiting UTR");
    expect(html).toContain("Approved");
    expect(html).toContain("Rejected");
    expect(html).toContain("Overview");
    expect(html).toContain("Pending Payments");
    expect(html).toContain("Approved Payments");
    expect(html).toContain("Rejected Payments");
    expect(html).toContain("Verification History");

    const pendingBadge = renderToStaticMarkup(
      createElement(AdminPaymentStatusBadge, { status: "PENDING_ADMIN_VERIFICATION" }),
    );
    expect(pendingBadge).toContain("Pending Verification");
    expect(getPaymentStatusSpec("RECONCILED").label).toBe("Approved");
    expect(getPaymentStatusSpec("FAILED").label).toBe("Rejected");
    expect(isPaymentReviewable("PENDING_ADMIN_VERIFICATION")).toBe(true);
    expect(isPaymentReviewable("MANUAL_REVIEW")).toBe(true);
    expect(isPaymentReviewable("RECONCILED")).toBe(false);

    const approveAuditBadge = renderToStaticMarkup(
      createElement(AdminAuditActionBadge, { action: "APPROVED" }),
    );
    expect(approveAuditBadge).toContain("APPROVED");
  });
});

describe("Admin payments API client", () => {
  beforeEach(() => {
    getIdTokenMock.mockReset();
    authState.currentUser = { getIdToken: getIdTokenMock };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("checks admin authorization via /premium/admin/access", async () => {
    getIdTokenMock.mockResolvedValue("admin-token-1");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ isAdmin: true }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ isAdmin: false }),
      });
    vi.stubGlobal("fetch", fetchMock);

    expect(await checkAdminAccess()).toBe(true);
    expect(await checkAdminAccess()).toBe(false);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/premium/admin/access");
  });

  it("fetches payments with summary counts and audit records", async () => {
    getIdTokenMock.mockResolvedValue("admin-token-1");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          payments: [
            {
              uid: "user-1",
              userEmail: "user1@example.com",
              userDisplayName: "User One",
              orderId: "MAXPREM-100",
              paymentId: null,
              status: "PENDING_ADMIN_VERIFICATION",
              amountPaise: 10000,
              currency: "INR",
              provider: "direct_upi",
              observedStatus: null,
              settlementStatus: "PENDING_ADMIN_VERIFICATION",
              paymentMethod: "DIRECT_UPI",
              transactionReference: "412345678901",
              utrSubmittedAt: "2026-12-17T10:00:00+00:00",
              createdAt: "2026-12-17T09:55:00+00:00",
              updatedAt: "2026-12-17T10:00:00+00:00",
              lastWebhookAt: null,
              reviewedByUid: null,
              reviewedByEmail: null,
            },
          ],
          counts: {
            total: 1,
            pendingVerification: 1,
            approved: 0,
            rejected: 0,
            awaitingUtr: 0,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          audit: [
            {
              id: "approve-1",
              action: "APPROVED",
              uid: "user-0",
              orderId: "MAXPREM-099",
              utr: "111122223333",
              amountPaise: 10000,
              currency: "INR",
              adminUid: "admin-1",
              adminEmail: "admin@max.local",
              reason: null,
              notes: "Verified",
              createdAt: "2026-12-17T09:00:00+00:00",
            },
          ],
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const payRes = await fetchAdminPayments();
    expect(payRes.ok).toBe(true);
    if (payRes.ok) {
      expect(payRes.payments).toHaveLength(1);
      expect(payRes.counts?.pendingVerification).toBe(1);
    }

    const auditRes = await fetchAdminAuditRecords();
    expect(auditRes.ok).toBe(true);
    if (auditRes.ok) {
      expect(auditRes.audit).toHaveLength(1);
      expect(auditRes.audit[0].action).toBe("APPROVED");
    }
  });

  it("propagates 403 ADMIN_REQUIRED and validates mandatory rejection reason", async () => {
    getIdTokenMock.mockResolvedValue("ordinary-user-token");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        detail: {
          code: "ADMIN_REQUIRED",
          message: "Administrator authorization required.",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const approveBlocked = await approveAdminPayment("user-1", "MAXPREM-1");
    expect(approveBlocked.ok).toBe(false);
    if (!approveBlocked.ok) {
      expect(approveBlocked.error).toContain("Administrator authorization required.");
    }

    const emptyReject = await rejectAdminPayment("user-1", "MAXPREM-1", "   ");
    expect(emptyReject.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends approve notes and reject reason cleanly to backend admin endpoints", async () => {
    getIdTokenMock.mockResolvedValue("admin-token-1");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          payment: {
            uid: "user-1",
            orderId: "MAXPREM-100",
            status: "RECONCILED",
            amountPaise: 10000,
            currency: "INR",
          },
          subscription: { plan: "premium", status: "active" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          payment: {
            uid: "user-2",
            orderId: "MAXPREM-101",
            status: "FAILED",
            rejectionReason: "UTR mismatch",
            amountPaise: 10000,
            currency: "INR",
          },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const appRes = await approveAdminPayment("user-1", "MAXPREM-100", "Verified in bank app");
    expect(appRes.ok).toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/premium/admin/payments/user-1/MAXPREM-100/approve",
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
      notes: "Verified in bank app",
    });

    const rejRes = await rejectAdminPayment("user-2", "MAXPREM-101", "UTR mismatch");
    expect(rejRes.ok).toBe(true);
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      "/premium/admin/payments/user-2/MAXPREM-101/reject",
    );
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual({
      reason: "UTR mismatch",
    });
  });
});

