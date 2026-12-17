import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

import { Button, Container } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { ProtectedRoute, useAuth } from "@/authentication";
import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { AdminPaymentsPage, PremiumGate, PremiumPage, checkAdminAccess, usePremium } from "@/premium";
import { AdvancedAiView, useAdvancedAi } from "@/workspace/advanced-ai";
import { AiCoachView } from "@/workspace/ai-coach/components/AiCoachView";
import { useAiCoach } from "@/workspace/ai-coach/hooks/useAiCoach";
import { AnalyticsView } from "@/workspace/analytics/components/AnalyticsView";
import { useProductivityAnalytics } from "@/workspace/analytics/hooks/useProductivityAnalytics";
import { CalendarView } from "@/workspace/calendar/components/CalendarView";
import { useCalendarEvents } from "@/workspace/calendar/hooks/useCalendarEvents";
import { CustomWorkspaceSetup } from "@/workspace/components/CustomWorkspaceSetup";
import { PullCord } from "@/workspace/components/PullCord";
import { WorkspaceDashboard } from "@/workspace/components/WorkspaceDashboard";
import { WorkspaceManagerModal } from "@/workspace/components/WorkspaceManagerModal";
import { WorkspaceNameEditor } from "@/workspace/components/WorkspaceNameEditor";
import {
  ADMIN_REVIEW_NAV_ID,
  PREMIUM_NAV_ID,
  WorkspaceSidebar,
} from "@/workspace/components/WorkspaceSidebar";
import { WorkspaceThemeProvider } from "@/workspace/context/WorkspaceThemeProvider";
import { getCustomModuleDefinition } from "@/workspace/data/custom-module-catalog";
import { getWorkspaceModule } from "@/workspace/data/modules";
import { FocusView } from "@/workspace/focus/components/FocusView";
import { useFocusSessions } from "@/workspace/focus/hooks/useFocusSessions";
import { GoalsView } from "@/workspace/goals/components/GoalsView";
import { useGoals } from "@/workspace/goals/hooks/useGoals";
import { HabitsView } from "@/workspace/habits/components/HabitsView";
import { useHabits } from "@/workspace/habits/hooks/useHabits";
import { useWorkspaceItems } from "@/workspace/hooks/useWorkspaceItems";
import {
  useWorkspaceSession,
  type UseWorkspaceSessionResult,
} from "@/workspace/hooks/useWorkspaceSession";
import { useWorkspaceTheme } from "@/workspace/hooks/useWorkspaceTheme";
import { FinanceLedgerView } from "@/workspace/modules/FinanceLedgerView";
import { GitHubWorkspaceView } from "@/workspace/modules/GitHubWorkspaceView";
import { ModularTrackerView } from "@/workspace/modules/ModularTrackerView";
import { NotesWorkspaceView } from "@/workspace/modules/NotesWorkspaceView";
import {
  loadWorkspacePreferences,
  sanitizeWorkspaceName,
  saveWorkspacePreferences,
} from "@/workspace/services/workspace-preferences.service";
import { TasksView } from "@/workspace/tasks/components/TasksView";
import { useTasks } from "@/workspace/tasks/hooks/useTasks";
import type { DashboardWidgetId } from "@/workspace/types/workspace.types";

