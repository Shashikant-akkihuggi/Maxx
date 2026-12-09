import type {
  WorkspaceAutomationConfig,
  WorkspaceIntegrationsConfig,
  WorkspaceKind,
  WorkspaceLayoutMode,
  WorkspaceModuleAssignment,
  WorkspacePageConfig,
  WorkspaceProfileType,
  WorkspaceSectionConfig,
  WorkspaceSetupMode,
  WorkspaceSidebarConfig,
  WorkspaceStatus,
  WorkspaceThemeConfig,
  WorkspaceWidgetPlacement,
  WorkspaceWidgetSize,
} from "@max/types";
import { DEFAULT_WORKSPACE_THEME_ID, isAnyWorkspaceThemeId, isWorkspaceThemeId } from "@max/ui";
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";

import { getUserProfile } from "@/authentication/services/profile.service";
import { stripUndefinedDeep } from "@/lib/firestore-serialize";
import { getFirebaseAuth, getFirebaseDb } from "@/lib/firebase";
import { CUSTOM_MODULE_CATALOG } from "@/workspace/data/custom-module-catalog";
import {
  DEFAULT_WORKSPACE_NAME,
  loadWorkspacePreferences,
  sanitizeWorkspaceName,
  saveWorkspacePreferences,
  saveWorkspaceThemePreference,
} from "@/workspace/services/workspace-preferences.service";
import type {
  CustomWorkspaceConfigInput,
  DashboardWidgetId,
  FeatureModuleId,
  UserWorkspaceRecord,
} from "@/workspace/types/workspace.types";
import { buildAutoSelectedWorkspaceConfig } from "@/workspace/utils/module-merger";
import { isValidHexColor, normalizeHex, resolveHybridProfileTheme } from "@/workspace/utils/profile-themes";

const USERS_COLLECTION = "users";
const WORKSPACES_SUBCOLLECTION = "workspaces";

export const PREBUILT_WORKSPACE_ID = "prebuilt-workspace";
export const CUSTOM_WORKSPACE_ID = "custom-workspace";
export const DEFAULT_CUSTOM_WORKSPACE_NAME = "Custom Workspace";
export const MAX_WORKSPACES_PER_USER = 20;

export const ALL_FEATURE_MODULE_IDS: readonly FeatureModuleId[] = [
  "tasks",
  "goals",
  "habits",
  "focus",
  "calendar",
  "analytics",
  "ai-coach",
];

export const ALL_DASHBOARD_WIDGET_IDS: readonly DashboardWidgetId[] = [
  "summary",
  "today-tasks",
  "deadlines",
  "habits-today",
  "focus-timer",
  "activity-chart",
  "ai-coach",
  "module-directory",
  "profile-modules",
  "notes-quick",
];

const LEGACY_DATA_COLLECTIONS = [
  "tasks",
  "goals",
  "habits",
  "focus-sessions",
  "calendar-events",
] as const;

const KNOWN_MODULE_SET = new Set<string>([
  ...ALL_FEATURE_MODULE_IDS,
  ...CUSTOM_MODULE_CATALOG.map((m) => m.id),
]);
const WIDGET_SET = new Set<string>(ALL_DASHBOARD_WIDGET_IDS);
const PROFILE_SET = new Set<string>([
  "student",
  "professional",
  "developer",
  "entrepreneur",
  "personal",
  "blank",
]);

function getDeterministicWorkspaceId(kind: WorkspaceKind): string {
  return kind === "custom" ? CUSTOM_WORKSPACE_ID : PREBUILT_WORKSPACE_ID;
}

function generateWorkspaceId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
  const rand = Math.random().toString(36).slice(2, 8);
  return `ws-${slug || "custom"}-${Date.now().toString(36)}-${rand}`;
}

function normalizeModules(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  return Array.from(
    new Set(
      value.filter(
        (item): item is string =>
          typeof item === "string" &&
          item.trim().length > 0 &&
          item.length <= 64 &&
          (KNOWN_MODULE_SET.has(item) || item.startsWith("custom-")),
      ),
    ),
  ).slice(0, 64);
}

function normalizeProfiles(value: unknown): WorkspaceProfileType[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value.filter(
        (item): item is WorkspaceProfileType =>
          typeof item === "string" && PROFILE_SET.has(item),
      ),
    ),
  ).slice(0, 6);
}

function normalizeModuleConfigs(
  value: unknown,
  enabledModules: string[],
  selectedProfiles: WorkspaceProfileType[],
): WorkspaceModuleAssignment[] {
  const existing = new Map<string, WorkspaceModuleAssignment>();
  if (Array.isArray(value)) {
    value.forEach((raw, idx) => {
      if (!raw || typeof raw !== "object") return;
      const r = raw as Record<string, unknown>;
      if (typeof r.moduleId !== "string" || !r.moduleId.trim()) return;
      const item: WorkspaceModuleAssignment = {
        moduleId: r.moduleId,
        enabled: r.enabled !== false,
        displayOrder: typeof r.displayOrder === "number" ? r.displayOrder : idx,
        contributedBy: normalizeProfiles(r.contributedBy),
      };
      if (typeof r.customCategory === "string" && r.customCategory.trim().length > 0) {
        item.customCategory = r.customCategory.trim();
      }
      existing.set(r.moduleId, item);
    });
  }

  return enabledModules.map((moduleId, idx) => {
    const prev = existing.get(moduleId);
    if (prev) return prev;
    return {
      moduleId,
      enabled: true,
      displayOrder: idx,
      contributedBy: selectedProfiles.filter((p) => p !== "blank"),
    };
  });
}

