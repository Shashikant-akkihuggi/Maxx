import type { WorkspaceAutomationConfig } from "@max/types";
import { CUSTOM_MODULE_CATALOG } from "@/workspace/data/custom-module-catalog";
import { getWorkspaceProfileOption } from "@/workspace/data/profiles";
import type {
  CustomWorkspaceConfigInput,
  DashboardWidgetId,
  MergedModuleEntry,
  ModuleMergeResult,
  WorkspaceModuleAssignment,
  WorkspaceProfileType,
  WorkspaceWidgetPlacement,
} from "@/workspace/types/workspace.types";

/**
 * Intelligently merges multiple selected workspace profiles into one unified
 * module set:
 * - Deduplicates shared core capabilities (Task Manager, Calendar, Focus Timer, etc.)
 *   and tracks every contributing profile.
 * - Preserves distinct domain modules (Study Planner, Coding Projects, Journal, etc.)
 *   without merging unrelated features.
 * - Keeps Blank Workspace genuinely empty when selected alone.
 */
export function mergeWorkspaceProfiles(
  selectedProfiles: readonly WorkspaceProfileType[],
): ModuleMergeResult {
  const uniqueProfiles = Array.from(new Set(selectedProfiles));
  const nonBlankProfiles = uniqueProfiles.filter((p) => p !== "blank");

  if (nonBlankProfiles.length === 0) {
    return {
      mergedModules: [],
      sharedModules: [],
      profileSpecificModules: {},
      duplicateMergesDetected: [],
      suggestedWidgets: [],
      suggestedCategories: [],
    };
  }

  const mergedModules: MergedModuleEntry[] = [];
  const sharedModules: MergedModuleEntry[] = [];
  const profileSpecificModules: Partial<Record<WorkspaceProfileType, MergedModuleEntry[]>> = {};
  const duplicateMergesDetected: ModuleMergeResult["duplicateMergesDetected"] = [];

  let order = 0;
  for (const mod of CUSTOM_MODULE_CATALOG) {
    const contributors = nonBlankProfiles.filter((p) => mod.profiles.includes(p));
    if (contributors.length === 0) continue;

    const isDuplicateMerged = contributors.length > 1;
    const entry: MergedModuleEntry = {
      module: mod,
      contributedBy: contributors,
      enabled: true,
      isDuplicateMerged,
      displayOrder: order++,
    };

    mergedModules.push(entry);

    if (mod.scopeGroup === "shared") {
      sharedModules.push(entry);
      if (isDuplicateMerged) {
        duplicateMergesDetected.push({
          moduleId: mod.id,
          label: mod.label,
          mergedFromProfiles: contributors,
        });
      }
    } else {
      const groupList = profileSpecificModules[mod.scopeGroup] ?? [];
      groupList.push(entry);
      profileSpecificModules[mod.scopeGroup] = groupList;
    }
  }

  const suggestedCategories = Array.from(
    new Set(nonBlankProfiles.map((p) => getWorkspaceProfileOption(p).defaultCategory)),
  );

  const suggestedWidgets: DashboardWidgetId[] = [
    "summary",
    "today-tasks",
    "habits-today",
    "focus-timer",
    "deadlines",
    "profile-modules",
    "activity-chart",
    "module-directory",
  ];

  return {
    mergedModules,
    sharedModules,
    profileSpecificModules,
    duplicateMergesDetected,
    suggestedWidgets,
    suggestedCategories,
  };
}

/**
 * Generates an Auto Select configuration ("Auto Select — Let MAX Decide")
 * over the merged profiles: picks essential shared + profile-specific modules,
 * sets clean dashboard widgets, categories, sections, and default theme without
 * activating external accounts or fabricating sample records.
 */