function WorkspaceShell({ session }: { session: UseWorkspaceSessionResult }) {
  const { user, profile, logout } = useAuth();
  const { navigate } = useRouter();
  const { isPremium } = usePremium();
  const { activeThemeConfig, cssVars, density, themeId } = useWorkspaceTheme();

  const uid = user?.uid ?? null;
  const activeWorkspace = session.activeWorkspace!;
  const [workspaceName, setWorkspaceName] = useState<string>(
    () => activeWorkspace.name || loadWorkspacePreferences(uid).name,
  );
  const [activeModule, setActiveModule] = useState<string>("dashboard");
  const [activeCustomPageId, setActiveCustomPageId] = useState<string | null>(null);
  const [editingCustomSetup, setEditingCustomSetup] = useState(
    () => activeWorkspace.kind === "custom" && !activeWorkspace.setupCompleted,
  );
  const [managerOpen, setManagerOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    if (!uid) {
      setIsAdmin(false);
      return;
    }
    void checkAdminAccess().then((allowed) => {
      if (active) setIsAdmin(allowed);
    });
    return () => {
      active = false;
    };
  }, [uid]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setWorkspaceName(activeWorkspace.name || loadWorkspacePreferences(uid).name);
    if (activeWorkspace.kind === "custom" && !activeWorkspace.setupCompleted) {
      setEditingCustomSetup(true);
    } else {
      setEditingCustomSetup(false);
    }
    setActiveModule("dashboard");
    setActiveCustomPageId(null);
  }, [uid, activeWorkspace.id, activeWorkspace.name, activeWorkspace.kind, activeWorkspace.setupCompleted]);

  useEffect(() => {
    if (
      activeWorkspace.kind === "custom" &&
      activeModule !== "dashboard" &&
      activeModule !== "ai-coach" &&
      activeModule !== "advanced-ai" &&
      activeModule !== PREMIUM_NAV_ID &&
      activeModule !== ADMIN_REVIEW_NAV_ID &&
      !activeWorkspace.enabledModules.includes(activeModule)
    ) {
      setActiveModule("dashboard");
    }
  }, [activeWorkspace.kind, activeWorkspace.enabledModules, activeModule]);

  const handleRename = (nextName: string) => {
    const clean = sanitizeWorkspaceName(nextName);
    setWorkspaceName(clean);
    if (activeWorkspace.kind === "prebuilt") {
      saveWorkspacePreferences({ name: clean, themeId }, uid);
    }
    void session.saveWorkspaceSetup({ name: clean });
  };

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const displayName = profile?.displayName || user?.displayName || "MAX Member";
  const specializedMeta = getCustomModuleDefinition(activeModule);
  const activeLabel =
    activeModule === PREMIUM_NAV_ID
      ? "Premium"
      : activeModule === ADMIN_REVIEW_NAV_ID
        ? "Payment Verification"
        : specializedMeta
        ? specializedMeta.label
        : activeModule.startsWith("custom-")
          ? activeModule.replace(/^custom-/, "").replace(/-/g, " ")
          : getWorkspaceModule(
              activeModule as
                | "dashboard"
                | "tasks"
                | "goals"
                | "habits"
                | "focus"
                | "calendar"
                | "analytics"
                | "ai-coach"
                | "advanced-ai",
            ).label;

  const taskState = useTasks(uid);
  const goalState = useGoals(uid, taskState.tasks);
  const habitState = useHabits(uid);
  const focusState = useFocusSessions(uid);
  const calendarState = useCalendarEvents(uid);
  const itemsState = useWorkspaceItems(uid, activeWorkspace.id);
  const analyticsReport = useProductivityAnalytics({
    tasks: taskState.tasks,
    goals: goalState.goals,
    habits: habitState.habits,
    habitCompletions: habitState.completions,
    focusSessions: focusState.sessions,
  });

  const coachState = useAiCoach({
    uid,
    userProfile: uid
      ? {
          uid,
          displayName: profile?.displayName ?? user?.displayName ?? null,
          email: profile?.email ?? user?.email ?? null,
        }
      : null,
    workspaceId: activeWorkspace.id,
    workspaceContext: {
      workspaceId: activeWorkspace.id,
      workspaceName,
      workspaceKind: activeWorkspace.kind,
      selectedProfiles: activeWorkspace.selectedProfiles,
      enabledModules: activeWorkspace.enabledModules,
    },
    tasks: taskState.tasks,
    goals: goalState.goals,
    habits: habitState.habits,
    metricsByHabit: habitState.metricsByHabit,
    focusSessions: focusState.sessions,
    calendarEvents: calendarState.events,
    actionExecutors: {
      tasks: taskState.tasks,
      goals: goalState.goals,
      habits: habitState.habits,
      createTask: taskState.createTask,
      updateTask: taskState.updateTask,
      toggleTaskComplete: taskState.toggleComplete,
      deleteTask: taskState.deleteTask,
      createGoal: goalState.createGoal,
      updateGoal: goalState.updateGoal,
      createHabit: habitState.createHabit,
      updateHabit: habitState.updateHabit,
      completeHabitForDate: habitState.completeForDate,
      undoHabitForDate: habitState.undoForDate,
      createCalendarEvent: calendarState.createEvent,
      navigateToModule: (moduleId) => {
        setActiveModule(moduleId);
        setMobileMenuOpen(false);
      },
    },
  });

  const advancedAiState = useAdvancedAi({
    uid,
    workspaceId: activeWorkspace.id,
    enabled: isPremium && activeModule === "advanced-ai",
    createTask: taskState.createTask,
  });

  const renderSpecializedModuleView = () => {
    const def = getCustomModuleDefinition(activeModule);
    const title = def?.label ?? activeLabel;
    const desc = def?.description ?? "Custom modular workspace capability.";
    const engine = def?.engine ?? "custom";

    if (engine === "notes") {
      return (
        <NotesWorkspaceView
          moduleId={activeModule}
          moduleLabel={title}
          moduleDescription={desc}
          defaultCategory={def?.defaultCategoryTag}
          itemsState={itemsState}
          onBackToDashboard={() => setActiveModule("dashboard")}
        />
      );
    }

    if (engine === "ledger") {
      return (
        <FinanceLedgerView
          moduleId={activeModule}
          moduleLabel={title}
          itemsState={itemsState}
          onBackToDashboard={() => setActiveModule("dashboard")}
        />
      );
    }

    if (engine === "github") {
      return (
        <GitHubWorkspaceView
          integrations={activeWorkspace.integrations}
          onSaveIntegrations={async (next) => {
            await session.saveWorkspaceSetup({ integrations: next });
          }}
          onBackToDashboard={() => setActiveModule("dashboard")}
        />
      );
    }

    return (
      <ModularTrackerView
        moduleId={activeModule}
        moduleLabel={title}
        moduleDescription={desc}
        engineType={engine === "flashcards" ? "flashcards" : engine === "custom" ? "custom" : "tracker"}
        defaultCategory={def?.defaultCategoryTag}
        itemsState={itemsState}
        onBackToDashboard={() => setActiveModule("dashboard")}
      />
    );
  };

  return (
    <div
      data-workspace-theme={activeThemeConfig.themeId}
      data-workspace-density={density}
      style={cssVars as CSSProperties}
      className="theme-workspace workspace-theme-transition flex min-h-screen bg-background text-foreground"
    >
      <WorkspaceSidebar
        activeModule={activeModule}
        onSelectModule={(modId) => {
          if (modId === ADMIN_REVIEW_NAV_ID) {
            navigate("/admin/payments");
            return;
          }
          setEditingCustomSetup(false);
          setActiveCustomPageId(null);
          setActiveModule(modId);
        }}
        visibleModules={
          activeWorkspace.kind === "custom"
            ? ["dashboard", "ai-coach", ...activeWorkspace.enabledModules]
            : undefined
        }
        showGroups={activeWorkspace.sidebarConfig.showGroups}
        compact={activeWorkspace.sidebarConfig.compact}
        customPages={activeWorkspace.kind === "custom" ? activeWorkspace.pages : []}
        activeCustomPageId={activeCustomPageId}
        onSelectCustomPage={(pageId) => {
          setEditingCustomSetup(false);
          setActiveModule("dashboard");
          setActiveCustomPageId(pageId);
        }}
        activeWorkspaceName={workspaceName}
        workspaceCount={session.activeWorkspaces.length}
        onOpenWorkspaceManager={() => setManagerOpen(true)}
        userName={displayName}
        userEmail={user?.email ?? null}
        isPremium={isPremium}
        isAdmin={isAdmin}
        onLogout={handleLogout}
        isLoggingOut={signingOut}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col bg-background-secondary">
        <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
          <Container className="flex h-12 max-w-none items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
                aria-label="Open workspace navigation"
                onClick={() => setMobileMenuOpen(true)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.75}
                  strokeLinecap="round"
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>

              <WorkspaceNameEditor name={workspaceName} onRename={handleRename} />

              <span className="hidden text-muted-foreground/50 sm:inline" aria-hidden="true">
                /
              </span>
              <span className="hidden truncate text-xs font-medium text-muted-foreground sm:inline">
                {activeLabel}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setManagerOpen(true)}
                className="hidden h-7 text-xs sm:inline-flex"
              >
                Workspaces ({session.activeWorkspaces.length})
              </Button>
              <div className="relative h-12 shrink-0">
                <PullCord />
              </div>
            </div>
          </Container>
        </header>

        <main className="flex-1 py-8">
          <Container className="max-w-5xl">
            {activeWorkspace.kind === "custom" &&
            (!activeWorkspace.setupCompleted || editingCustomSetup) ? (
              <CustomWorkspaceSetup
                mode="edit"
                workspace={activeWorkspace}
                submitting={session.submitting}
                error={session.error}
                onSave={async (config) => {
                  const updated = await session.saveWorkspaceSetup(config);
                  if (updated) {
                    setWorkspaceName(updated.name);
                    setEditingCustomSetup(false);
                    setActiveCustomPageId(null);
                    setActiveModule("dashboard");
                  }
                }}
                onCancel={
                  activeWorkspace.setupCompleted ? () => setEditingCustomSetup(false) : undefined
                }
              />
            ) : activeModule === "dashboard" ? (
              <WorkspaceDashboard
                workspace={activeWorkspace}
                customPage={
                  activeCustomPageId
                    ? activeWorkspace.pages.find((p) => p.id === activeCustomPageId) ?? null
                    : null
                }
                workspaceName={workspaceName}
                taskState={taskState}
                goalState={goalState}
                habitState={habitState}
                focusState={focusState}
                calendarEvents={calendarState.events}
                analyticsReport={analyticsReport}
                coachState={coachState}
                workspaceItems={itemsState.items}
                onSelectModule={(modId) => {
                  setActiveCustomPageId(null);
                  setActiveModule(modId);
                }}
                onOpenCustomSetup={
                  activeWorkspace.kind === "custom"
                    ? () => setEditingCustomSetup(true)
                    : undefined
                }
                onSaveWidgetLayout={
                  activeWorkspace.kind === "custom"
                    ? async (nextWidgets) => {
                        await session.saveWorkspaceSetup({
                          widgetConfig: nextWidgets,
                          dashboardWidgets: nextWidgets.map((w) => w.id as DashboardWidgetId),
                        });
                      }
                    : undefined
                }
              />
            ) : activeModule === "tasks" ? (
              <TasksView
                taskState={taskState}
                goals={goalState.goals.map((g) => ({ id: g.id, title: g.title }))}
                onBackToDashboard={() => setActiveModule("dashboard")}
              />
            ) : activeModule === "goals" ? (
              <GoalsView
                goalState={goalState}
                taskState={taskState}
                onBackToDashboard={() => setActiveModule("dashboard")}
              />
            ) : activeModule === "habits" ? (
              <HabitsView
                habitState={habitState}
                onBackToDashboard={() => setActiveModule("dashboard")}
              />
            ) : activeModule === "focus" ? (
              <FocusView
                focusState={focusState}
                tasks={taskState.tasks}
                onBackToDashboard={() => setActiveModule("dashboard")}
              />
            ) : activeModule === "calendar" ? (
              <CalendarView
                calendarState={calendarState}
                tasks={taskState.tasks}
                goals={goalState.goals}
                habits={habitState.habits}
                habitCompletions={habitState.completions}
                focusSessions={focusState.sessions}
                onBackToDashboard={() => setActiveModule("dashboard")}
                onOpenModule={(m) => setActiveModule(m)}
              />
            ) : activeModule === "analytics" ? (
              <AnalyticsView
                report={analyticsReport}
                loading={
                  taskState.loading ||
                  goalState.loading ||
                  habitState.loading ||
                  focusState.loading
                }
                onBackToDashboard={() => setActiveModule("dashboard")}
              />
            ) : activeModule === "ai-coach" ? (
              <AiCoachView
                coachState={coachState}
                onBackToDashboard={() => setActiveModule("dashboard")}
              />
            ) : activeModule === "advanced-ai" ? (
              <PremiumGate
                featureLabel="Advanced AI"
                description="Unlock deeper cross-workspace intelligence, historical pattern analysis, predictive workload warnings, weekly & milestone planning, and effectiveness-tracked strategy."
                highlights={[
                  "Deep Productivity Intelligence — analyze productive time windows & recurring bottlenecks",
                  "Cross-Workspace Intelligence — inspect activity, conflicts & workload across every workspace",
                  "Intelligent Planning — 7-day strategy & goal-to-milestone task breakdowns",
                  "Predictive Insights — overdue risk trends, workload pressure & conflict alerts",
                  "Personalized AI Strategy — baseline recommendations with real outcome tracking",
                ]}
                note="Everyday AI Productivity Coach remains included free for every authenticated user."
                onUpgrade={() => {
                  setActiveCustomPageId(null);
                  setActiveModule(PREMIUM_NAV_ID);
                }}
              >
                <AdvancedAiView
                  advancedState={advancedAiState}
                  goals={goalState.goals}
                  onBackToDashboard={() => setActiveModule("dashboard")}
                  onOpenBasicCoach={() => setActiveModule("ai-coach")}
                />
              </PremiumGate>
            ) : activeModule === PREMIUM_NAV_ID ? (
              <PremiumPage onBackToDashboard={() => setActiveModule("dashboard")} />
            ) : activeModule === ADMIN_REVIEW_NAV_ID && isAdmin ? (
              <AdminPaymentsPage onBackToDashboard={() => setActiveModule("dashboard")} />
            ) : (
              renderSpecializedModuleView()
            )}
          </Container>
        </main>
      </div>

      <WorkspaceManagerModal
        open={managerOpen}
        onClose={() => setManagerOpen(false)}
        session={session}
        userDisplayName={profile?.displayName ?? user?.displayName ?? null}
        onWorkspaceActivated={() => {
          setEditingCustomSetup(false);
          setActiveModule("dashboard");
          setActiveCustomPageId(null);
        }}
      />
    </div>
  );
}

