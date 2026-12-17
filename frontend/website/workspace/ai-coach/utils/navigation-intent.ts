import { getWorkspaceModule } from "@/workspace/data/modules";
import type { WorkspaceModuleId } from "@/workspace/types/workspace.types";

export type NavigationResolution =
  | { kind: "none" }
  | {
      kind: "navigate";
      moduleId: WorkspaceModuleId;
      label: string;
      confirmation: string;
    }
  | { kind: "clarify"; question: string };

const NAVIGATION_ALIASES: ReadonlyArray<{
  moduleId: WorkspaceModuleId;
  aliases: readonly string[];
}> = [
  { moduleId: "calendar", aliases: ["calendar", "schedule", "month view", "week view", "ಕ್ಯಾಲೆಂಡರ್", "कैलेंडर"] },
  { moduleId: "tasks", aliases: ["tasks", "task list", "task", "to-do", "todos", "to do", "ಟಾಸ್ಕ್", "ಟಾಸ್ಕ್ಸ್", "टास्क", "टास्क्स"] },
  { moduleId: "goals", aliases: ["goals", "goal", "milestones", "ಗುರಿ", "ಗೋಲ್ಸ್", "लक्ष्य", "गोल्स"] },
  { moduleId: "habits", aliases: ["habits", "habit", "routines", "ಅಭ್ಯಾಸ", "ಹ್ಯಾಬಿಟ್", "आदत", "हैबिट"] },
  {
    moduleId: "focus",
    aliases: ["focus sessions", "focus session", "focus timer", "focus mode", "focus", "pomodoro", "deep work", "ಫೋಕಸ್", "फोकस"],
  },
  {
    moduleId: "analytics",
    aliases: ["productivity analytics", "analytics", "insights", "stats", "metrics", "ಅನಾಲಿಟಿಕ್ಸ್", "एनालिटिक्स"],
  },
  {
    moduleId: "ai-coach",
    aliases: ["ai productivity coach", "ai coach", "coach", "assistant"],
  },
  {
    moduleId: "advanced-ai",
    aliases: ["advanced ai", "deep intelligence", "cross workspace ai"],
  },
  { moduleId: "dashboard", aliases: ["dashboard", "home", "overview", "main", "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್", "ಡ್ಯಾಶ್ಬೋರ್ಡ್", "डैशबोर्ड", "होम"] },
];

const NAVIGATION_CMD_RE =
  /^(?:please\s+|can\s+you\s+|could\s+you\s+)?(?:open|show|go\s+to|go|navigate\s+to|navigate|switch\s+to|take\s+me\s+to|view)(?:\s+(?:the|my))?(?:\s+.*)?$|^(?:please\s+)?start\s+focus(?:\s+(?:mode|view|page|timer|sessions?))?[!?. ]*$|(?:open\s+(?:maadu|maadi|karo)|(?:tere|kholo|ಕ್ಯಾಲೆಂಡರ್\s+ತೆರೆ|कैलेंडर\s+खोलो|ಟಾಸ್ಕ್‌ಗಳನ್ನು\s+ತೆರೆ|टास्क\s+खोलो))[!?. ]*$/i;

const DATA_QUALIFIER_RE =
  /\b(overdue|due\s+today|pending|completed|priority|progress|summary|summarize|how\s+many|streaks?|consistency|history|what\s+tasks?|which\s+|scheduled)\b|ಪೆಂಡಿಂಗ್|ಬಾಕಿ|पेंडिंग|बाकी/i;

const MUTATION_PREFIX_RE =
  /^(?:please\s+|can\s+you\s+|could\s+you\s+)?(?:create|add|new|make|schedule|update|edit|change|rename|set|complete|finish|mark|check\s+in|undo|reopen|delete|remove|archive|pause)\b/i;

const NAV_STRIP_PREFIX_RE =
  /^(?:please\s+|can\s+you\s+|could\s+you\s+)?(?:open|show|go\s+to|go|navigate\s+to|navigate|switch\s+to|take\s+me\s+to|view|start)(?:\s+(?:the|my))?\s*/i;

const NAV_STRIP_SUFFIX_RE =
  /\s*(?:open\s+(?:maadu|maadi|karo)|(?:open|show|tere|kholo|ತೆರೆ|खोलो|ओपन\s+करो))[!?. ]*$/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Deterministically resolves workspace navigation commands before hitting Ollama,
 * using authoritative module IDs and labels from `@/workspace/data/modules`.
 */
export function resolveNavigationCommand(prompt: string): NavigationResolution {
  const text = prompt.trim();
  if (!text) return { kind: "none" };
  const lower = text.toLowerCase();

  if (
    !NAVIGATION_CMD_RE.test(lower) ||
    MUTATION_PREFIX_RE.test(lower) ||
    DATA_QUALIFIER_RE.test(lower) ||
    (/^show\b/i.test(lower) &&
      (["my task", "my goal", "my habit", "my event"].some((w) => lower.includes(w)) ||
        /\b(?:what|how)\b/i.test(lower)))
  ) {
    return { kind: "none" };
  }

  let cleaned = text
    .replace(NAV_STRIP_PREFIX_RE, "")
    .replace(NAV_STRIP_SUFFIX_RE, "")
    .trim()
    .replace(/^[.!?,\s]+|[.!?,\s]+$/g, "");
  cleaned = cleaned.replace(/\s+(?:module|page|tab|view|screen|section)$/i, "").trim();
  const targetLower = cleaned.toLowerCase();

  if (
    !targetLower ||
    ["it", "this", "that", "there", "somewhere", "module", "page", "view"].includes(targetLower)
  ) {
    return {
      kind: "clarify",
      question:
        "Which workspace module would you like to open? Available destinations: Dashboard, Tasks, Goals, Habits, Focus sessions, Calendar, Productivity analytics, AI productivity coach, or Advanced AI.",
    };
  }

  const matched: Array<{ moduleId: WorkspaceModuleId; label: string }> = [];
  for (const entry of NAVIGATION_ALIASES) {
    const hits = entry.aliases.some((alias) => {
      if (targetLower === alias) return true;
      if (!/^[a-z0-9\s-]+$/i.test(alias)) return targetLower.includes(alias);
      return new RegExp(`\\b${escapeRegex(alias)}\\b`, "i").test(targetLower);
    });
    if (hits) {
      const meta = getWorkspaceModule(entry.moduleId);
      matched.push({ moduleId: meta.id, label: meta.label });
    }
  }

  if (matched.length === 1) {
    const dest = matched[0];
    return {
      kind: "navigate",
      moduleId: dest.moduleId,
      label: dest.label,
      confirmation: `Opening ${dest.label}...`,
    };
  }

  if (matched.length > 1 && /\b(?:and|or)\b|,/.test(targetLower)) {
    const names = matched.map((m) => m.label).join(", ");
    return {
      kind: "clarify",
      question: `Did you want to open ${names}? I can open one module at a time.`,
    };
  }

  if (matched.length > 1) {
    const dest = matched[0];
    return {
      kind: "navigate",
      moduleId: dest.moduleId,
      label: dest.label,
      confirmation: `Opening ${dest.label}...`,
    };
  }

  return {
    kind: "clarify",
    question: `"${cleaned}" is not a workspace module in MAX. You can open Dashboard, Tasks, Goals, Habits, Focus sessions, Calendar, Productivity analytics, AI productivity coach, or Advanced AI.`,
  };
}
