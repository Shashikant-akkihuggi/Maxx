import { useMemo, useState } from "react";
import type { FormEvent } from "react";

import type {
  WorkspaceAutomationConfig,
  WorkspaceLayoutMode,
  WorkspaceModuleAssignment,
  WorkspacePageConfig,
  WorkspaceProfileType,
  WorkspaceSectionConfig,
  WorkspaceSidebarConfig,
  WorkspaceThemeConfig,
  WorkspaceWidgetPlacement,
  WorkspaceWidgetSize,
} from "@max/types";
import { WORKSPACE_THEMES, Button, Input, Spinner, cn } from "@max/ui";

import {
  CUSTOM_MODULE_CATALOG,
  getCustomModuleDefinition,
} from "@/workspace/data/custom-module-catalog";
import { getWorkspaceProfileOption } from "@/workspace/data/profiles";
import { WORKSPACE_INTELLIGENCE_CAPABILITIES } from "@/workspace/intelligence/workspace-intelligence";
import {
  ALL_DASHBOARD_WIDGET_IDS,
  DEFAULT_CUSTOM_WORKSPACE_NAME,
} from "@/workspace/services/workspace-onboarding.service";
import type {
  CustomWorkspaceConfigInput,
  DashboardWidgetId,
  UserWorkspaceRecord,
} from "@/workspace/types/workspace.types";
import {
  buildAutoSelectedWorkspaceConfig,
  mergeWorkspaceProfiles,
} from "@/workspace/utils/module-merger";

const WIDGET_META: Record<DashboardWidgetId, { label: string; description: string }> = {
  summary: {
    label: "Workspace summary",
    description: "Real-time metrics for tasks, goals, habits, and focus minutes.",
  },
  "today-tasks": {
    label: "Today & overdue",
    description: "Pending items due today or requiring immediate attention.",
  },
  deadlines: {
    label: "Upcoming deadlines",
    description: "Chronological task and goal targets.",
  },
  "habits-today": {
    label: "Today's habits",
    description: "One-click daily habit check-ins on the dashboard.",
  },
  "focus-timer": {
    label: "Focus timer",
    description: "Quick-resume active focus session and daily time.",
  },
  "activity-chart": {
    label: "Activity baseline",
    description: "7-day activity mix across modules.",
  },
  "ai-coach": {
    label: "AI coach card",
    description: "Local MAX AI Coach status and quick launch.",
  },
  "module-directory": {
    label: "Module quick-jump",
    description: "Searchable directory of enabled modules.",
  },
  "profile-modules": {
    label: "Domain tracker overview",
    description: "Summary of custom notes, study, dev, business, and personal trackers.",
  },
  "notes-quick": {
    label: "Recent notes",
    description: "Latest notes and journal entries captured in this workspace.",
  },
};

const LAYOUT_OPTIONS: ReadonlyArray<{
  id: WorkspaceLayoutMode;
  label: string;
  description: string;
}> = [
  { id: "standard", label: "Standard", description: "Balanced workspace density and spacing." },
  { id: "compact", label: "Compact", description: "Tighter grid density for fast overview." },
  { id: "focus", label: "Focus", description: "Minimal centered layout for deep execution." },
];

const WORKSPACE_ICONS: ReadonlyArray<{ id: string; label: string; glyph: string }> = [
  { id: "custom", label: "Grid", glyph: "⊞" },
  { id: "student", label: "Academic", glyph: "◈" },
  { id: "professional", label: "Work", glyph: "◆" },
  { id: "developer", label: "Code", glyph: "</>" },
  { id: "entrepreneur", label: "Venture", glyph: "▲" },
  { id: "personal", label: "Life", glyph: "●" },
];

const ACCENT_PRESETS: readonly string[] = ["#A31C1B", "#289662", "#0EA5E9", "#8B5CF6", "#F59E0B", "#F5F3EF"];
const WIDGET_SIZES: readonly WorkspaceWidgetSize[] = ["sm", "md", "lg"];

function defaultSizeForWidget(id: DashboardWidgetId): WorkspaceWidgetSize {
  if (id === "summary" || id === "profile-modules" || id === "module-directory") return "lg";
  if (id === "today-tasks" || id === "habits-today" || id === "activity-chart") return "md";
  return "sm";
}