function AuthenticatedWorkspace() {
  const { user, logout } = useAuth();
  const { navigate } = useRouter();
  const session = useWorkspaceSession(user?.uid ?? null);

  useEffect(() => {
    if (session.status === "needs_onboarding") {
      navigate("/onboarding/workspace", { replace: true });
    }
  }, [session.status, navigate]);

  if (session.status === "loading" || session.status === "needs_onboarding") {
    return (
      <div className="min-h-screen bg-[#06110C] text-[#F5F3EF]">
        <SpeederLoader
          variant="fullpage"
          className="text-[#F5F3EF]"
          label={
            session.status === "needs_onboarding"
              ? "Opening workspace setup…"
              : "Loading your MAX workspace…"
          }
        />
      </div>
    );
  }

  if (session.status === "error" || !session.activeWorkspace) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#171717] px-4 text-center text-[#F5F3EF]">
        <div className="max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#06110C] p-6">
          <h1 className="text-lg font-semibold">Unable to initialize workspace</h1>
          <p className="text-xs text-[#D0D0D0]">
            {session.error || "Please retry loading your MAX workspace."}
          </p>
          <div className="flex justify-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => void session.refresh()}
              className="bg-[#A31C1B] text-[#F5F3EF] hover:bg-[#b82221]"
            >
              Retry
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                void logout().then(() => navigate("/login", { replace: true }));
              }}
            >
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceThemeProvider
      uid={user?.uid}
      workspaceId={session.activeWorkspace.id}
      workspaceKind={session.activeWorkspace.kind}
      workspaceThemeConfig={session.activeWorkspace.themeConfig}
      onPersistThemeChange={(nextThemeConfig) => {
        void session.saveWorkspaceSetup({ themeConfig: nextThemeConfig });
      }}
    >
      <WorkspaceShell session={session} />
    </WorkspaceThemeProvider>
  );
}

/** Protected MAX workspace shell mounted at /app. */
export function WorkspacePage() {
  return (
    <ProtectedRoute requireVerifiedEmail>
      <AuthenticatedWorkspace />
    </ProtectedRoute>
  );
}