function normalizeWidgets(value: unknown, fallback: DashboardWidgetId[]): DashboardWidgetId[] {
  if (!Array.isArray(value)) return [...fallback];
  return Array.from(
    new Set(
      value.filter(
        (item): item is DashboardWidgetId => typeof item === "string" && WIDGET_SET.has(item),
      ),
    ),
  );
}

function defaultWidgetSize(id: string): WorkspaceWidgetSize {
  if (id === "summary" || id === "module-directory" || id === "profile-modules") return "lg";
  if (id === "today-tasks" || id === "habits-today" || id === "activity-chart") return "md";
  return "sm";
}

function normalizeWidgetConfig(
  rawConfig: unknown,
  widgets: DashboardWidgetId[],
): WorkspaceWidgetPlacement[] {
  const map = new Map<string, WorkspaceWidgetPlacement>();
  if (Array.isArray(rawConfig)) {
    rawConfig.forEach((entry, idx) => {
      if (!entry || typeof entry !== "object") return;
      const e = entry as Record<string, unknown>;
      if (typeof e.id !== "string" || !WIDGET_SET.has(e.id)) return;
      const size: WorkspaceWidgetSize =
        e.size === "sm" || e.size === "md" || e.size === "lg"
          ? e.size
          : defaultWidgetSize(e.id);
      const order = typeof e.order === "number" && Number.isFinite(e.order) ? e.order : idx;
      const sectionId = typeof e.sectionId === "string" ? e.sectionId : undefined;
      map.set(e.id, sectionId ? { id: e.id, size, order, sectionId } : { id: e.id, size, order });
    });
  }

  return widgets
    .map((id, idx) => {
      const existing = map.get(id);
      const base: WorkspaceWidgetPlacement = {
        id,
        size: existing?.size ?? defaultWidgetSize(id),
        order: existing?.order ?? idx,
      };
      if (existing?.sectionId) base.sectionId = existing.sectionId;
      return base;
    })
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx }));
}

function normalizeSections(value: unknown): WorkspaceSectionConfig[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
    .slice(0, 16)
    .map((s, idx) => ({
      id: typeof s.id === "string" && s.id.trim() ? s.id.trim() : `section-${idx + 1}`,
      title: typeof s.title === "string" && s.title.trim() ? s.title.trim().slice(0, 48) : `Section ${idx + 1}`,
      order: typeof s.order === "number" ? s.order : idx,
      collapsed: s.collapsed === true,
    }));
}

function normalizeCategories(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
        .map((c) => c.trim().slice(0, 32)),
    ),
  ).slice(0, 24);
}

function normalizeAutomationConfig(value: unknown): WorkspaceAutomationConfig {
  if (value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    return {
      aiAssistance: v.aiAssistance === true,
      smartReminders: v.smartReminders === true,
      taskSuggestions: v.taskSuggestions === true,
      automaticPlanning: v.automaticPlanning === true,
      productivitySummaries: v.productivitySummaries !== false,
    };
  }
  return {
    aiAssistance: false,
    smartReminders: false,
    taskSuggestions: false,
    automaticPlanning: false,
    productivitySummaries: true,
  };
}

function normalizeIntegrations(value: unknown): WorkspaceIntegrationsConfig {
  const out: WorkspaceIntegrationsConfig = {};
  if (value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (typeof v.githubUsername === "string" && v.githubUsername.trim()) {
      out.githubUsername = v.githubUsername.trim().slice(0, 64);
    }
    if (typeof v.githubRepo === "string" && v.githubRepo.trim()) {
      out.githubRepo = v.githubRepo.trim().slice(0, 120);
    }
  }
  return out;
}

function normalizeLayout(value: unknown): WorkspaceLayoutMode {
  return value === "compact" || value === "focus" ? value : "standard";
}

function normalizeStatus(value: unknown): WorkspaceStatus {
  return value === "archived" ? "archived" : "active";
}

function normalizeThemeConfig(
  value: unknown,
  fallbackProfiles?: readonly WorkspaceProfileType[],
): WorkspaceThemeConfig {
  if (value && typeof value === "object") {
    const rec = value as Record<string, unknown>;
    const themeId = isAnyWorkspaceThemeId(rec.themeId)
      ? rec.themeId
      : DEFAULT_WORKSPACE_THEME_ID;
    const out: WorkspaceThemeConfig = { themeId };

    if (typeof rec.presetId === "string" && rec.presetId.trim()) {
      out.presetId = rec.presetId.trim().slice(0, 64);
    }
    if (isValidHexColor(rec.accentColor)) out.accentColor = normalizeHex(rec.accentColor);
    if (isValidHexColor(rec.secondaryAccent)) out.secondaryAccent = normalizeHex(rec.secondaryAccent);
    if (isValidHexColor(rec.backgroundColor)) out.backgroundColor = normalizeHex(rec.backgroundColor);
    if (isValidHexColor(rec.surfaceColor)) out.surfaceColor = normalizeHex(rec.surfaceColor);
    if (isValidHexColor(rec.textColor)) out.textColor = normalizeHex(rec.textColor);
    if (rec.colorScheme === "light" || rec.colorScheme === "dark") {
      out.colorScheme = rec.colorScheme;
    }
    if (
      rec.typography === "sans" ||
      rec.typography === "mono" ||
      rec.typography === "academic" ||
      rec.typography === "geometric"
    ) {
      out.typography = rec.typography;
    }
    if (rec.radius === "sharp" || rec.radius === "balanced" || rec.radius === "rounded") {
      out.radius = rec.radius;
    }
    if (rec.density === "compact" || rec.density === "comfortable" || rec.density === "spacious") {
      out.density = rec.density;
    }
    if (typeof rec.isHybrid === "boolean") {
      out.isHybrid = rec.isHybrid;
    }
    if (Array.isArray(rec.contributingProfiles) && rec.contributingProfiles.length > 0) {
      const validProfiles = normalizeProfiles(rec.contributingProfiles);
      if (validProfiles.length > 0) {
        out.contributingProfiles = validProfiles;
      }
    }
    return out;
  }
  if (fallbackProfiles && fallbackProfiles.length > 0) {
    return resolveHybridProfileTheme(fallbackProfiles);
  }
  return { themeId: DEFAULT_WORKSPACE_THEME_ID };
}

