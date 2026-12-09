import { useMemo } from "react";
import type { CSSProperties } from "react";

import type {
  WorkspaceDensityPreset,
  WorkspaceProfileType,
  WorkspaceRadiusPreset,
  WorkspaceThemeConfig,
  WorkspaceTypographyPreset,
} from "@max/types";
import {
  PROFILE_THEME_PRESETS,
  WORKSPACE_THEMES,
  Button,
  cn,
  getProfileThemePreset,
} from "@max/ui";

import {
  buildThemeCssVariables,
  contrastRatio,
  presetToThemeConfig,
  resolveHybridProfileTheme,
  resolveThemePalette,
} from "@/workspace/utils/profile-themes";

export interface WorkspaceThemeCustomizerProps {
  value: WorkspaceThemeConfig;
  selectedProfiles: readonly WorkspaceProfileType[];
  disabled?: boolean;
  workspaceTitle?: string;
  onChange: (next: WorkspaceThemeConfig) => void;
}

const TYPOGRAPHY_OPTIONS: ReadonlyArray<{
  id: WorkspaceTypographyPreset;
  label: string;
  sample: string;
}> = [
  { id: "sans", label: "Sans", sample: "Clean UI" },
  { id: "mono", label: "Monospace", sample: "0xCode()" },
  { id: "academic", label: "Academic", sample: "Editorial" },
  { id: "geometric", label: "Geometric", sample: "Metrics" },
];

const RADIUS_OPTIONS: ReadonlyArray<{ id: WorkspaceRadiusPreset; label: string }> = [
  { id: "sharp", label: "Sharp" },
  { id: "balanced", label: "Balanced" },
  { id: "rounded", label: "Rounded" },
];

const DENSITY_OPTIONS: ReadonlyArray<{ id: WorkspaceDensityPreset; label: string }> = [
  { id: "compact", label: "Compact" },
  { id: "comfortable", label: "Comfortable" },
  { id: "spacious", label: "Spacious" },
];