export function buildAutoSelectedWorkspaceConfig(params: {
  selectedProfiles: readonly WorkspaceProfileType[];
  userDisplayName?: string | null;
}): CustomWorkspaceConfigInput {
  const uniqueProfiles = Array.from(new Set(params.selectedProfiles));
  const nonBlank = uniqueProfiles.filter((p) => p !== "blank");
  const merge = mergeWorkspaceProfiles(uniqueProfiles);

  const firstToken =
    typeof params.userDisplayName === "string"
      ? params.userDisplayName.trim().split(/\s+/)[0]
      : "";

  let generatedName = "Custom Workspace";
  if (nonBlank.length === 1) {
    const label = getWorkspaceProfileOption(nonBlank[0]).shortLabel;
    generatedName = firstToken ? `${firstToken}'s ${label}` : `${label} Workspace`;
  } else if (nonBlank.length === 2) {
    const l1 = getWorkspaceProfileOption(nonBlank[0]).shortLabel;
    const l2 = getWorkspaceProfileOption(nonBlank[1]).shortLabel;
    generatedName = `${l1} + ${l2}`;
  } else if (nonBlank.length >= 3) {
    generatedName = firstToken ? `${firstToken}'s MAX Universe` : "Hybrid Workspace";
  }

  if (nonBlank.length === 0) {
    return {
      name: "Blank Workspace",
      description: "Empty custom workspace ready for your modules and layout.",
      icon: "sparkles",
      selectedProfiles: ["blank"],
      setupMode: "auto",
      enabledModules: [],
      moduleConfigs: [],
      dashboardWidgets: [],
      widgetConfig: [],
      customSections: [],
      customCategories: [],
      layout: "standard",
      themeConfig: { themeId: "obsidian-crimson", accentColor: "#A31C1B", colorScheme: "dark" },
      sidebarConfig: { showGroups: true, compact: false, pinnedModuleIds: [] },
      automationConfig: {
        aiAssistance: false,
        smartReminders: false,
        taskSuggestions: false,
        automaticPlanning: false,
        productivitySummaries: false,
      },
      pages: [],
      setupCompleted: true,
    };
  }

  const essentialEntries = merge.mergedModules.filter((entry) => entry.module.autoSelectEssential);
  const enabledModules = essentialEntries.map((entry) => entry.module.id);
  const moduleConfigs: WorkspaceModuleAssignment[] = essentialEntries.map((entry, idx) => ({
    moduleId: entry.module.id,
    enabled: true,
    displayOrder: idx,
    contributedBy: entry.contributedBy,
    ...(entry.module.defaultCategoryTag
      ? { customCategory: entry.module.defaultCategoryTag }
      : {}),
  }));

  const widgets: DashboardWidgetId[] = [
    "summary",
    "today-tasks",
    ...(enabledModules.includes("habits") ? (["habits-today"] as DashboardWidgetId[]) : []),
    ...(enabledModules.includes("focus") ? (["focus-timer"] as DashboardWidgetId[]) : []),
    "deadlines",
    "profile-modules",
    ...(enabledModules.includes("analytics") ? (["activity-chart"] as DashboardWidgetId[]) : []),
    "module-directory",
  ];

  const widgetConfig: WorkspaceWidgetPlacement[] = widgets.map((id, idx) => ({
    id,
    size: id === "summary" || id === "profile-modules" || id === "module-directory" ? "lg" : "md",
    order: idx,
  }));

  const primaryProfile = getWorkspaceProfileOption(nonBlank[0]);
  const automationConfig: WorkspaceAutomationConfig = {
    aiAssistance: enabledModules.includes("ai-coach"),
    smartReminders: true,
    taskSuggestions: true,
    automaticPlanning: false,
    productivitySummaries: true,
  };

  return {
    name: generatedName.slice(0, 48),
    description: `Unified ${nonBlank.map((p) => getWorkspaceProfileOption(p).shortLabel).join(" + ")} productivity workspace.`,
    icon: nonBlank[0],
    selectedProfiles: uniqueProfiles,
    setupMode: "auto",
    enabledModules,
    moduleConfigs,
    dashboardWidgets: widgets,
    widgetConfig,
    customSections: [
      { id: "core-workflow", title: "Core Workflow", order: 0 },
      { id: "domain-hub", title: "Domain Modules", order: 1 },
    ],
    customCategories: merge.suggestedCategories,
    layout: "standard",
    themeConfig: {
      themeId: nonBlank[0] === "developer" ? "midnight-steel" : "obsidian-crimson",
      accentColor: primaryProfile.accentHex,
      colorScheme: "dark",
    },
    sidebarConfig: {
      showGroups: true,
      compact: false,
      pinnedModuleIds: enabledModules,
    },
    automationConfig,
    pages: [],
    setupCompleted: true,
  };
}

