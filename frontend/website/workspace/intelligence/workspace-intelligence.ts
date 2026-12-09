import type { WorkspaceAutomationConfig } from "@max/types";

export interface WorkspaceIntelligenceCapability {
  id: string;
  label: string;
  description: string;
  status: "active" | "planned";
  automationKey?: keyof WorkspaceAutomationConfig;
}

/**
 * Clean extension registry for MAX Workspace Intelligence features.
 * Clearly separates live Ollama AI Coach from planned intelligence hooks
 * so nothing pretends unimplemented capabilities are active.
 */
export const WORKSPACE_INTELLIGENCE_CAPABILITIES: readonly WorkspaceIntelligenceCapability[] = [
  {
    id: "ai-workspace-assistant",
    label: "AI Workspace Assistant",
    description: "Local Ollama productivity assistant grounded in your live Firestore data.",
    status: "active",
    automationKey: "aiAssistance",
  },
  {
    id: "ai-daily-planner",
    label: "AI Daily Planner",
    description: "Structured daily priority planning using real due dates and focus patterns.",
    status: "planned",
    automationKey: "automaticPlanning",
  },
  {
    id: "smart-task-prioritization",
    label: "Smart Task Prioritization",
    description: "Automated urgency ranking across academic, work, and personal deadlines.",
    status: "planned",
    automationKey: "taskSuggestions",
  },
  {
    id: "rescue-my-day",
    label: "Rescue My Day",
    description: "Overload replanning when too many overdue tasks stack up.",
    status: "planned",
  },
  {
    id: "productivity-insights",
    label: "Productivity Insights",
    description: "Automated trend summaries across tasks, habits, and deep focus.",
    status: "active",
    automationKey: "productivitySummaries",
  },
  {
    id: "procrastination-detection",
    label: "Procrastination Detection",
    description: "Extension hook for spotting repeatedly rescheduled commitments.",
    status: "planned",
  },
  {
    id: "goal-breakdown",
    label: "Goal Breakdown",
    description: "Milestone decomposition hook for complex multi-week goals.",
    status: "planned",
  },
  {
    id: "personal-knowledge-brain",
    label: "Personal Knowledge Brain",
    description: "Cross-linking notes, flashcards, and decision journals.",
    status: "planned",
  },
  {
    id: "context-resume",
    label: "Context Resume",
    description: "Instant restore of active focus timers and module view state.",
    status: "active",
  },
  {
    id: "smart-intervention-engine",
    label: "Smart Intervention Engine",
    description: "Rule-based reminder triggers for deadlines and study blocks.",
    status: "planned",
    automationKey: "smartReminders",
  },
  {
    id: "future-consequence-simulator",
    label: "Future Consequence Simulator",
    description: "Planned workload capacity projection across exam and release dates.",
    status: "planned",
  },
  {
    id: "life-dependency-graph",
    label: "Life Dependency Graph",
    description: "Planned graph linking habits, skills, projects, and outcomes.",
    status: "planned",
  },
] as const;