export function WorkspaceThemeCustomizer({
  value,
  selectedProfiles,
  disabled = false,
  workspaceTitle = "Workspace Preview",
  onChange,
}: WorkspaceThemeCustomizerProps) {
  const palette = useMemo(() => resolveThemePalette(value), [value]);
  const previewCssVars = useMemo(() => buildThemeCssVariables(value), [value]);
  const textContrast = useMemo(
    () => contrastRatio(palette.textColor, palette.surfaceColor).toFixed(1),
    [palette.textColor, palette.surfaceColor],
  );

  const handleRestoreProfileDefault = () => {
    onChange(resolveHybridProfileTheme(selectedProfiles));
  };

  const handleToggleColorScheme = (mode: "light" | "dark") => {
    if (palette.colorScheme === mode) return;
    const basePreset =
      mode === "dark"
        ? getProfileThemePreset(
            selectedProfiles.includes("entrepreneur")
              ? "entrepreneur"
              : selectedProfiles.includes("developer")
                ? "developer"
                : "blank-neutral",
          )
        : getProfileThemePreset(
            selectedProfiles.includes("student")
              ? "student"
              : selectedProfiles.includes("personal")
                ? "personal"
                : "professional",
          );
    onChange({
      ...value,
      colorScheme: mode,
      backgroundColor: basePreset.backgroundColor,
      surfaceColor: basePreset.surfaceColor,
      textColor: basePreset.textColor,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            4. Theme &amp; Visual Identity
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {value.isHybrid && value.contributingProfiles?.length
              ? `Hybrid theme composed from ${value.contributingProfiles.join(" + ")}`
              : `Preset: ${palette.presetId} · ${palette.colorScheme === "dark" ? "Dark" : "Light"} mode`}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="restore-profile-default-theme"
          disabled={disabled}
          onClick={handleRestoreProfileDefault}
          className="h-7 text-[11px]"
        >
          Restore Profile Default
        </Button>
      </div>

      {/* Profile Visual System Presets */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-muted-foreground">
          Profile &amp; Neutral Presets
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PROFILE_THEME_PRESETS.map((preset) => {
            const active =
              value.themeId === preset.id &&
              !value.isHybrid &&
              (!value.backgroundColor || value.backgroundColor.toUpperCase() === preset.backgroundColor.toUpperCase());
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                data-testid={`custom-theme-preset-${preset.id}`}
                disabled={disabled}
                onClick={() => onChange(presetToThemeConfig(preset))}
                className={cn(
                  "flex flex-col gap-1 rounded-xl border px-2.5 py-2 text-left text-xs transition-colors",
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background-secondary text-muted-foreground hover:text-foreground",
                )}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-border"
                    style={{ backgroundColor: preset.backgroundColor }}
                  />
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-border"
                    style={{ backgroundColor: preset.accentColor }}
                  />
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-border"
                    style={{ backgroundColor: preset.secondaryAccent }}
                  />
                  <span className="truncate font-semibold text-foreground">{preset.name}</span>
                </div>
                <span className="truncate text-[10px] text-muted-foreground">
                  {preset.typography} · {preset.colorScheme}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Classic MAX Pre-built Presets */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-muted-foreground">
          MAX Signature Themes
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {WORKSPACE_THEMES.map((t) => {
            const selected = value.themeId === t.id && !value.backgroundColor;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={selected}
                data-testid={`custom-theme-${t.id}`}
                disabled={disabled}
                onClick={() =>
                  onChange({
                    themeId: t.id,
                    presetId: t.id,
                    accentColor: t.swatches.accent,
                    colorScheme: t.colorScheme,
                    typography: value.typography ?? "sans",
                    radius: value.radius ?? "balanced",
                    density: value.density ?? "comfortable",
                  })
                }
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] transition-colors",
                  selected
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background-secondary text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-full border border-border"
                  style={{ backgroundColor: t.swatches.accent }}
                />
                <span className="truncate font-medium">{t.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode, Pickers, Typography, Radius, Density + Live Preview */}
      <div className="grid gap-4 rounded-xl border border-border bg-background-secondary p-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          {/* Light/Dark Mode */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground">Appearance mode</span>
            <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-xs">
              <button
                type="button"
                data-testid="theme-mode-dark"
                disabled={disabled}
                onClick={() => handleToggleColorScheme("dark")}
                className={cn(
                  "rounded-md px-3 py-1 font-medium transition-colors",
                  palette.colorScheme === "dark"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Dark
              </button>
              <button
                type="button"
                data-testid="theme-mode-light"
                disabled={disabled}
                onClick={() => handleToggleColorScheme("light")}
                className={cn(
                  "rounded-md px-3 py-1 font-medium transition-colors",
                  palette.colorScheme === "light"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Light
              </button>
            </div>
          </div>

          {/* Color Pickers */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {(
              [
                {
                  key: "backgroundColor",
                  label: "Background",
                  val: palette.backgroundColor,
                  testId: "theme-color-background",
                },
                {
                  key: "surfaceColor",
                  label: "Surface",
                  val: palette.surfaceColor,
                  testId: "theme-color-surface",
                },
                {
                  key: "accentColor",
                  label: "Primary",
                  val: palette.accentColor,
                  testId: "theme-color-primary",
                },
                {
                  key: "secondaryAccent",
                  label: "Secondary",
                  val: palette.secondaryAccent,
                  testId: "theme-color-secondary",
                },
                {
                  key: "textColor",
                  label: "Text",
                  val: palette.textColor,
                  testId: "theme-color-text",
                },
              ] as const
            ).map((picker) => (
              <label
                key={picker.key}
                className="flex cursor-pointer flex-col gap-1 rounded-lg border border-border bg-card p-2 text-[11px]"
              >
                <span className="font-medium text-muted-foreground">{picker.label}</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label={`${picker.label} color`}
                    data-testid={picker.testId}
                    disabled={disabled}
                    value={picker.val}
                    onChange={(e) => {
                      const hex = e.target.value.toUpperCase();
                      onChange({
                        ...value,
                        isHybrid: false,
                        [picker.key]: hex,
                      });
                    }}
                    className="h-6 w-6 cursor-pointer rounded border border-border bg-transparent p-0"
                  />
                  <span className="truncate font-mono text-[10px] text-foreground">
                    {picker.val}
                  </span>
                </div>
              </label>
            ))}
          </div>

          {/* Typography */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-foreground">Typography</span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {TYPOGRAPHY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`theme-typography-${opt.id}`}
                  aria-pressed={palette.typography === opt.id}
                  disabled={disabled}
                  onClick={() => onChange({ ...value, typography: opt.id })}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors",
                    palette.typography === opt.id
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  <div className="font-semibold">{opt.label}</div>
                  <div className="text-[10px] opacity-75">{opt.sample}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Radius & Visual Density */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-foreground">Corner radius</span>
              <div className="grid grid-cols-3 gap-1.5">
                {RADIUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`theme-radius-${opt.id}`}
                    aria-pressed={palette.radius === opt.id}
                    disabled={disabled}
                    onClick={() => onChange({ ...value, radius: opt.id })}
                    className={cn(
                      "rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors",
                      palette.radius === opt.id
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-foreground">Visual density</span>
              <div className="grid grid-cols-3 gap-1.5">
                {DENSITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`theme-density-${opt.id}`}
                    aria-pressed={palette.density === opt.id}
                    disabled={disabled}
                    onClick={() => onChange({ ...value, density: opt.id })}
                    className={cn(
                      "rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors",
                      palette.density === opt.id
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Live Theme Preview Panel */}
        <div className="space-y-2 lg:col-span-5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              Live Preview
            </span>
            <span className="font-mono text-muted-foreground">
              Contrast {textContrast}:1
            </span>
          </div>

          <div
            data-testid="theme-live-preview"
            data-workspace-theme={value.themeId}
            data-workspace-density={palette.density}
            style={previewCssVars as CSSProperties}
            className="theme-workspace overflow-hidden rounded-lg border border-border bg-background text-foreground shadow-card"
          >
            <div className="grid min-h-[210px] grid-cols-12">
              {/* Preview Sidebar Rail */}
              <div className="col-span-4 flex flex-col justify-between border-r border-sidebar-border bg-sidebar p-2.5 text-sidebar-foreground">
                <div className="space-y-2">
                  <div className="truncate text-[11px] font-semibold">
                    {workspaceTitle || "Workspace"}
                  </div>
                  <div className="space-y-1">
                    <div className="rounded-md bg-sidebar-active px-2 py-1 text-[10px] font-medium text-sidebar-active-foreground">
                      Dashboard
                    </div>
                    <div className="rounded-md px-2 py-1 text-[10px] opacity-80">
                      Tasks
                    </div>
                    <div className="rounded-md px-2 py-1 text-[10px] opacity-80">
                      Goals
                    </div>
                  </div>
                </div>
                <div className="text-[9.5px] opacity-70">{palette.typography}</div>
              </div>

              {/* Preview Main Surface */}
              <div
                className="col-span-8 flex flex-col justify-between bg-background-secondary"
                style={{ padding: "var(--workspace-card-pad, 1rem)" }}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Overview
                    </span>
                    <span className="rounded-md bg-accent px-1.5 py-0.5 text-[9.5px] font-semibold text-accent-foreground">
                      {palette.density}
                    </span>
                  </div>

                  <div className="rounded-lg border border-border bg-card p-2.5 text-card-foreground shadow-card">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold">Active Milestone</span>
                      <span className="text-[10px] font-semibold text-primary">75%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div className="h-full w-3/4 bg-primary" />
                    </div>
                    <p className="mt-1.5 text-[10px] text-muted-foreground">
                      Tokens apply to tasks, goals, calendar, and coach panels.
                    </p>
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="rounded-md border border-border bg-card px-2 py-1 text-[10px] text-muted-foreground">
                    Secondary
                  </span>
                  <span className="rounded-md bg-primary px-2.5 py-1 text-[10px] font-semibold text-primary-foreground">
                    New Task
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

