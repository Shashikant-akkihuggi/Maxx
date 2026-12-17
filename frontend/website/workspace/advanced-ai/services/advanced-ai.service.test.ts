import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AdvancedAiAnalysisResponse } from "@max/contracts";

import { PremiumGate } from "@/premium/components/PremiumGate";
import { PremiumContext } from "@/premium/context/premium-context";
import { AdvancedAiView } from "@/workspace/advanced-ai/components/AdvancedAiView";
import {
  AdvancedAiApiError,
  fetchAdvancedAiAccess,
  requestAdvancedAiAnalysis,
} from "@/workspace/advanced-ai/services/advanced-ai.service";
import { AiCoachView } from "@/workspace/ai-coach/components/AiCoachView";
import { resolveNavigationCommand } from "@/workspace/ai-coach/utils/navigation-intent";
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

function renderWithPremium(isPremium: boolean, node: ReturnType<typeof createElement>): string {
  return renderToStaticMarkup(
    createElement(
      PremiumContext.Provider,
      {
        value: {
          subscription: {
            plan: isPremium ? "premium" : "free",
            status: isPremium ? "active" : "expired",
            purchaseType: "one_time",
            amount: 10000,
            currency: "INR",
            provider: "youpi_pg",
            orderId: isPremium ? "MAXPREM-1" : null,
            transactionReference: null,
            activatedAt: null,
            updatedAt: null,
          },
          isPremium,
          status: "ready",
          error: null,
          refresh: async () => {},
        },
      },
      node,
    ),
  );
}

describe("Basic AI vs Advanced AI UI gating and navigation", () => {
  it("shows Advanced AI under Intelligence in the sidebar for both free and Premium users", () => {
    const baseProps = {
      activeModule: "dashboard",
      onSelectModule: () => {},
      activeWorkspaceName: "My Workspace",
      userName: "Asha",
      userEmail: "asha@example.com",
      onLogout: () => {},
      isLoggingOut: false,
      mobileOpen: false,
      onCloseMobile: () => {},
    };

    const freeSidebar = renderWithPremium(
      false,
      createElement(WorkspaceSidebar, { ...baseProps, isPremium: false }),
    );
    expect(freeSidebar).toContain("AI productivity coach");
    expect(freeSidebar).toContain("Advanced AI");
    expect(freeSidebar).toContain("Free plan");

    const premiumSidebar = renderWithPremium(
      true,
      createElement(WorkspaceSidebar, { ...baseProps, isPremium: true }),
    );
    expect(premiumSidebar).toContain("AI productivity coach");
    expect(premiumSidebar).toContain("Advanced AI");
    expect(premiumSidebar).toContain("Premium");
  });

  it("shows an upgrade explanation on Advanced AI for free users and unlocks for Premium users", () => {
    const freeHtml = renderWithPremium(
      false,
      createElement(PremiumGate, {
        featureLabel: "Advanced AI",
        highlights: ["Deep Productivity Intelligence", "Cross-Workspace Intelligence"],
        note: "Everyday AI Productivity Coach remains included free for every authenticated user.",
        onUpgrade: () => {},
        children: createElement("div", { "data-testid": "advanced-ai-unlocked" }, "Unlocked Content"),
      }),
    );
    expect(freeHtml).toContain("Advanced AI is a Premium feature");
    expect(freeHtml).toContain("Upgrade to Premium");
    expect(freeHtml).toContain("Deep Productivity Intelligence");
    expect(freeHtml).not.toContain("Unlocked Content");

    const premiumHtml = renderWithPremium(
      true,
      createElement(PremiumGate, {
        featureLabel: "Advanced AI",
        onUpgrade: () => {},
        children: createElement("div", { "data-testid": "advanced-ai-unlocked" }, "Unlocked Content"),
      }),
    );
    expect(premiumHtml).toContain("Unlocked Content");
    expect(premiumHtml).not.toContain("Upgrade to Premium");
    expect(premiumHtml).not.toContain("is a Premium feature");
  });

  it("resolves navigation commands cleanly for both AI Coach and Advanced AI", () => {
    const basicNav = resolveNavigationCommand("open ai coach");
    expect(basicNav.kind).toBe("navigate");
    if (basicNav.kind === "navigate") {
      expect(basicNav.moduleId).toBe("ai-coach");
    }

    const advNav = resolveNavigationCommand("open advanced ai");
    expect(advNav.kind).toBe("navigate");
    if (advNav.kind === "navigate") {
      expect(advNav.moduleId).toBe("advanced-ai");
    }
  });

  it("renders Basic AI Coach unlocked for free users and Advanced AI without upgrade prompts for Premium users", () => {
    const coachHtml = renderWithPremium(
      false,
      createElement(AiCoachView, {
        onBackToDashboard: () => {},
        coachState: {
          uid: "user-free",
          workspaceId: "ws-1",
          backendReachable: true,
          modelStatus: {
            available: true,
            ollamaBaseUrl: "http://localhost:11434",
            configuredModel: "qwen2.5:1.5b",
            installedModels: ["qwen2.5:1.5b"],
            modelPresent: true,
            reason: null,
          },
          statusError: null,
          checkingStatus: false,
          observed: {
            todayIso: "2026-12-17",
            totalTasks: 1,
            completedTasks: 0,
            pendingTasks: 1,
            dueTodayTasks: 1,
            overdueTasks: 0,
            overdueTaskTitles: [],
            dueTodayTaskTitles: ["Draft daily plan"],
            activeGoals: 0,
            completedGoals: 0,
            goalSummaries: [],
            activeHabits: 0,
            habitConsistencyPercent: 0,
            topHabitStreak: 0,
            completedFocusSessions: 0,
            totalFocusMinutes: 0,
            dailyFocusMinutes: 0,
            weeklyFocusMinutes: 0,
            observedPatterns: ["1 pending task(s) are scheduled for today (2026-12-17)."],
          },
          turns: [],
          submitting: false,
          refreshStatus: async () => {},
          askCoach: async () => null,
          askCoachStream: async () => null,
          clearConversation: () => {},
        },
      }),
    );

    expect(coachHtml).toContain("AI productivity coach");
    expect(coachHtml).toContain("Generate a daily plan for today.");
    expect(coachHtml).not.toContain("AI productivity coach is a Premium feature");

    const advHtml = renderWithPremium(
      true,
      createElement(AdvancedAiView, {
        onBackToDashboard: () => {},
        onOpenBasicCoach: () => {},
        goals: [],
        advancedState: {
          report: null,
          loading: false,
          error: null,
          premiumDenied: false,
          focusGoalId: null,
          updatingStrategyId: null,
          creatingTaskTitle: null,
          createdTaskTitles: [],
          setFocusGoalId: () => {},
          runAnalysis: async () => {},
          updateStrategy: async () => {},
          createSuggestedTask: async () => true,
        },
      }),
    );

    expect(advHtml).toContain("Advanced AI");
    expect(advHtml).toContain("Premium");
    expect(advHtml).not.toContain("Upgrade to Premium");
  });
});

