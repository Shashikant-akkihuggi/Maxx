import type { WorkspaceModuleMeta } from "@/workspace/types/workspace.types";

/**
 * Authoritative module list for MAX's single pre-built workspace.
 * Every theme shares this exact module surface; no role-specific workspace variants.
 */
export const WORKSPACE_MODULES: readonly WorkspaceModuleMeta[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    group: "Overview",
    description: "Unified entry point across your daily workflow and insights.",
    phaseNote: "Module feeds appear here as productivity modules come online.",
    capabilities: [
      "Unified overview of active modules",
      "Consistent navigation across all five visual themes",
      "Direct access to workflow and intelligence surfaces",
    ],
  },
  {
    id: "tasks",
    label: "Tasks",
    group: "Workflow",
    description: "Capture, prioritize, and organize daily and recurring work.",
    phaseNote: "Active module — Firestore-backed task creation, organization, and completion tracking.",
    capabilities: [
      "Quick inbox capture with priority and due-date sorting",
      "Recurring tasks linked to goals and focus sessions",
      "Local-first storage with conflict-safe sync",
    ],
  },
  {
    id: "goals",
    label: "Goals",
    group: "Workflow",
    description: "Define outcome goals and break them into measurable milestones.",
    phaseNote: "Active module — Firestore-backed goals, milestones, and linked task progress.",
    capabilities: [
      "Outcome goals structured into clear milestones",
      "Direct links between tasks, habits, and target outcomes",
      "Progress derived from real completed work",
    ],
  },
  {
    id: "habits",
    label: "Habits",
    group: "Workflow",
    description: "Track daily and weekly routines without friction.",
    phaseNote: "Active module — Check-ins, frequency streaks, and monthly completion heatmap.",
    capabilities: [
      "Daily and weekly cadence tracking",
      "Consistency history without punitive streak resets",
      "Optional alignment with long-term goals",
    ],
  },
  {
    id: "focus",
    label: "Focus sessions",
    group: "Workflow",
    description: "Run distraction-free deep work blocks linked to your priorities.",
    phaseNote: "Active module — Timestamp-resilient timer, task linking, and focus history.",
    capabilities: [
      "Calm focus timer scoped to a selected task or goal",
      "Session duration logging for reflection",
      "Automatic feed into productivity analytics",
    ],
  },
  {
    id: "calendar",
    label: "Calendar",
    group: "Workflow",
    description: "Plan time blocks and review upcoming commitments in one timeline.",
    phaseNote: "Active module — Monthly, weekly, and daily views integrating all modules.",
    capabilities: [
      "Time-blocked daily and weekly planning",
      "Tasks and focus blocks viewed alongside commitments",
      "Local schedule editing with sync support",
    ],
  },
  {
    id: "analytics",
    label: "Productivity analytics",
    group: "Intelligence",
    description: "Observe real trends across completed tasks, habits, and focus hours.",
    phaseNote: "Active module — Real-time metrics computed directly from Firestore records.",
    capabilities: [
      "Weekly and multi-week attention trends",
      "Correlation across tasks, habits, and deep work",
      "Transparent metrics computed from local data",
    ],
  },
  {
    id: "ai-coach",
    label: "AI productivity coach",
    group: "Intelligence",
    description: "Everyday AI assistant for daily plans, task priorities, goal and habit guidance, and workspace actions.",
    phaseNote: "Active module — Available to all signed-in users via local Ollama when available.",
    capabilities: [
      "Daily planning and task prioritization",
      "Goal, habit, and productivity guidance",
      "Local on-device inference and approved workspace actions",
    ],
  },
  {
    id: "advanced-ai",
    label: "Advanced AI",
    group: "Intelligence",
    description: "Deep historical intelligence, cross-workspace conflict analysis, predictive insights, weekly & milestone planning, and tracked strategy.",
    phaseNote: "Premium module — Verified at the backend boundary against your MAX Premium entitlement.",
    capabilities: [
      "Deep historical & cross-workspace intelligence",
      "Intelligent weekly & goal-milestone planning",
      "Predictive workload warnings & tracked AI strategy",
    ],
  },
] as const;

export function getWorkspaceModule(id: WorkspaceModuleMeta["id"]): WorkspaceModuleMeta {
  return WORKSPACE_MODULES.find((item) => item.id === id) ?? WORKSPACE_MODULES[0];
}
