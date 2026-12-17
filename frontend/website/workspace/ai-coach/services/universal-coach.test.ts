import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { AiCoachWorkspaceContext } from "@max/contracts";

import { PremiumContext } from "@/premium/context/premium-context";
import { AiCoachView } from "@/workspace/ai-coach/components/AiCoachView";
import type { UseAiCoachResult } from "@/workspace/ai-coach/hooks/useAiCoach";
import { WorkspaceSidebar } from "@/workspace/components/WorkspaceSidebar";

vi.mock("@/lib/firebase", () => ({
  getFirebaseAuth: () => ({ currentUser: null }),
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

function makeBaseCoachState(
  uid: string,
  workspaceContext: AiCoachWorkspaceContext,
): UseAiCoachResult {
  return {
    uid,
    workspaceId: workspaceContext.workspaceId,
    workspaceContext,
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
      totalTasks: 2,
      completedTasks: 1,
      pendingTasks: 1,
      dueTodayTasks: 1,
      overdueTasks: 0,
      overdueTaskTitles: [],
      dueTodayTaskTitles: ["Review priorities"],
      activeGoals: 1,
      completedGoals: 0,
      goalSummaries: [
        {
          title: "Stay consistent",
          status: "active",
          progressPercent: 40,
          targetDate: "2026-12-31",
        },
      ],
      activeHabits: 1,
      habitConsistencyPercent: 80,
      topHabitStreak: 4,
      completedFocusSessions: 1,
      totalFocusMinutes: 25,
      dailyFocusMinutes: 25,
      weeklyFocusMinutes: 50,
      observedPatterns: ["1 pending task(s) are scheduled for today (2026-12-17)."],
    },
    turns: [],
    submitting: false,
    refreshStatus: async () => {},
    askCoach: async () => null,
    askCoachStream: async () => null,
    clearConversation: () => {},
  };
}

describe("Universal AI Productivity Coach integration", () => {
  const sidebarBaseProps = {
    activeModule: "dashboard",
    onSelectModule: () => {},
    activeWorkspaceName: "Test Workspace",
    userName: "Asha",
    userEmail: "asha@example.com",
    onLogout: () => {},
    isLoggingOut: false,
    mobileOpen: false,
    onCloseMobile: () => {},
  };

  it("always includes AI productivity coach in WorkspaceSidebar even when visibleModules omits it", () => {
    const scenarios = [
      { label: "blank custom", visibleModules: ["dashboard"], isPremium: false },
      { label: "student custom", visibleModules: ["dashboard", "tasks", "calendar"], isPremium: false },
      { label: "professional custom", visibleModules: ["dashboard", "tasks", "goals", "focus"], isPremium: false },
      { label: "personal custom", visibleModules: ["dashboard", "habits", "goals"], isPremium: false },
      { label: "prebuilt workspace", visibleModules: undefined, isPremium: false },
      { label: "future premium custom", visibleModules: ["dashboard"], isPremium: true },
    ] as const;

    for (const scenario of scenarios) {
      const html = renderWithPremium(
        scenario.isPremium,
        createElement(WorkspaceSidebar, {
          ...sidebarBaseProps,
          activeWorkspaceName: scenario.label,
          visibleModules: scenario.visibleModules ? [...scenario.visibleModules] : undefined,
          isPremium: scenario.isPremium,
        }),
      );

      expect(html).toContain("AI productivity coach");
      expect(html).toContain("Advanced AI");
    }
  });

  it("renders Basic AI Coach unlocked for Free users with workspace-aware prompts and zero upgrade lock", () => {
    const workspaces: Array<{ ctx: AiCoachWorkspaceContext; expectedSnippet: string; expectedLabel: string }> = [
      {
        ctx: {
          workspaceId: "ws-student",
          workspaceName: "Semester 4",
          workspaceKind: "custom",
          selectedProfiles: ["student"],
          enabledModules: ["tasks", "calendar", "ai-coach"],
        },
        expectedLabel: "student",
        expectedSnippet: "deadlines or exams",
      },
      {
        ctx: {
          workspaceId: "ws-prof",
          workspaceName: "Work HQ",
          workspaceKind: "custom",
          selectedProfiles: ["professional"],
          enabledModules: ["tasks", "goals", "focus", "ai-coach"],
        },
        expectedLabel: "professional",
        expectedSnippet: "work",
      },
      {
        ctx: {
          workspaceId: "ws-personal",
          workspaceName: "Life & Routines",
          workspaceKind: "custom",
          selectedProfiles: ["personal"],
          enabledModules: ["habits", "goals", "ai-coach"],
        },
        expectedLabel: "personal",
        expectedSnippet: "routine",
      },
      {
        ctx: {
          workspaceId: "ws-custom",
          workspaceName: "My Custom Space",
          workspaceKind: "custom",
          selectedProfiles: [],
          enabledModules: ["ai-coach"],
        },
        expectedLabel: "my custom space",
        expectedSnippet: "generate a daily plan for today.",
      },
    ];

    for (const { ctx, expectedLabel, expectedSnippet } of workspaces) {
      const html = renderWithPremium(
        false,
        createElement(AiCoachView, {
          onBackToDashboard: () => {},
          coachState: makeBaseCoachState("free-uid", ctx),
        }),
      );

      const lowerHtml = html.toLowerCase();
      expect(lowerHtml).toContain("ai productivity coach");
      expect(html).toContain('data-testid="ai-coach-workspace-context"');
      expect(lowerHtml).toContain(expectedLabel);
      expect(lowerHtml).toContain(expectedSnippet);
      expect(lowerHtml).not.toContain("ai productivity coach is a premium feature");
      expect(lowerHtml).not.toContain("upgrade to premium");
    }
  });
});