function normalizeSidebarConfig(
  value: unknown,
  fallbackPinned: string[],
): WorkspaceSidebarConfig {
  if (value && typeof value === "object") {
    const rec = value as Record<string, unknown>;
    return {
      showGroups: typeof rec.showGroups === "boolean" ? rec.showGroups : true,
      compact: rec.compact === true,
      pinnedModuleIds: normalizeModules(rec.pinnedModuleIds, fallbackPinned).slice(0, 48),
    };
  }
  return {
    showGroups: true,
    compact: false,
    pinnedModuleIds: [...fallbackPinned].slice(0, 48),
  };
}

function normalizePages(value: unknown): WorkspacePageConfig[] {
  if (!Array.isArray(value)) return [];
  const out: WorkspacePageConfig[] = [];
  for (const item of value.slice(0, 12)) {
    if (!item || typeof item !== "object") continue;
    const p = item as Record<string, unknown>;
    const title = typeof p.title === "string" ? p.title.trim().slice(0, 48) : "";
    const id = typeof p.id === "string" && p.id.trim() ? p.id.trim().slice(0, 48) : "";
    if (!title || !id) continue;
    out.push({
      id,
      title,
      layout: normalizeLayout(p.layout),
      widgetIds: normalizeWidgets(p.widgetIds, []),
    });
  }
  return out;
}

/** Deterministic defaults used when Auto-Setup runs without profile context. */
export function buildAutoSetupCustomConfig(
  userDisplayName?: string | null,
  selectedProfiles: readonly WorkspaceProfileType[] = ["student"],
): CustomWorkspaceConfigInput {
  return buildAutoSelectedWorkspaceConfig({
    selectedProfiles: selectedProfiles.length > 0 ? selectedProfiles : ["personal"],
    userDisplayName,
  });
}

function mapWorkspaceDoc(
  uid: string,
  docId: string,
  data: Record<string, unknown>,
): UserWorkspaceRecord {
  const kind: WorkspaceKind = data.kind === "custom" ? "custom" : "prebuilt";
  const defaultModules: string[] = kind === "prebuilt" ? [...ALL_FEATURE_MODULE_IDS] : [];
  const defaultWidgets: DashboardWidgetId[] =
    kind === "prebuilt" ? [...ALL_DASHBOARD_WIDGET_IDS.slice(0, 8)] : [];

  const modules = normalizeModules(data.enabledModules, defaultModules);
  const widgets = normalizeWidgets(data.dashboardWidgets, defaultWidgets);
  const profiles = normalizeProfiles(data.selectedProfiles);

  return {
    id: typeof data.id === "string" && data.id ? data.id : docId,
    ownerId: typeof data.ownerId === "string" && data.ownerId ? data.ownerId : uid,
    name: sanitizeWorkspaceName(
      typeof data.name === "string"
        ? data.name
        : kind === "custom"
          ? DEFAULT_CUSTOM_WORKSPACE_NAME
          : DEFAULT_WORKSPACE_NAME,
    ),
    description:
      typeof data.description === "string" ? data.description.trim().slice(0, 240) : "",
    icon: typeof data.icon === "string" && data.icon.trim() ? data.icon.trim() : kind,
    kind,
    selectedProfiles: profiles,
    setupMode:
      data.setupMode === "manual" || data.setupMode === "auto" ? data.setupMode : undefined,
    status: normalizeStatus(data.status),
    isDefault: data.isDefault === true,
    enabledModules: modules,
    moduleConfigs: normalizeModuleConfigs(data.moduleConfigs, modules, profiles),
    dashboardWidgets: widgets,
    widgetConfig: normalizeWidgetConfig(data.widgetConfig, widgets),
    customSections: normalizeSections(data.customSections),
    customCategories: normalizeCategories(data.customCategories),
    layout: normalizeLayout(data.layout),
    themeConfig: normalizeThemeConfig(
      data.themeConfig,
      kind === "custom" ? profiles : undefined,
    ),
    sidebarConfig: normalizeSidebarConfig(data.sidebarConfig, modules),
    automationConfig: normalizeAutomationConfig(data.automationConfig),
    integrations: normalizeIntegrations(data.integrations),
    pages: normalizePages(data.pages),
    setupCompleted:
      typeof data.setupCompleted === "boolean" ? data.setupCompleted : kind === "prebuilt",
  };
}

function assertAuthenticatedOwner(uid: string): void {
  const currentUser = getFirebaseAuth().currentUser;
  if (!currentUser || currentUser.uid !== uid) {
    throw new Error("Authenticated user session does not match workspace owner.");
  }
}

async function hasLegacyWorkspaceData(uid: string): Promise<boolean> {
  const db = getFirebaseDb();
  const checks = await Promise.all(
    LEGACY_DATA_COLLECTIONS.map((colName) =>
      getDocs(query(collection(db, USERS_COLLECTION, uid, colName), limit(1))),
    ),
  );
  return checks.some((snap) => !snap.empty);
}

export interface InitializeCustomWorkspaceOptions {
  setupMode?: WorkspaceSetupMode;
  config?: Partial<CustomWorkspaceConfigInput>;
  userDisplayName?: string | null;
}

