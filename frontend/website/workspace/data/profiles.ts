import type { WorkspaceProfileType } from "@/workspace/types/workspace.types";

export interface WorkspaceProfileOption {
  id: WorkspaceProfileType;
  numberLabel: string;
  title: string;
  shortLabel: string;
  description: string;
  accentHex: string;
  defaultCategory: string;
  listedModules: readonly string[];
  previewHighlights: readonly string[];
}

export const WORKSPACE_PROFILE_OPTIONS: readonly WorkspaceProfileOption[] = [
  {
    id: "student",
    numberLabel: "OPTION 01",
    title: "Student Workspace",
    shortLabel: "Student",
    description:
      "Everything you need to organize your academic life, manage exams and achieve your learning goals.",
    accentHex: "#10B981",
    defaultCategory: "Academic",
    listedModules: [
      "Study Planner",
      "Subject Manager",
      "Exam Countdown",
      "Assignment Tracker",
      "Syllabus Tracker",
      "Notes and Resources",
      "Revision Scheduler",
      "Study Timer",
      "Spaced Repetition",
      "Flashcards",
      "Learning Roadmaps",
      "Academic Goals",
      "Study Analytics",
      "Question Paper Organizer",
      "Academic Calendar",
    ],
    previewHighlights: ["Exam Countdown", "Study Planner", "Flashcards & Revision", "Academic Goals"],
  },
  {
    id: "professional",
    numberLabel: "OPTION 02",
    title: "Professional Workspace",
    shortLabel: "Professional",
    description:
      "Organize your professional responsibilities, manage projects and improve your career.",
    accentHex: "#0EA5E9",
    defaultCategory: "Work",
    listedModules: [
      "Work Task Manager",
      "Project Management",
      "Meeting Planner",
      "Work Calendar",
      "Deadline Tracker",
      "Workload Management",
      "Professional Goals",
      "Career Development",
      "Performance Analytics",
      "Weekly Work Reports",
      "Work Notes",
      "Email-to-Task Integration",
      "Time Tracking",
      "Priority Management",
    ],
    previewHighlights: ["Project Management", "Meeting Planner", "Workload Balance", "Career Growth"],
  },
  {
    id: "developer",
    numberLabel: "OPTION 03",
    title: "Developer Workspace",
    shortLabel: "Developer",
    description:
      "A dedicated environment for developers to manage coding activities, technical learning and software projects.",
    accentHex: "#8B5CF6",
    defaultCategory: "Engineering",
    listedModules: [
      "Coding Projects",
      "GitHub Integration",
      "Repository Tracker",
      "Commit Activity",
      "Issue Tracker",
      "Bug Tracker",
      "Development Roadmap",
      "Coding Goals",
      "DSA Practice Tracker",
      "Technical Learning Tracker",
      "Portfolio Manager",
      "Coding Session Timer",
      "Project Milestones",
      "Development Analytics",
      "Technical Notes",
    ],
    previewHighlights: ["GitHub Integration", "Coding Projects", "DSA Tracker", "Issue & Bug Tracker"],
  },
  {
    id: "entrepreneur",
    numberLabel: "OPTION 04",
    title: "Entrepreneur Workspace",
    shortLabel: "Entrepreneur",
    description:
      "Manage business ideas, projects, opportunities and entrepreneurial activities.",
    accentHex: "#F59E0B",
    defaultCategory: "Business",
    listedModules: [
      "Business Goals",
      "Idea Management",
      "Business Projects",
      "Project Milestones",
      "Team Task Management",
      "Opportunity Tracker",
      "Business Calendar",
      "Decision Journal",
      "Business Notes",
      "Revenue and Expense Tracking",
      "Business Analytics",
      "Strategy Planner",
      "Product Development Tracker",
      "Risk Management",
      "Business Reports",
    ],
    previewHighlights: ["Idea Pipeline", "Revenue & Expenses", "Decision Journal", "Strategy Planner"],
  },
  {
    id: "personal",
    numberLabel: "OPTION 05",
    title: "Personal Life Workspace",
    shortLabel: "Personal Life",
    description:
      "Build better routines, track your personal growth and organize everything outside work.",
    accentHex: "#A31C1B",
    defaultCategory: "Personal",
    listedModules: [
      "Daily Planner",
      "Habit Tracker",
      "Personal Goals",
      "Life Timeline",
      "Journal",
      "Personal Projects",
      "Routine Manager",
      "Focus Sessions",
      "Personal Notes",
      "Reading Tracker",
      "Fitness Routine Tracker",
      "Skill Development",
      "Life Balance Dashboard",
      "Personal Analytics",
      "Achievement Tracker",
    ],
    previewHighlights: ["Journal & Timeline", "Habit Routines", "Reading & Fitness", "Life Balance"],
  },
  {
    id: "blank",
    numberLabel: "OPTION 06",
    title: "Blank Workspace",
    shortLabel: "Blank",
    description:
      "Nothing predefined. Start from zero and create your own productivity environment.",
    accentHex: "#94A3B8",
    defaultCategory: "General",
    listedModules: [
      "Custom Modules",
      "Custom Sections & Categories",
      "Drag-and-Drop Dashboard",
      "Flexible Workflows",
    ],
    previewHighlights: ["Starts at zero", "Full modular builder", "Combinable with any profile", "Custom categories"],
  },
] as const;

export function getWorkspaceProfileOption(id: WorkspaceProfileType): WorkspaceProfileOption {
  return WORKSPACE_PROFILE_OPTIONS.find((p) => p.id === id) ?? WORKSPACE_PROFILE_OPTIONS[5];
}

