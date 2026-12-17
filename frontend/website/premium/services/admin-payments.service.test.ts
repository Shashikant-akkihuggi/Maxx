import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdminPaymentsPage } from "@/premium/pages/AdminPaymentsPage";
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

  it("renders AdminPaymentsPage with all five sections and summary count cards", () => {
    const html = renderToStaticMarkup(
      createElement(AdminPaymentsPage, { onBackToDashboard: () => {} }),
    );

    expect(html).toContain("Payment Verification Dashboard");
    expect(html).toContain("Total Orders");
    expect(html).toContain("Pending");
    expect(html).toContain("Approved");
    expect(html).toContain("Rejected");
    expect(html).toContain("Awaiting UTR");
    expect(html).toContain("Overview");
    expect(html).toContain("Pending Payments");
    expect(html).toContain("Approved Payments");
    expect(html).toContain("Rejected Payments");
    expect(html).toContain("Verification History");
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
});

