import { useEffect, useState } from "react";

import { Container } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { ProtectedRoute, useAuth } from "@/authentication";
import { AiCoachView } from "@/workspace/ai-coach/components/AiCoachView";
import { useAiCoach } from "@/workspace/ai-coach/hooks/useAiCoach";
import { AnalyticsView } from "@/workspace/analytics/components/AnalyticsView";
import { useProductivityAnalytics } from "@/workspace/analytics/hooks/useProductivityAnalytics";
import { CalendarView } from "@/workspace/calendar/components/CalendarView";
import { useCalendarEvents } from "@/workspace/calendar/hooks/useCalendarEvents";
import { PullCord } from "@/workspace/components/PullCord";
import { WorkspaceDashboard } from "@/workspace/components/WorkspaceDashboard";
import { WorkspaceNameEditor } from "@/workspace/components/WorkspaceNameEditor";
import { WorkspaceSidebar } from "@/workspace/components/WorkspaceSidebar";
import { WorkspaceThemeProvider } from "@/workspace/context/WorkspaceThemeProvider";
import { getWorkspaceModule } from "@/workspace/data/modules";
import { FocusView } from "@/workspace/focus/components/FocusView";
import { useFocusSessions } from "@/workspace/focus/hooks/useFocusSessions";
import { GoalsView } from "@/workspace/goals/components/GoalsView";
import { useGoals } from "@/workspace/goals/hooks/useGoals";
import { HabitsView } from "@/workspace/habits/components/HabitsView";
import { useHabits } from "@/workspace/habits/hooks/useHabits";
import { useWorkspaceTheme } from "@/workspace/hooks/useWorkspaceTheme";
import {
  loadWorkspacePreferences,
  sanitizeWorkspaceName,
  saveWorkspacePreferences,
} from "@/workspace/services/workspace-preferences.service";
import { TasksView } from "@/workspace/tasks/components/TasksView";
import { useTasks } from "@/workspace/tasks/hooks/useTasks";
import type { WorkspaceModuleId } from "@/workspace/types/workspace.types";

function WorkspaceShell() {
  const { user, profile, logout } = useAuth();
  const { navigate } = useRouter();
  const { themeId } = useWorkspaceTheme();

  const uid = user?.uid ?? null;
  const [workspaceName, setWorkspaceName] = useState<string>(
    () => loadWorkspacePreferences(uid).name,
  );
  const [activeModule, setActiveModule] = useState<WorkspaceModuleId>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setWorkspaceName(loadWorkspacePreferences(uid).name);
  }, [uid]);

  const handleRename = (nextName: string) => {
    const clean = sanitizeWorkspaceName(nextName);
    setWorkspaceName(clean);
    saveWorkspacePreferences({ name: clean, themeId }, uid);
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
  const activeMeta = getWorkspaceModule(activeModule);
  const taskState = useTasks(uid);
  const goalState = useGoals(uid, taskState.tasks);
  const habitState = useHabits(uid);
  const focusState = useFocusSessions(uid);
  const calendarState = useCalendarEvents(uid);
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
    workspaceId: uid ? `ws-${uid}` : "default",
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

  return (
    <div
      data-workspace-theme={themeId}
      className="theme-workspace workspace-theme-transition flex min-h-screen bg-background text-foreground"
    >
      <WorkspaceSidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        userName={displayName}
        userEmail={user?.email ?? null}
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
                {activeMeta.label}
              </span>
            </div>

            <div className="relative h-12 shrink-0">
              <PullCord />
            </div>
          </Container>
        </header>

        <main className="flex-1 py-8">
          <Container className="max-w-5xl">
            {activeModule === "dashboard" ? (
              <WorkspaceDashboard
                workspaceName={workspaceName}
                taskState={taskState}
                goalState={goalState}
                habitState={habitState}
                focusState={focusState}
                calendarEvents={calendarState.events}
                analyticsReport={analyticsReport}
                coachState={coachState}
                onSelectModule={setActiveModule}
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
                onOpenModule={setActiveModule}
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
            ) : (
              <AiCoachView
                coachState={coachState}
                onBackToDashboard={() => setActiveModule("dashboard")}
              />
            )}
          </Container>
        </main>
      </div>
    </div>
  );
}

function AuthenticatedWorkspace() {
  const { user } = useAuth();
  return (
    <WorkspaceThemeProvider uid={user?.uid}>
      <WorkspaceShell />
    </WorkspaceThemeProvider>
  );
}

/** Protected pre-built MAX workspace mounted at /app. */
export function WorkspacePage() {
  return (
    <ProtectedRoute requireVerifiedEmail>
      <AuthenticatedWorkspace />
    </ProtectedRoute>
  );
}