describe("Advanced AI service backend authorization contract", () => {
  beforeEach(() => {
    getIdTokenMock.mockReset();
    authState.currentUser = { getIdToken: getIdTokenMock };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("propagates 403 PREMIUM_REQUIRED when free/expired user calls /advanced-ai/analyze", async () => {
    getIdTokenMock.mockResolvedValue("token-free-user");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        detail: {
          code: "PREMIUM_REQUIRED",
          message: "Advanced AI requires an active MAX Premium entitlement.",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      requestAdvancedAiAnalysis({
        workspaceId: "ws-1",
        todayIso: "2026-12-17",
      }),
    ).rejects.toMatchObject({
      name: "AdvancedAiApiError",
      status: 403,
      code: "PREMIUM_REQUIRED",
    } satisfies Partial<AdvancedAiApiError>);
  });

  it("returns access status and parsed Advanced AI report for active Premium users", async () => {
    getIdTokenMock.mockResolvedValue("token-premium-user");
    const sampleReport = {
      generatedAt: "2026-12-17T12:00:00+00:00",
      generatedWithAi: true,
      model: "qwen2.5:1.5b",
      unavailableReason: null,
      answer: "Focus on Deploy staging fix first.",
    } as unknown as AdvancedAiAnalysisResponse;

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ hasAccess: true, plan: "premium", status: "active" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => sampleReport,
      });
    vi.stubGlobal("fetch", fetchMock);

    const access = await fetchAdvancedAiAccess();
    expect(access.hasAccess).toBe(true);

    const report = await requestAdvancedAiAnalysis({
      workspaceId: "ws-1",
      todayIso: "2026-12-17",
      prompt: "Build my weekly strategy",
    });
    expect(report.generatedWithAi).toBe(true);
    expect(report.answer).toContain("Deploy staging fix");
  });
});