export interface CustomWorkspaceSetupProps {
  mode?: "create" | "edit";
  selectedProfiles?: readonly WorkspaceProfileType[];
  initialSetupMode?: "manual" | "auto";
  initialConfig?: CustomWorkspaceConfigInput | null;
  workspace?: UserWorkspaceRecord | null;
  submitting: boolean;
  error: string | null;
  onSave: (config: CustomWorkspaceConfigInput) => Promise<void>;
  onCancel?: () => void;
}

/**
 * Full Custom Workspace Configuration Screen:
 * - Supports Blank (zero forced defaults), Single-Profile, Hybrid Multi-Profile,
 *   Auto Select review, and live editing inside `/app`.
 */
export function CustomWorkspaceSetup({
  mode = "edit",
  selectedProfiles,
  initialSetupMode = "manual",
  initialConfig = null,
  workspace,
  submitting,
  error,
  onSave,
  onCancel,
}: CustomWorkspaceSetupProps) {
  const isCreate = mode === "create";
  const profiles: WorkspaceProfileType[] = useMemo(
    () =>
      selectedProfiles
        ? Array.from(new Set(selectedProfiles))
        : workspace?.selectedProfiles ?? [],
    [selectedProfiles, workspace?.selectedProfiles],
  );
  const nonBlankProfiles = profiles.filter((p) => p !== "blank");
  const isPureBlank = isCreate && nonBlankProfiles.length === 0 && !initialConfig;

  const mergePreview = useMemo(() => mergeWorkspaceProfiles(profiles), [profiles]);

  const [name, setName] = useState<string>(() => {
    if (!isCreate) return workspace?.name || DEFAULT_CUSTOM_WORKSPACE_NAME;
    if (initialConfig) return initialConfig.name;
    if (nonBlankProfiles.length === 1) {
      return `${getWorkspaceProfileOption(nonBlankProfiles[0]).shortLabel} Workspace`;
    }
    if (nonBlankProfiles.length >= 2) {
      return nonBlankProfiles
        .slice(0, 2)
        .map((p) => getWorkspaceProfileOption(p).shortLabel)
        .join(" + ");
    }
    return "";
  });

  const [description, setDescription] = useState<string>(() => {
    if (!isCreate) return workspace?.description ?? "";
    if (initialConfig?.description) return initialConfig.description;
    if (nonBlankProfiles.length > 0) {
      return `Unified ${nonBlankProfiles.map((p) => getWorkspaceProfileOption(p).shortLabel).join(" + ")} workspace.`;
    }
    return "";
  });

  const [icon, setIcon] = useState<string>(() => {
    if (!isCreate) return workspace?.icon || "custom";
    if (initialConfig?.icon) return initialConfig.icon;
    return nonBlankProfiles[0] ?? "custom";
  });

  const [enabledModules, setEnabledModules] = useState<string[]>(() => {
    if (!isCreate) return workspace?.enabledModules ?? [];
    if (initialConfig) return initialConfig.enabledModules;
    // Hybrid profiles start with merged modules; Pure Blank starts strictly empty!
    return isPureBlank ? [] : mergePreview.mergedModules.map((m) => m.module.id);
  });

  const [widgetConfig, setWidgetConfig] = useState<WorkspaceWidgetPlacement[]>(() => {
    if (!isCreate) return workspace?.widgetConfig ?? [];
    if (initialConfig?.widgetConfig) return initialConfig.widgetConfig;
    if (isPureBlank) return [];
    return mergePreview.suggestedWidgets.map((id, idx) => ({
      id,
      size: defaultSizeForWidget(id),
      order: idx,
    }));
  });

  const [customSections, setCustomSections] = useState<WorkspaceSectionConfig[]>(() => {
    if (!isCreate) return workspace?.customSections ?? [];
    return initialConfig?.customSections ?? [];
  });

  const [customCategories, setCustomCategories] = useState<string[]>(() => {
    if (!isCreate) return workspace?.customCategories ?? [];
    if (initialConfig?.customCategories) return initialConfig.customCategories;
    return isPureBlank ? [] : mergePreview.suggestedCategories;
  });

  const [layout, setLayout] = useState<WorkspaceLayoutMode>(() => {
    if (!isCreate) return workspace?.layout ?? "standard";
    return initialConfig?.layout ?? "standard";
  });

  const [themeConfig, setThemeConfig] = useState<WorkspaceThemeConfig>(() => {
    if (!isCreate && workspace?.themeConfig) return workspace.themeConfig;
    if (initialConfig?.themeConfig) return initialConfig.themeConfig;
    return {
      themeId: nonBlankProfiles[0] === "developer" ? "midnight-steel" : "obsidian-crimson",
      accentColor: nonBlankProfiles[0]
        ? getWorkspaceProfileOption(nonBlankProfiles[0]).accentHex
        : "#A31C1B",
      colorScheme: "dark",
    };
  });

  const [sidebarConfig, setSidebarConfig] = useState<WorkspaceSidebarConfig>(() => {
    if (!isCreate && workspace?.sidebarConfig) return workspace.sidebarConfig;
    if (initialConfig?.sidebarConfig) return initialConfig.sidebarConfig;
    return { showGroups: true, compact: false, pinnedModuleIds: [] };
  });

  const [automationConfig, setAutomationConfig] = useState<WorkspaceAutomationConfig>(() => {
    if (!isCreate && workspace?.automationConfig) return workspace.automationConfig;
    if (initialConfig?.automationConfig) return initialConfig.automationConfig;
    return {
      aiAssistance: enabledModules.includes("ai-coach"),
      smartReminders: false,
      taskSuggestions: false,
      automaticPlanning: false,
      productivitySummaries: true,
    };
  });

  const [pages, setPages] = useState<WorkspacePageConfig[]>(() => {
    if (!isCreate) return workspace?.pages ?? [];
    return initialConfig?.pages ?? [];
  });

  const [newCategoryInput, setNewCategoryInput] = useState("");
  const [newSectionInput, setNewSectionInput] = useState("");
  const [newCustomModInput, setNewCustomModInput] = useState("");
  const [newPageTitle, setNewPageTitle] = useState("");
  const [newPageLayout, setNewPageLayout] = useState<WorkspaceLayoutMode>("standard");
  const [validationError, setValidationError] = useState<string | null>(null);

  const dashboardWidgets = widgetConfig.map((item) => item.id as DashboardWidgetId);

  const toggleModule = (id: string) => {
    setEnabledModules((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleWidget = (id: DashboardWidgetId) => {
    setWidgetConfig((prev) => {
      if (prev.some((w) => w.id === id)) {
        return prev
          .filter((w) => w.id !== id)
          .map((w, idx) => ({ ...w, order: idx }));
      }
      return [...prev, { id, size: defaultSizeForWidget(id), order: prev.length }];
    });
  };

  const moveWidget = (index: number, direction: -1 | 1) => {
    setWidgetConfig((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy.map((w, idx) => ({ ...w, order: idx }));
    });
  };

  const updateWidgetSize = (id: string, size: WorkspaceWidgetSize) => {
    setWidgetConfig((prev) => prev.map((w) => (w.id === id ? { ...w, size } : w)));
  };

  const handleAddCategory = () => {
    const clean = newCategoryInput.trim().slice(0, 32);
    if (!clean) return;
    if (!customCategories.includes(clean)) {
      setCustomCategories((prev) => [...prev, clean]);
    }
    setNewCategoryInput("");
  };

  const handleAddSection = () => {
    const clean = newSectionInput.trim().slice(0, 48);
    if (!clean) return;
    setCustomSections((prev) => [
      ...prev,
      { id: `sec-${prev.length + 1}-${Date.now().toString(36)}`, title: clean, order: prev.length },
    ]);
    setNewSectionInput("");
  };

  const handleAddCustomModule = () => {
    const clean = newCustomModInput.trim().slice(0, 40);
    if (!clean) return;
    const slug = clean
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const modId = `custom-${slug || "module"}`;
    if (!enabledModules.includes(modId)) {
      setEnabledModules((prev) => [...prev, modId]);
    }
    setNewCustomModInput("");
  };

  const handleAddPage = () => {
    const cleanTitle = newPageTitle.trim().slice(0, 48);
    if (!cleanTitle) return;
    const slug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    setPages((prev) => [
      ...prev,
      {
        id: `${slug || "page"}-${prev.length + 1}`,
        title: cleanTitle,
        layout: newPageLayout,
        widgetIds: [...dashboardWidgets],
      },
    ]);
    setNewPageTitle("");
  };

  const buildModuleAssignments = (): WorkspaceModuleAssignment[] =>
    enabledModules.map((modId, idx) => {
      const catalogEntry = getCustomModuleDefinition(modId);
      const contributors = catalogEntry
        ? nonBlankProfiles.filter((p) => catalogEntry.profiles.includes(p))
        : (["blank"] as WorkspaceProfileType[]);
      return {
        moduleId: modId,
        enabled: true,
        displayOrder: idx,
        contributedBy: contributors,
        ...(catalogEntry?.defaultCategoryTag
          ? { customCategory: catalogEntry.defaultCategoryTag }
          : {}),
      };
    });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setValidationError("Please enter a workspace name before creating your workspace.");
      return;
    }

    await onSave({
      name: trimmedName,
      description: description.trim().slice(0, 240),
      icon,
      selectedProfiles: profiles,
      setupMode: isCreate ? initialSetupMode : workspace?.setupMode ?? "manual",
      enabledModules,
      moduleConfigs: buildModuleAssignments(),
      dashboardWidgets,
      widgetConfig,
      customSections,
      customCategories,
      layout,
      themeConfig,
      sidebarConfig: {
        ...sidebarConfig,
        pinnedModuleIds: enabledModules.slice(0, 48),
      },
      automationConfig,
      pages,
      setupCompleted: true,
    });
  };

  const handleSkipDefaults = async () => {
    const autoCfg = buildAutoSelectedWorkspaceConfig({
      selectedProfiles: profiles.length > 0 ? profiles : ["blank"],
    });
    await onSave(autoCfg);
  };

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="custom-workspace-setup"
      className="space-y-7 rounded-2xl border border-border bg-card p-6 text-foreground shadow-card"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-primary">
              {isCreate
                ? initialSetupMode === "auto"
                  ? "Review Auto-Select Workspace"
                  : isPureBlank
                    ? "Blank Workspace Builder"
                    : "Workspace Configuration"
                : "Customize Workspace"}
            </span>
            {profiles.map((p) => (
              <span
                key={p}
                className="rounded-full border border-border bg-background-secondary px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground"
              >
                {getWorkspaceProfileOption(p).shortLabel}
              </span>
            ))}
          </div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {isCreate ? "Configure your productivity workspace" : "Edit workspace configuration"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {isPureBlank
              ? "Starts at zero with no predefined modules or fake data. Add only what you want."
              : "Review merged modules, enable/disable capabilities, organize layout & theme, and launch."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isCreate && nonBlankProfiles.length > 0 && initialSetupMode === "manual" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={() => void handleSkipDefaults()}
            >
              Skip &amp; use defaults
            </Button>
          )}
          {onCancel && (
            <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={submitting}>
              {isCreate ? "← Back" : "Cancel"}
            </Button>
          )}
        </div>
      </div>

      {(validationError || error) && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/50 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
        >
          {validationError || error}
        </div>
      )}

      {/* 1. Workspace Details */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          1. Workspace details
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="custom-ws-name" className="block text-xs font-semibold text-foreground">
              Workspace name
            </label>
            <Input
              id="custom-ws-name"
              data-testid="custom-ws-name-input"
              value={name}
              maxLength={48}
              disabled={submitting}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. College + Dev Workspace"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="custom-ws-desc" className="block text-xs font-semibold text-foreground">
              Workspace description
            </label>
            <Input
              id="custom-ws-desc"
              data-testid="custom-ws-description-input"
              value={description}
              maxLength={240}
              disabled={submitting}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the focus of this workspace…"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs font-medium text-muted-foreground">Icon:</span>
          {WORKSPACE_ICONS.map((ic) => (
            <button
              key={ic.id}
              type="button"
              disabled={submitting}
              onClick={() => setIcon(ic.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors",
                icon === ic.id
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border bg-background-secondary text-muted-foreground hover:text-foreground",
              )}
            >
              <span>{ic.glyph}</span>
              <span>{ic.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* 2. Module Configuration + Profile Contributors + Custom Modules */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              2. Module configuration ({enabledModules.length} enabled)
            </h3>
            {mergePreview.duplicateMergesDetected.length > 0 && (
              <p className="mt-0.5 text-[11px] text-emerald-400">
                {mergePreview.duplicateMergesDetected.length} overlapping shared module(s)
                intelligently merged without duplicates.
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setEnabledModules(CUSTOM_MODULE_CATALOG.map((m) => m.id))}
              className="text-xs font-medium text-primary hover:underline"
            >
              Enable all
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setEnabledModules([])}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Clear all
            </button>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {CUSTOM_MODULE_CATALOG.map((mod) => {
            const active = enabledModules.includes(mod.id);
            const contributors = nonBlankProfiles.filter((p) => mod.profiles.includes(p));
            return (
              <button
                key={mod.id}
                type="button"
                aria-pressed={active}
                data-testid={`custom-module-toggle-${mod.id}`}
                disabled={submitting}
                onClick={() => toggleModule(mod.id)}
                className={cn(
                  "flex flex-col justify-between rounded-xl border px-3.5 py-3 text-left transition-colors",
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background-secondary text-muted-foreground hover:text-foreground",
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">{mod.label}</span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-card text-muted-foreground",
                      )}
                    >
                      {active ? "Enabled" : "Off"}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                    {mod.description}
                  </p>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span className="rounded bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {mod.category}
                  </span>
                  {contributors.length > 0 && (
                    <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-300">
                      From {contributors.map((p) => getWorkspaceProfileOption(p).shortLabel).join(", ")}
                    </span>
                  )}
                </div>
              </button>
            );
          })}

          {enabledModules
            .filter((id) => id.startsWith("custom-"))
            .map((customId) => (
              <button
                key={customId}
                type="button"
                aria-pressed="true"
                onClick={() => toggleModule(customId)}
                className="flex flex-col justify-between rounded-xl border border-primary bg-primary/10 px-3.5 py-3 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">
                    {customId.replace(/^custom-/, "").replace(/-/g, " ")}
                  </span>
                  <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                    Custom
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  User-defined custom tracker module.
                </p>
              </button>
            ))}
        </div>

        {/* Add Custom Module & Categories */}
        <div className="grid gap-4 rounded-xl border border-border bg-background-secondary p-4 sm:grid-cols-2">
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              Add custom module
            </div>
            <div className="flex gap-2">
              <Input
                value={newCustomModInput}
                maxLength={40}
                disabled={submitting}
                onChange={(e) => setNewCustomModInput(e.target.value)}
                placeholder="e.g. Research Papers"
                className="h-8 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={submitting || !newCustomModInput.trim()}
                onClick={handleAddCustomModule}
                className="h-8 shrink-0 text-xs"
              >
                Add module
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              Workspace categories ({customCategories.length})
            </div>
            <div className="flex gap-2">
              <Input
                value={newCategoryInput}
                maxLength={32}
                disabled={submitting}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                placeholder="e.g. Semester 6, Client A"
                className="h-8 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={submitting || !newCategoryInput.trim()}
                onClick={handleAddCategory}
                className="h-8 shrink-0 text-xs"
              >
                Add
              </Button>
            </div>
            {customCategories.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {customCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      setCustomCategories((prev) => prev.filter((item) => item !== cat))
                    }
                    className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-foreground hover:border-destructive/60"
                  >
                    {cat} ×
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. Layout, Widgets & Sections */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            3. Layout &amp; dashboard widgets ({widgetConfig.length} active)
          </h3>
          <button
            type="button"
            disabled={submitting}
            onClick={() =>
              setWidgetConfig(
                widgetConfig.length === ALL_DASHBOARD_WIDGET_IDS.length
                  ? []
                  : ALL_DASHBOARD_WIDGET_IDS.map((id, idx) => ({
                      id,
                      size: defaultSizeForWidget(id),
                      order: idx,
                    })),
              )
            }
            className="text-xs font-medium text-primary hover:underline"
          >
            {widgetConfig.length === ALL_DASHBOARD_WIDGET_IDS.length ? "Clear widgets" : "Select all"}
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          {LAYOUT_OPTIONS.map((opt) => {
            const active = layout === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                data-testid={`custom-layout-${opt.id}`}
                disabled={submitting}
                onClick={() => setLayout(opt.id)}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left transition-colors",
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background-secondary text-muted-foreground hover:text-foreground",
                )}
              >
                <div className="text-xs font-semibold text-foreground">{opt.label}</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">{opt.description}</div>
              </button>
            );
          })}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {ALL_DASHBOARD_WIDGET_IDS.map((widgetId) => {
            const active = dashboardWidgets.includes(widgetId);
            const meta = WIDGET_META[widgetId];
            return (
              <button
                key={widgetId}
                type="button"
                aria-pressed={active}
                data-testid={`custom-widget-toggle-${widgetId}`}
                disabled={submitting}
                onClick={() => toggleWidget(widgetId)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-left transition-colors",
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background-secondary text-muted-foreground hover:text-foreground",
                )}
              >
                <div className="text-xs font-medium text-foreground">{meta.label}</div>
                <div className="mt-0.5 line-clamp-2 text-[10.5px] text-muted-foreground">
                  {meta.description}
                </div>
              </button>
            );
          })}
        </div>

        {widgetConfig.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-border bg-background-secondary p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              Widget arrangement &amp; sizing
            </div>
            {widgetConfig.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs"
              >
                <span className="font-medium text-foreground">
                  {idx + 1}. {WIDGET_META[item.id as DashboardWidgetId]?.label ?? item.id}
                </span>
                <div className="flex items-center gap-1.5">
                  {WIDGET_SIZES.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      disabled={submitting}
                      onClick={() => updateWidgetSize(item.id, sz)}
                      className={cn(
                        "rounded px-2 py-0.5 text-[10px] font-semibold uppercase",
                        item.size === sz
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-background-secondary text-muted-foreground",
                      )}
                    >
                      {sz}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={submitting || idx === 0}
                    onClick={() => moveWidget(idx, -1)}
                    className="rounded border border-border px-1.5 py-0.5 text-[11px] disabled:opacity-40"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={submitting || idx === widgetConfig.length - 1}
                    onClick={() => moveWidget(idx, 1)}
                    className="rounded border border-border px-1.5 py-0.5 text-[11px] disabled:opacity-40"
                  >
                    ↓
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Custom Dashboard Sections */}
        <div className="rounded-xl border border-border bg-background-secondary p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={newSectionInput}
              maxLength={48}
              disabled={submitting}
              onChange={(e) => setNewSectionInput(e.target.value)}
              placeholder="Add custom section (e.g. Exam Sprint, Deep Coding)"
              className="h-8 flex-1 text-xs"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={submitting || !newSectionInput.trim()}
              onClick={handleAddSection}
              className="h-8 text-xs"
            >
              Add section
            </Button>
          </div>
          {customSections.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {customSections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() =>
                    setCustomSections((prev) => prev.filter((item) => item.id !== sec.id))
                  }
                  className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] text-foreground hover:border-destructive/60"
                >
                  {sec.title} ×
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. Theme Configuration & 5. Automation Configuration */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            4. Theme &amp; appearance
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {WORKSPACE_THEMES.map((t) => {
              const selected = themeConfig.themeId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={selected}
                  data-testid={`custom-theme-${t.id}`}
                  disabled={submitting}
                  onClick={() =>
                    setThemeConfig({
                      themeId: t.id,
                      accentColor: t.swatches.accent,
                      colorScheme: t.colorScheme,
                    })
                  }
                  className={cn(
                    "flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition-colors",
                    selected
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-background-secondary text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-border"
                    style={{ backgroundColor: t.swatches.accent }}
                  />
                  <span className="truncate font-medium">{t.name}</span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] text-muted-foreground">Accent:</span>
            {ACCENT_PRESETS.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Select accent color ${hex}`}
                onClick={() => setThemeConfig((prev) => ({ ...prev, accentColor: hex }))}
                className={cn(
                  "h-5 w-5 rounded-full border transition-transform",
                  themeConfig.accentColor === hex
                    ? "scale-110 border-foreground ring-2 ring-primary/50"
                    : "border-border",
                )}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            5. Optional intelligence &amp; automation
          </h3>
          <div className="space-y-2 rounded-xl border border-border bg-background-secondary p-3.5 text-xs">
            {(
              [
                { key: "aiAssistance", label: "Local AI Coach assistance (Ollama)", tag: "Active" },
                {
                  key: "productivitySummaries",
                  label: "Automated productivity summaries",
                  tag: "Active",
                },
                { key: "smartReminders", label: "Smart reminders hook", tag: "Planned" },
                { key: "taskSuggestions", label: "Smart task prioritization hook", tag: "Planned" },
                { key: "automaticPlanning", label: "AI daily planner hook", tag: "Planned" },
              ] as const
            ).map((opt) => (
              <label key={opt.key} className="flex cursor-pointer items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-foreground">
                  <span>{opt.label}</span>
                  <span className="rounded bg-card px-1.5 py-0.5 text-[9.5px] uppercase text-muted-foreground">
                    {opt.tag}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={automationConfig[opt.key]}
                  disabled={submitting}
                  onChange={(e) =>
                    setAutomationConfig((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#A31C1B]"
                />
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* Sidebar & Pages */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Sidebar navigation preferences
          </h3>
          <div className="space-y-2 rounded-xl border border-border bg-background-secondary p-3.5 text-xs">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-foreground">Group modules by domain section</span>
              <input
                type="checkbox"
                checked={sidebarConfig.showGroups}
                disabled={submitting}
                onChange={(e) =>
                  setSidebarConfig((prev) => ({ ...prev, showGroups: e.target.checked }))
                }
                className="h-4 w-4 accent-[#A31C1B]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-foreground">Compact sidebar rail</span>
              <input
                type="checkbox"
                checked={sidebarConfig.compact}
                disabled={submitting}
                onChange={(e) =>
                  setSidebarConfig((prev) => ({ ...prev, compact: e.target.checked }))
                }
                className="h-4 w-4 accent-[#A31C1B]"
              />
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Additional workspace pages ({pages.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            <Input
              value={newPageTitle}
              maxLength={48}
              disabled={submitting}
              onChange={(e) => setNewPageTitle(e.target.value)}
              placeholder="e.g. Exam Hub"
              className="h-8 flex-1 text-xs"
            />
            <select
              aria-label="New page layout"
              value={newPageLayout}
              disabled={submitting}
              onChange={(e) => setNewPageLayout(e.target.value as WorkspaceLayoutMode)}
              className="h-8 rounded-md border border-border bg-background-secondary px-2 text-xs text-foreground"
            >
              <option value="standard">Standard</option>
              <option value="compact">Compact</option>
              <option value="focus">Focus</option>
            </select>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={submitting || !newPageTitle.trim()}
              onClick={handleAddPage}
              className="h-8 text-xs"
            >
              Add page
            </Button>
          </div>
          {pages.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {pages.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPages((prev) => prev.filter((x) => x.id !== p.id))}
                  className="rounded-md border border-border bg-background-secondary px-2 py-0.5 text-[11px] text-foreground hover:border-destructive/60"
                >
                  {p.title} ({p.layout}) ×
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Planned Intelligence Extensions Note */}
      <div className="rounded-xl border border-border bg-background-secondary/70 px-4 py-3 text-[11px] text-muted-foreground">
        <strong className="text-foreground">Intelligence hooks:</strong>{" "}
        {WORKSPACE_INTELLIGENCE_CAPABILITIES.filter((c) => c.status === "planned")
          .slice(0, 4)
          .map((c) => c.label)
          .join(", ")}{" "}
        and more are registered as clean extension points in workspace config (not simulated).
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
        <Button
          type="submit"
          data-testid="custom-setup-save"
          disabled={submitting}
          className="min-w-[220px]"
        >
          {submitting ? (
            <>
              <Spinner size="sm" />
              <span>{isCreate ? "Creating My Workspace…" : "Saving Workspace…"}</span>
            </>
          ) : isCreate ? (
            "Create My Workspace"
          ) : (
            "Save workspace changes"
          )}
        </Button>
      </div>
    </form>
  );
}