function buildWorkspaceRecordFromInput(params: {
  uid: string;
  wsId: string;
  kind: WorkspaceKind;
  isDefault: boolean;
  customOptions?: InitializeCustomWorkspaceOptions;
}): UserWorkspaceRecord {
  const { uid, wsId, kind, isDefault, customOptions } = params;
  const savedPrefs = loadWorkspacePreferences(uid);

  if (kind === "prebuilt") {
    const modules = [...ALL_FEATURE_MODULE_IDS];
    const widgets = ALL_DASHBOARD_WIDGET_IDS.slice(0, 8) as DashboardWidgetId[];
    return {
      id: wsId,
      ownerId: uid,
      name: savedPrefs.name,
      description: "",
      icon: "prebuilt",
      kind: "prebuilt",
      selectedProfiles: [],
      status: "active",
      isDefault,
      enabledModules: modules,
      moduleConfigs: normalizeModuleConfigs(undefined, modules, []),
      dashboardWidgets: widgets,
      widgetConfig: normalizeWidgetConfig(undefined, widgets),
      customSections: [],
      customCategories: [],
      layout: "standard",
      themeConfig: { themeId: savedPrefs.themeId },
      sidebarConfig: { showGroups: true, compact: false, pinnedModuleIds: modules },
      automationConfig: normalizeAutomationConfig(undefined),
      integrations: {},
      pages: [],
      setupCompleted: true,
    };
  }

  if (customOptions?.setupMode === "auto") {
    const autoCfg =
      customOptions.config && customOptions.config.name
        ? (customOptions.config as CustomWorkspaceConfigInput)
        : buildAutoSetupCustomConfig(
            customOptions.userDisplayName,
            customOptions.config?.selectedProfiles,
          );
    const profiles = normalizeProfiles(autoCfg.selectedProfiles);
    const modules = normalizeModules(autoCfg.enabledModules, []);
    const widgets = normalizeWidgets(autoCfg.dashboardWidgets, []);
    return {
      id: wsId,
      ownerId: uid,
      name: sanitizeWorkspaceName(autoCfg.name),
      description: (autoCfg.description ?? "").trim().slice(0, 240),
      icon: autoCfg.icon || "custom",
      kind: "custom",
      selectedProfiles: profiles,
      setupMode: "auto",
      status: "active",
      isDefault,
      enabledModules: modules,
      moduleConfigs: normalizeModuleConfigs(autoCfg.moduleConfigs, modules, profiles),
      dashboardWidgets: widgets,
      widgetConfig: normalizeWidgetConfig(autoCfg.widgetConfig, widgets),
      customSections: normalizeSections(autoCfg.customSections),
      customCategories: normalizeCategories(autoCfg.customCategories),
      layout: normalizeLayout(autoCfg.layout),
      themeConfig: normalizeThemeConfig(autoCfg.themeConfig, profiles),
      sidebarConfig: normalizeSidebarConfig(autoCfg.sidebarConfig, modules),
      automationConfig: normalizeAutomationConfig(autoCfg.automationConfig),
      integrations: normalizeIntegrations(autoCfg.integrations),
      pages: normalizePages(autoCfg.pages),
      setupCompleted: true,
    };
  }

  const cfg = customOptions?.config;
  const profiles = normalizeProfiles(cfg?.selectedProfiles);
  const modules = normalizeModules(cfg?.enabledModules, []);
  const widgets = normalizeWidgets(cfg?.dashboardWidgets, []);
  const setupMode: WorkspaceSetupMode | undefined =
    customOptions?.setupMode === "manual" ? "manual" : undefined;

  return {
    id: wsId,
    ownerId: uid,
    name: sanitizeWorkspaceName(cfg?.name || DEFAULT_CUSTOM_WORKSPACE_NAME),
    description: typeof cfg?.description === "string" ? cfg.description.trim().slice(0, 240) : "",
    icon: typeof cfg?.icon === "string" && cfg.icon.trim() ? cfg.icon.trim() : "custom",
    kind: "custom",
    selectedProfiles: profiles,
    setupMode,
    status: "active",
    isDefault,
    enabledModules: modules,
    moduleConfigs: normalizeModuleConfigs(cfg?.moduleConfigs, modules, profiles),
    dashboardWidgets: widgets,
    widgetConfig: normalizeWidgetConfig(cfg?.widgetConfig, widgets),
    customSections: normalizeSections(cfg?.customSections),
    customCategories: normalizeCategories(cfg?.customCategories),
    layout: normalizeLayout(cfg?.layout),
    themeConfig: normalizeThemeConfig(cfg?.themeConfig, profiles),
    sidebarConfig: normalizeSidebarConfig(cfg?.sidebarConfig, modules),
    automationConfig: normalizeAutomationConfig(cfg?.automationConfig),
    integrations: normalizeIntegrations(cfg?.integrations),
    pages: normalizePages(cfg?.pages),
    setupCompleted: cfg?.setupCompleted ?? setupMode === "manual",
  };
}

function validateRequiredWorkspacePayload(payload: Record<string, unknown>): void {
  const requiredStrings = ["id", "ownerId", "name", "kind", "status", "layout"] as const;
  for (const field of requiredStrings) {
    if (typeof payload[field] !== "string" || (payload[field] as string).trim().length === 0) {
      throw new Error(`Invalid workspace payload: missing required field '${field}'.`);
    }
  }
  if (typeof payload.isDefault !== "boolean" || typeof payload.setupCompleted !== "boolean") {
    throw new Error("Invalid workspace payload: boolean flags must be defined.");
  }
  if (!Array.isArray(payload.enabledModules) || !Array.isArray(payload.dashboardWidgets)) {
    throw new Error("Invalid workspace payload: module/widget arrays must be defined.");
  }
}

