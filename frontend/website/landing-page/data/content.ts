import type {
  FeatureItem,
  NavLink,
  SiteConfig,
  TeamMemberPage,
} from "@/landing-page/types/landing";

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
  { id: "our-team", label: "Our Team", href: "#our-team" },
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

export const teamBookMeta = {
  title: "THE MINDS BEHIND MAX",
  coverSubtitle: "Meet the creators of MAX 2.0",
  visionSubtitle: "Four people. One vision. One productivity ecosystem.",
  editionLabel: "MAX 2.0 · COLLECTOR FOLIO",
} as const;

export const teamMemberPages: readonly TeamMemberPage[] = [
  {
    pageNumber: 1,
    id: "shashikant",
    name: "Shashikant",
    role: "Creator & Lead Developer",
    photoSrc: "/images/shashikant.jpeg",
    photoAlt: "Shashikant — Creator & Lead Developer",
    objectPosition: "50% 46%",
    chapterTitle: "Architecture & Local Intelligence",
    folioNote:
      "Designed the end-to-end architecture, web workspace, and local Ollama coaching engine that keep MAX fast, personal, and grounded.",
    contributions: [
      "Overall system architecture and development.",
      "Frontend development and integration.",
      "LLM integration and AI Productivity Coach.",
      "Local AI inference using Ollama.",
    ],
  },
  {
    pageNumber: 2,
    id: "sudeep",
    name: "Sudeep",
    role: "Firebase & Database Integration",
    photoSrc: "/images/sudeep.jpeg",
    photoAlt: "Sudeep — Firebase & Database Integration",
    objectPosition: "50% 4%",
    chapterTitle: "Identity, Sync & Data Security",
    folioNote:
      "Built the authentication boundaries, isolated Firestore schemas, and strict security rules that protect every user's workspaces.",
    contributions: [
      "Firebase Authentication.",
      "Firestore integration.",
      "User data management.",
      "Firebase security rules.",
    ],
  },
  {
    pageNumber: 3,
    id: "srijan",
    name: "Srijan",
    role: "Backend Developer",
    photoSrc: "/images/srijan.jpeg",
    photoAlt: "Srijan — Backend Developer",
    objectPosition: "50% 16%",
    chapterTitle: "API Systems & Processing",
    folioNote:
      "Engineered reliable FastAPI services, clean API contracts, and server-side processing connecting MAX clients cleanly.",
    contributions: [
      "Backend API development.",
      "Server-side functionality.",
      "Frontend and backend API integration.",
      "Backend logic and data processing.",
    ],
  },
  {
    pageNumber: 4,
    id: "yuvaraj",
    name: "Yuvaraj",
    role: "Project Concept & AI Research",
    photoSrc: "/images/yuvaraj.jpeg",
    photoAlt: "Yuvaraj — Project Concept & AI Research",
    objectPosition: "50% 54%",
    chapterTitle: "Vision & Productivity Research",
    folioNote:
      "Shaped MAX's core productivity philosophy, LLM research direction, and cohesive cross-module product workflows.",
    contributions: [
      "Project concept and productivity problem identification.",
      "LLM research and AI-powered productivity ideas.",
      "AI feature planning.",
      "Product workflow and requirements.",
    ],
  },
];
