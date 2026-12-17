import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PREMIUM_PRICE_AMOUNT, paiseToRupees } from "@max/types";

import { PremiumContext } from "@/premium/context/premium-context";
import { PremiumPage } from "@/premium/pages/PremiumPage";
import { fetchBackendSubscription, getPremiumSubscriptionOnce } from "@/premium/services/premium.service";
import { WorkspaceSidebar } from "@/workspace/components/WorkspaceSidebar";
import {
  PREMIUM_PURCHASE_OFFER,
  formatPremiumPrice,
  isPendingPaymentStatus,
  isTerminalPaymentStatus,
  isValidUtrFormat,
  startPremiumCheckout,
  submitPaymentUtr,
} from "./premium-payment.service";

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

describe("Premium price display", () => {
  it("keeps the canonical amount at 10000 paise (backend contract)", () => {
    expect(PREMIUM_PRICE_AMOUNT).toBe(10000);
  });

  it("renders the canonical offer as ₹100", () => {
    expect(formatPremiumPrice()).toBe("₹100");
  });

  it("converts 10000 paise to ₹100", () => {
    expect(formatPremiumPrice({ ...PREMIUM_PURCHASE_OFFER, amount: 10000 })).toBe("₹100");
  });

  it("converts 100 paise to ₹1", () => {
    expect(formatPremiumPrice({ ...PREMIUM_PURCHASE_OFFER, amount: 100 })).toBe("₹1");
  });

  it("converts minor units (paise) to major units (rupees) at 100:1", () => {
    expect(paiseToRupees(10000)).toBe(100);
    expect(paiseToRupees(100)).toBe(1);
  });

  it("rejects an incorrect amount", () => {
    for (const amount of [0, -100, 100.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => formatPremiumPrice({ ...PREMIUM_PURCHASE_OFFER, amount })).toThrow(RangeError);
    }
  });
});