function serializeWorkspaceForFirestore(record: UserWorkspaceRecord): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: record.id,
    ownerId: record.ownerId,
    name: record.name,
    description: record.description,
    icon: record.icon,
    kind: record.kind,
    selectedProfiles: record.selectedProfiles,
    status: record.status,
    isDefault: record.isDefault,
    enabledModules: record.enabledModules,
    moduleConfigs: record.moduleConfigs,
    dashboardWidgets: record.dashboardWidgets,
    widgetConfig: record.widgetConfig,
    customSections: record.customSections,
    customCategories: record.customCategories,
    layout: record.layout,
    themeConfig: record.themeConfig,
    sidebarConfig: record.sidebarConfig,
    automationConfig: record.automationConfig,
    integrations: record.integrations,
    pages: record.pages,
    setupCompleted: record.setupCompleted,
  };
  if (record.setupMode) {
    payload.setupMode = record.setupMode;
  }
  const cleaned = stripUndefinedDeep(payload);
  validateRequiredWorkspacePayload(cleaned);
  return cleaned;
}

function syncWorkspacePrefs(uid: string, record: UserWorkspaceRecord): void {
  saveWorkspaceThemePreference(uid, record.id, record.themeConfig);
  // Keep user-level prebuilt preferences isolated from custom workspace themes.
  if (record.kind === "prebuilt") {
    const currentPrefs = loadWorkspacePreferences(uid);
    const nextThemeId = isWorkspaceThemeId(record.themeConfig?.themeId)
      ? record.themeConfig.themeId
      : currentPrefs.themeId;
    saveWorkspacePreferences({ name: record.name, themeId: nextThemeId }, uid);
  }
}

/**
 * First-time onboarding initialization (idempotent across double-clicks & refreshes).
 */
