import type { FeatureItem, NavLink, SiteConfig } from "@/landing-page/types/landing";

/** Brand + optional external links. GitHub/docs links render only when set. */
export const siteConfig: SiteConfig = {
  name: "MAX",
};

/** Primary navigation, reused by the navbar and the footer. */
export const navLinks: NavLink[] = [
  { id: "features", label: "Features", href: "#features" },
  { id: "how-it-works", label: "How it works", href: "#how-it-works" },
  { id: "ai-coach", label: "AI Coach", href: "#ai-coach" },
  { id: "privacy", label: "Privacy", href: "#privacy" },
];

/** Destinations for authentication navigation. */
export const signInHref = "/login";
export const getStartedHref = "/signup";

/**
 * The five productivity pillars. Each renders with its own bespoke visual in
 * the product-features section — deliberately not a uniform card grid.
 */
export const features: FeatureItem[] = [
  {
    kind: "tasks",
    eyebrow: "Task management",
    title: "One trustworthy source of work.",
    description:
      "Capture everything, then organise it without losing context. Tasks live beside the projects, goals and habits they belong to.",
    points: [
      "A quick inbox to capture, then sort",
      "Priorities, due dates and dependencies",
      "Recurring work that stays out of the way",
    ],
  },
  {
    kind: "goals",
    eyebrow: "Goal management",
    title: "Goals that stay connected to the work.",
    description:
      "Define the outcome, break it into milestones, and see how the tasks and habits you complete move it forward.",
    points: [
      "Outcome goals with measurable milestones",
      "Tasks and habits linked to the goal they serve",
      "Progress that reflects real activity",
    ],
  },
  {
    kind: "habits",
    eyebrow: "Habit tracking",
    title: "Consistency you can build on.",
    description:
      "Small habits, tracked without friction. MAX shows streaks and momentum so consistency becomes visible, not a guess.",
    points: [
      "Daily and weekly habits with streaks",
      "Gentle reminders — recovery, not guilt",
      "Habits attached to the goals they support",
    ],
  },
  {
    kind: "focus",
    eyebrow: "Focus management",
    title: "Deep work, protected.",
    description:
      "Start a session, protect the time, and let MAX record what you actually focused on so review is effortless.",
    points: [
      "A calm focus timer with named sessions",
      "Session review that respects your attention",
      "Focus time connected to tasks and goals",
    ],
  },
  {
    kind: "analytics",
    eyebrow: "Productivity analytics",
    title: "Understand your patterns.",
    description:
      "See how tasks, habits and focus move together over time — the signals that help you adjust, without vanity metrics.",
    points: [
      "Trends across tasks, habits and focus",
      "Where your attention actually goes",
      "Signals you can act on",
    ],
  },
];