describe("Premium checkout authentication", () => {
  beforeEach(() => {
    getIdTokenMock.mockReset();
    authState.currentUser = { getIdToken: getIdTokenMock };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends exactly one Bearer prefix built from getIdToken()", async () => {
    getIdTokenMock.mockResolvedValue("firebase-id-token-abc");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        orderId: "MAXPREM-1",
        paymentId: "pay_1",
        status: "INITIATED",
        amountPaise: 10000,
        currency: "INR",
        provider: "direct_upi",
        checkoutUrl: null,
        paymentInstructions: {
          payeeVpa: "8310984372-3@ybl",
          payeeName: "Shashi",
          upiUri: "upi://pay?pa=8310984372-3@ybl&pn=Shashi&am=100.00&cu=INR&tn=MAXPREM-1",
          qrSvg: "<svg></svg>",
          amount: "100.00",
          currency: "INR",
        },
        createdAt: "2026-12-15T00:00:00+00:00",
        message: "Complete the ₹100 UPI payment and submit your 12-digit UTR for verification.",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await startPremiumCheckout();

    expect(getIdTokenMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain("/premium/payments/orders");
    expect(init.method).toBe("POST");

    const authorization = (init.headers as Record<string, string>).Authorization;
    // Exactly "Bearer <raw id token>" — a single scheme, the real token, and
    // nothing that could produce a doubled prefix / [object Object] / quotes.
    expect(authorization).toBe("Bearer firebase-id-token-abc");
    expect(authorization.match(/Bearer /g)).toHaveLength(1);
    expect(authorization).not.toContain("[object Object]");
    expect(authorization).not.toContain("{");
    expect(authorization).not.toContain('"');
    expect(authorization).toBe(authorization.trim());

    expect(result.status).toBe("manual_upi");
  });

  it("does not call the backend when no user is signed in", async () => {
    authState.currentUser = null;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await startPremiumCheckout();

    expect(getIdTokenMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.status).toBe("error");
  });

  it("returns manual_upi instructions with Direct UPI payee & ₹100 QR SVG", async () => {
    getIdTokenMock.mockResolvedValue("firebase-id-token-abc");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        orderId: "MAXPREM-MANUAL-1",
        paymentId: null,
        status: "INITIATED",
        amountPaise: 10000,
        currency: "INR",
        provider: "direct_upi",
        checkoutUrl: null,
        paymentInstructions: {
          payeeVpa: "8310984372-3@ybl",
          payeeName: "Shashi",
          upiUri: "upi://pay?pa=8310984372-3@ybl&pn=Shashi&am=100.00&cu=INR&tn=MAXPREM-MANUAL-1",
          qrSvg: "<svg></svg>",
          amount: "100.00",
          currency: "INR",
        },
        createdAt: "2026-12-15T00:00:00+00:00",
        message: "Complete the ₹100 UPI payment.",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await startPremiumCheckout();
    expect(result.status).toBe("manual_upi");
    if (result.status === "manual_upi") {
      expect(result.paymentInstructions.payeeVpa).toBe("8310984372-3@ybl");
      expect(result.paymentInstructions.payeeName).toBe("Shashi");
      expect(result.orderId).toBe("MAXPREM-MANUAL-1");
    }
  });

  it("renders PremiumPage upgrade UI without client-editable payment amounts", () => {
    const html = renderToStaticMarkup(
      createElement(PremiumContext.Provider, {
        value: {
          subscription: null,
          isPremium: false,
          status: "ready",
          error: null,
          refresh: async () => {},
        },
        children: createElement(PremiumPage, { onBackToDashboard: () => {} }),
      }),
    );

    expect(html).toContain("₹100");
    expect(html).toContain("Upgrade for ₹100");
    expect(html).not.toContain('type="number"');
  });

  it("displays MAX Premium Active — Lifetime Access and PREMIUM PLAN when entitlement is active", () => {
    const activeSubscription = {
      plan: "premium" as const,
      status: "active" as const,
      purchaseType: "one_time" as const,
      amount: 10000,
      currency: "INR",
      provider: "direct_upi" as const,
      orderId: "MAXPREM-811182df3f0242d581d7f94ad7e1169d",
      transactionReference: "113323185723",
      activatedAt: "2026-12-17T16:51:28.900000+00:00",
      updatedAt: "2026-12-17T16:51:28.900000+00:00",
    };

    const pageHtml = renderToStaticMarkup(
      createElement(PremiumContext.Provider, {
        value: {
          subscription: activeSubscription,
          isPremium: true,
          status: "ready",
          error: null,
          refresh: async () => {},
        },
        children: createElement(PremiumPage, { onBackToDashboard: () => {} }),
      }),
    );
    expect(pageHtml).toContain("MAX Premium Active — Lifetime Access");
    expect(pageHtml).toContain("113323185723");
    expect(pageHtml).not.toContain("Pending Administrator Verification");

    const sidebarHtml = renderToStaticMarkup(
      createElement(WorkspaceSidebar, {
        activeModule: "dashboard",
        onSelectModule: () => {},
        activeWorkspaceName: "Personal",
        userName: "User",
        userEmail: "user@example.com",
        isPremium: true,
        onLogout: () => {},
        isLoggingOut: false,
        mobileOpen: false,
        onCloseMobile: () => {},
      }),
    );
    expect(sidebarHtml).toContain("Premium Plan");
    expect(sidebarHtml).not.toContain("Free plan");
  });

  it("reads authoritative entitlement from backend GET /premium/entitlement", async () => {
    getIdTokenMock.mockResolvedValue("firebase-id-token-active");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        subscription: {
          plan: "premium",
          status: "active",
          purchaseType: "one_time",
          amount: 10000,
          currency: "INR",
          provider: "direct_upi",
          orderId: "MAXPREM-811182df3f0242d581d7f94ad7e1169d",
          transactionReference: "113323185723",
          activatedAt: "2026-12-17T16:51:28.900000+00:00",
          updatedAt: "2026-12-17T16:51:28.900000+00:00",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const direct = await fetchBackendSubscription();
    const viaOnce = await getPremiumSubscriptionOnce("IhHzossjD8Zg84LpOszdkyDRpK92");
    expect(direct.plan).toBe("premium");
    expect(direct.status).toBe("active");
    expect(viaOnce.plan).toBe("premium");
    expect(viaOnce.transactionReference).toBe("113323185723");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/premium/entitlement");
  });

  it("validates 12-digit UTR format strictly before calling backend", async () => {
    expect(isValidUtrFormat("412345678901")).toBe(true);
    expect(isValidUtrFormat(" 412345678901 ")).toBe(true);
    expect(isValidUtrFormat("12345")).toBe(false);
    expect(isValidUtrFormat("41234567890A")).toBe(false);

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const invalid = await submitPaymentUtr("MAXPREM-1", "bad-utr");
    expect(invalid.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submits valid 12-digit UTR with Firebase Bearer token", async () => {
    getIdTokenMock.mockResolvedValue("firebase-id-token-abc");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        payment: {
          orderId: "MAXPREM-1",
          paymentId: "pay_m1",
          status: "PENDING_ADMIN_VERIFICATION",
          amountPaise: 10000,
          currency: "INR",
          provider: "youpi_pg",
          observedStatus: null,
          settlementStatus: "PENDING_ADMIN_VERIFICATION",
          paymentMethod: "MANUAL_UPI",
          transactionReference: "412345678901",
          utrSubmittedAt: "2026-12-15T12:00:00+00:00",
          createdAt: "2026-12-15T11:55:00+00:00",
          updatedAt: "2026-12-15T12:00:00+00:00",
          lastWebhookAt: null,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await submitPaymentUtr("MAXPREM-1", "412345678901");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payment.status).toBe("PENDING_ADMIN_VERIFICATION");
      expect(res.payment.transactionReference).toBe("412345678901");
    }
    expect(isPendingPaymentStatus("PENDING_ADMIN_VERIFICATION")).toBe(true);
    expect(isTerminalPaymentStatus("RECONCILED")).toBe(true);
  });
});