export async function initializeUserWorkspace(
  uid: string,
  kind: WorkspaceKind,
  customOptions?: InitializeCustomWorkspaceOptions,
): Promise<UserWorkspaceRecord> {
  assertAuthenticatedOwner(uid);
  const currentUser = getFirebaseAuth().currentUser!;
  const db = getFirebaseDb();

  const userRef = doc(db, USERS_COLLECTION, uid);
  const prebuiltRef = doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, PREBUILT_WORKSPACE_ID);
  const customRef = doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, CUSTOM_WORKSPACE_ID);
  const targetId = getDeterministicWorkspaceId(kind);

  const record = await runTransaction(db, async (tx) => {
    const userSnap = await tx.get(userRef);
    const existingPrebuilt = await tx.get(prebuiltRef);
    const existingCustom = await tx.get(customRef);

    const userData = userSnap.exists() ? (userSnap.data() as Record<string, unknown>) : null;
    const activeId =
      userData && typeof userData.activeWorkspaceId === "string"
        ? userData.activeWorkspaceId
        : null;

    if (userData?.onboardingCompleted === true && activeId) {
      const activeRef = doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, activeId);
      const activeSnap =
        activeId === PREBUILT_WORKSPACE_ID
          ? existingPrebuilt
          : activeId === CUSTOM_WORKSPACE_ID
            ? existingCustom
            : await tx.get(activeRef);
      if (activeSnap.exists()) {
        return mapWorkspaceDoc(uid, activeSnap.id, activeSnap.data() as Record<string, unknown>);
      }
    }

    const alreadyCreatedSnap = existingPrebuilt.exists()
      ? existingPrebuilt
      : existingCustom.exists()
        ? existingCustom
        : null;

    let resolvedRecord: UserWorkspaceRecord;
    let resolvedKind: WorkspaceKind = kind;
    let resolvedWsId: string = targetId;

    if (alreadyCreatedSnap) {
      resolvedRecord = mapWorkspaceDoc(
        uid,
        alreadyCreatedSnap.id,
        alreadyCreatedSnap.data() as Record<string, unknown>,
      );
      resolvedKind = resolvedRecord.kind;
      resolvedWsId = resolvedRecord.id;
    } else {
      const initial = buildWorkspaceRecordFromInput({
        uid,
        wsId: targetId,
        kind,
        isDefault: true,
        customOptions,
      });
      const targetRef = kind === "custom" ? customRef : prebuiltRef;
      tx.set(targetRef, {
        ...serializeWorkspaceForFirestore(initial),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      resolvedRecord = initial;
    }

    const providerIds = Array.from(
      new Set(
        currentUser.providerData
          .map((entry) => entry.providerId)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    );

    if (userSnap.exists() && userData) {
      tx.update(userRef, {
        uid: typeof userData.uid === "string" ? userData.uid : uid,
        displayName:
          typeof userData.displayName === "string" || userData.displayName === null
            ? userData.displayName
            : currentUser.displayName ?? null,
        email:
          typeof userData.email === "string" || userData.email === null
            ? userData.email
            : currentUser.email ?? null,
        photoURL:
          typeof userData.photoURL === "string" || userData.photoURL === null
            ? userData.photoURL
            : currentUser.photoURL ?? null,
        providerIds: Array.isArray(userData.providerIds) ? userData.providerIds : providerIds,
        onboardingCompleted: true,
        selectedWorkspaceType: resolvedKind,
        activeWorkspaceId: resolvedWsId,
        completedAt: userData.completedAt ?? serverTimestamp(),
        createdAt: userData.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.set(userRef, {
        uid,
        displayName: currentUser.displayName ?? null,
        email: currentUser.email ?? null,
        photoURL: currentUser.photoURL ?? null,
        providerIds,
        onboardingCompleted: true,
        selectedWorkspaceType: resolvedKind,
        activeWorkspaceId: resolvedWsId,
        completedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return resolvedRecord;
  });

  syncWorkspacePrefs(uid, record);
  return record;
}

/** Creates an additional independent workspace and switches the user to it. */
export async function createAdditionalWorkspace(
  uid: string,
  kind: WorkspaceKind,
  customOptions?: InitializeCustomWorkspaceOptions,
): Promise<UserWorkspaceRecord> {
  assertAuthenticatedOwner(uid);
  const db = getFirebaseDb();
  const listSnap = await getDocs(collection(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION));
  if (listSnap.size >= MAX_WORKSPACES_PER_USER) {
    throw new Error(`Workspace limit reached (maximum ${MAX_WORKSPACES_PER_USER} workspaces).`);
  }

  const baseName =
    customOptions?.config?.name?.trim() ||
    (kind === "prebuilt" ? "MAX Workspace" : DEFAULT_CUSTOM_WORKSPACE_NAME);
  const wsId = generateWorkspaceId(baseName);
  const userRef = doc(db, USERS_COLLECTION, uid);
  const wsRef = doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, wsId);

  const created = await runTransaction(db, async (tx) => {
    const userSnap = await tx.get(userRef);
    const initial = buildWorkspaceRecordFromInput({
      uid,
      wsId,
      kind,
      isDefault: listSnap.empty,
      customOptions,
    });
    tx.set(wsRef, {
      ...serializeWorkspaceForFirestore(initial),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (userSnap.exists()) {
      const uData = userSnap.data() as Record<string, unknown>;
      tx.update(userRef, {
        uid: typeof uData.uid === "string" ? uData.uid : uid,
        displayName: uData.displayName ?? null,
        email: uData.email ?? null,
        photoURL: uData.photoURL ?? null,
        providerIds: Array.isArray(uData.providerIds) ? uData.providerIds : [],
        onboardingCompleted: true,
        selectedWorkspaceType: initial.kind,
        activeWorkspaceId: wsId,
        completedAt: uData.completedAt ?? serverTimestamp(),
        createdAt: uData.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return initial;
  });

  syncWorkspacePrefs(uid, created);
  return created;
}

/** Switches the active workspace safely after verifying ownership & active status. */
export async function switchActiveWorkspace(
  uid: string,
  workspaceId: string,
): Promise<UserWorkspaceRecord> {
  assertAuthenticatedOwner(uid);
  const db = getFirebaseDb();
  const userRef = doc(db, USERS_COLLECTION, uid);
  const wsRef = doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, workspaceId);

  const record = await runTransaction(db, async (tx) => {
    const [userSnap, wsSnap] = await Promise.all([tx.get(userRef), tx.get(wsRef)]);
    if (!wsSnap.exists()) throw new Error("Target workspace does not exist.");
    const wsData = wsSnap.data() as Record<string, unknown>;
    if (wsData.ownerId !== uid) throw new Error("Access denied.");
    if (wsData.status === "archived") {
      throw new Error("Restore an archived workspace before switching to it.");
    }
    const mapped = mapWorkspaceDoc(uid, wsSnap.id, wsData);
    if (userSnap.exists()) {
      const uData = userSnap.data() as Record<string, unknown>;
      tx.update(userRef, {
        uid: typeof uData.uid === "string" ? uData.uid : uid,
        displayName: uData.displayName ?? null,
        email: uData.email ?? null,
        photoURL: uData.photoURL ?? null,
        providerIds: Array.isArray(uData.providerIds) ? uData.providerIds : [],
        onboardingCompleted: true,
        selectedWorkspaceType: mapped.kind,
        activeWorkspaceId: mapped.id,
        completedAt: uData.completedAt ?? serverTimestamp(),
        createdAt: uData.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return mapped;
  });

  syncWorkspacePrefs(uid, record);
  return record;
}

/** Duplicates a workspace configuration cleanly under a new independent ID. */
export async function duplicateWorkspace(
  uid: string,
  sourceWorkspaceId: string,
  newName?: string,
): Promise<UserWorkspaceRecord> {
  assertAuthenticatedOwner(uid);
  const db = getFirebaseDb();
  const listSnap = await getDocs(collection(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION));
  if (listSnap.size >= MAX_WORKSPACES_PER_USER) {
    throw new Error(`Workspace limit reached (maximum ${MAX_WORKSPACES_PER_USER} workspaces).`);
  }

  const srcDoc = listSnap.docs.find((d) => d.id === sourceWorkspaceId);
  if (!srcDoc) throw new Error("Source workspace not found.");
  const src = mapWorkspaceDoc(uid, srcDoc.id, srcDoc.data() as Record<string, unknown>);
  if (src.ownerId !== uid) throw new Error("Access denied.");

  const copyName = sanitizeWorkspaceName(newName || `${src.name} (Copy)`);
  const copyId = generateWorkspaceId(copyName);
  const copyRecord: UserWorkspaceRecord = {
    ...src,
    id: copyId,
    name: copyName,
    status: "active",
    isDefault: false,
  };

  await runTransaction(db, async (tx) => {
    const destRef = doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, copyId);
    tx.set(destRef, {
      ...serializeWorkspaceForFirestore(copyRecord),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  return copyRecord;
}

/** Sets a workspace as the user's default workspace (clearing previous defaults). */
export async function setDefaultWorkspace(
  uid: string,
  workspaceId: string,
): Promise<UserWorkspaceRecord[]> {
  assertAuthenticatedOwner(uid);
  const db = getFirebaseDb();
  const listSnap = await getDocs(collection(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION));
  const target = listSnap.docs.find((d) => d.id === workspaceId);
  if (!target) throw new Error("Workspace not found.");

  const batch = writeBatch(db);
  const updatedList: UserWorkspaceRecord[] = [];
  for (const snap of listSnap.docs) {
    const mapped = mapWorkspaceDoc(uid, snap.id, snap.data() as Record<string, unknown>);
    const nextDefault = snap.id === workspaceId;
    if (mapped.isDefault !== nextDefault) {
      batch.update(snap.ref, {
        isDefault: nextDefault,
        updatedAt: serverTimestamp(),
      });
    }
    updatedList.push({ ...mapped, isDefault: nextDefault });
  }
  await batch.commit();
  return updatedList;
}

/** Archives an active workspace; selects a fallback active workspace if needed. */
export async function archiveWorkspace(
  uid: string,
  workspaceId: string,
): Promise<{ workspaces: UserWorkspaceRecord[]; nextActive: UserWorkspaceRecord }> {
  assertAuthenticatedOwner(uid);
  const db = getFirebaseDb();
  const listSnap = await getDocs(collection(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION));
  const records = listSnap.docs.map((d) =>
    mapWorkspaceDoc(uid, d.id, d.data() as Record<string, unknown>),
  );
  const target = records.find((w) => w.id === workspaceId);
  if (!target) throw new Error("Workspace not found.");

  const remainingActive = records.filter((w) => w.id !== workspaceId && w.status === "active");
  if (remainingActive.length === 0) {
    throw new Error("Keep at least one active workspace before archiving this one.");
  }

  const nextActive = remainingActive.find((w) => w.isDefault) ?? remainingActive[0];
  await runTransaction(db, async (tx) => {
    const userRef = doc(db, USERS_COLLECTION, uid);
    const targetRef = doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, workspaceId);
    const userSnap = await tx.get(userRef);

    tx.update(targetRef, {
      status: "archived",
      isDefault: false,
      updatedAt: serverTimestamp(),
    });
    if (nextActive.id && !nextActive.isDefault && target.isDefault) {
      tx.update(doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, nextActive.id), {
        isDefault: true,
        updatedAt: serverTimestamp(),
      });
    }
    if (userSnap.exists()) {
      const uData = userSnap.data() as Record<string, unknown>;
      if (uData.activeWorkspaceId === workspaceId) {
        tx.update(userRef, {
          uid: typeof uData.uid === "string" ? uData.uid : uid,
          displayName: uData.displayName ?? null,
          email: uData.email ?? null,
          photoURL: uData.photoURL ?? null,
          providerIds: Array.isArray(uData.providerIds) ? uData.providerIds : [],
          onboardingCompleted: true,
          selectedWorkspaceType: nextActive.kind,
          activeWorkspaceId: nextActive.id,
          completedAt: uData.completedAt ?? serverTimestamp(),
          createdAt: uData.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  });

  const nextRecords = records.map((w) =>
    w.id === workspaceId
      ? { ...w, status: "archived" as WorkspaceStatus, isDefault: false }
      : w.id === nextActive.id && target.isDefault
        ? { ...w, isDefault: true }
        : w,
  );
  return { workspaces: nextRecords, nextActive };
}

/** Restores an archived workspace to active status. */
export async function restoreWorkspace(
  uid: string,
  workspaceId: string,
): Promise<UserWorkspaceRecord> {
  assertAuthenticatedOwner(uid);
  const db = getFirebaseDb();
  const wsRef = doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, workspaceId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(wsRef);
    if (!snap.exists()) throw new Error("Workspace not found.");
    const raw = snap.data() as Record<string, unknown>;
    if (raw.ownerId !== uid) throw new Error("Access denied.");
    tx.update(wsRef, {
      status: "active",
      updatedAt: serverTimestamp(),
    });
    return { ...mapWorkspaceDoc(uid, snap.id, raw), status: "active" };
  });
}

/** Deletes a workspace after confirmation; preserves at least one active fallback when available. */
export async function deleteWorkspace(
  uid: string,
  workspaceId: string,
): Promise<{ remaining: UserWorkspaceRecord[]; nextActive: UserWorkspaceRecord | null }> {
  assertAuthenticatedOwner(uid);
  const db = getFirebaseDb();
  const listSnap = await getDocs(collection(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION));
  const records = listSnap.docs.map((d) =>
    mapWorkspaceDoc(uid, d.id, d.data() as Record<string, unknown>),
  );
  const target = records.find((w) => w.id === workspaceId);
  if (!target) throw new Error("Workspace not found.");

  const remaining = records.filter((w) => w.id !== workspaceId);
  const remainingActive = remaining.filter((w) => w.status === "active");
  const nextActive =
    remainingActive.find((w) => w.isDefault) ?? remainingActive[0] ?? null;

  await runTransaction(db, async (tx) => {
    const userRef = doc(db, USERS_COLLECTION, uid);
    const targetRef = doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, workspaceId);
    const userSnap = await tx.get(userRef);

    if (nextActive && target.isDefault && !nextActive.isDefault) {
      tx.update(doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, nextActive.id), {
        isDefault: true,
        updatedAt: serverTimestamp(),
      });
    }

    if (userSnap.exists()) {
      const uData = userSnap.data() as Record<string, unknown>;
      if (nextActive && uData.activeWorkspaceId === workspaceId) {
        tx.update(userRef, {
          uid: typeof uData.uid === "string" ? uData.uid : uid,
          displayName: uData.displayName ?? null,
          email: uData.email ?? null,
          photoURL: uData.photoURL ?? null,
          providerIds: Array.isArray(uData.providerIds) ? uData.providerIds : [],
          onboardingCompleted: true,
          selectedWorkspaceType: nextActive.kind,
          activeWorkspaceId: nextActive.id,
          completedAt: uData.completedAt ?? serverTimestamp(),
          createdAt: uData.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    tx.delete(targetRef);
  });

  return { remaining, nextActive };
}

export interface WorkspaceBootstrapResult {
  status: "needs_onboarding" | "ready";
  activeWorkspace: UserWorkspaceRecord | null;
  workspaces: UserWorkspaceRecord[];
}

/** Resolves onboarding status, legacy auto-migration, and active workspace. */
export async function resolveUserWorkspaceBootstrap(
  uid: string,
): Promise<WorkspaceBootstrapResult> {
  assertAuthenticatedOwner(uid);
  const db = getFirebaseDb();

  const [profile, workspacesSnap] = await Promise.all([
    getUserProfile(uid),
    getDocs(collection(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION)),
  ]);

  const workspaces = workspacesSnap.docs.map((d) =>
    mapWorkspaceDoc(uid, d.id, d.data() as Record<string, unknown>),
  );
  const activeWorkspaces = workspaces.filter((w) => w.status === "active");

  if (profile?.onboardingCompleted && activeWorkspaces.length > 0) {
    const matched =
      (profile.activeWorkspaceId &&
        activeWorkspaces.find((w) => w.id === profile.activeWorkspaceId)) ||
      activeWorkspaces.find((w) => w.isDefault) ||
      activeWorkspaces[0];
    if (matched) {
      syncWorkspacePrefs(uid, matched);
      return { status: "ready", activeWorkspace: matched, workspaces };
    }
  }

  if (activeWorkspaces.length > 0) {
    const existing = activeWorkspaces.find((w) => w.isDefault) ?? activeWorkspaces[0];
    const finalized = await initializeUserWorkspace(uid, existing.kind);
    return {
      status: "ready",
      activeWorkspace: finalized,
      workspaces: workspaces.length > 0 ? workspaces : [finalized],
    };
  }

  const hasExistingData = await hasLegacyWorkspaceData(uid);
  if (hasExistingData) {
    const migrated = await initializeUserWorkspace(uid, "prebuilt");
    return { status: "ready", activeWorkspace: migrated, workspaces: [migrated] };
  }

  return { status: "needs_onboarding", activeWorkspace: null, workspaces: [] };
}

/** Updates workspace configuration atomically with owner verification. */
export async function updateWorkspaceConfig(
  uid: string,
  workspaceId: string,
  updates: Partial<CustomWorkspaceConfigInput>,
): Promise<UserWorkspaceRecord> {
  assertAuthenticatedOwner(uid);
  const db = getFirebaseDb();
  const wsRef = doc(db, USERS_COLLECTION, uid, WORKSPACES_SUBCOLLECTION, workspaceId);

  const updated = await runTransaction(db, async (tx) => {
    const snap = await tx.get(wsRef);
    if (!snap.exists()) {
      throw new Error("Workspace could not be found.");
    }
    const raw = snap.data() as Record<string, unknown>;
    if (raw.ownerId !== uid) {
      throw new Error("You do not have permission to update this workspace.");
    }
    const current = mapWorkspaceDoc(uid, snap.id, raw);
    const nextProfiles =
      updates.selectedProfiles !== undefined
        ? normalizeProfiles(updates.selectedProfiles)
        : current.selectedProfiles;
    const nextModules =
      updates.enabledModules !== undefined
        ? normalizeModules(updates.enabledModules, [])
        : current.enabledModules;
    const nextWidgets =
      updates.dashboardWidgets !== undefined
        ? normalizeWidgets(updates.dashboardWidgets, [])
        : current.dashboardWidgets;

    const next: UserWorkspaceRecord = {
      ...current,
      name: updates.name !== undefined ? sanitizeWorkspaceName(updates.name) : current.name,
      description:
        updates.description !== undefined
          ? updates.description.trim().slice(0, 240)
          : current.description,
      icon:
        updates.icon !== undefined && updates.icon.trim()
          ? updates.icon.trim().slice(0, 32)
          : current.icon,
      selectedProfiles: nextProfiles,
      setupMode: updates.setupMode ?? current.setupMode,
      enabledModules: nextModules,
      moduleConfigs:
        updates.moduleConfigs !== undefined
          ? normalizeModuleConfigs(updates.moduleConfigs, nextModules, nextProfiles)
          : normalizeModuleConfigs(current.moduleConfigs, nextModules, nextProfiles),
      dashboardWidgets: nextWidgets,
      widgetConfig:
        updates.widgetConfig !== undefined
          ? normalizeWidgetConfig(updates.widgetConfig, nextWidgets)
          : normalizeWidgetConfig(current.widgetConfig, nextWidgets),
      customSections:
        updates.customSections !== undefined
          ? normalizeSections(updates.customSections)
          : current.customSections,
      customCategories:
        updates.customCategories !== undefined
          ? normalizeCategories(updates.customCategories)
          : current.customCategories,
      layout: updates.layout !== undefined ? normalizeLayout(updates.layout) : current.layout,
      themeConfig:
        updates.themeConfig !== undefined
          ? normalizeThemeConfig(updates.themeConfig)
          : current.themeConfig,
      sidebarConfig:
        updates.sidebarConfig !== undefined
          ? normalizeSidebarConfig(updates.sidebarConfig, nextModules)
          : current.sidebarConfig,
      automationConfig:
        updates.automationConfig !== undefined
          ? normalizeAutomationConfig(updates.automationConfig)
          : current.automationConfig,
      integrations:
        updates.integrations !== undefined
          ? normalizeIntegrations(updates.integrations)
          : current.integrations,
      pages: updates.pages !== undefined ? normalizePages(updates.pages) : current.pages,
      setupCompleted:
        updates.setupCompleted !== undefined ? updates.setupCompleted : current.setupCompleted,
    };

    tx.update(wsRef, {
      ...serializeWorkspaceForFirestore(next),
      createdAt: raw.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return next;
  });

  if (updates.name !== undefined || updates.themeConfig !== undefined) {
    syncWorkspacePrefs(uid, updated);
  }

  return updated;
}
