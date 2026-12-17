import { useMemo, useState } from "react";

import type { WorkspaceProfileType, WorkspaceSetupMode } from "@max/types";
import { Button, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

import { CustomWorkspaceSetup } from "@/workspace/components/CustomWorkspaceSetup";
import { WORKSPACE_PROFILE_OPTIONS, getWorkspaceProfileOption } from "@/workspace/data/profiles";
import type { CustomWorkspaceConfigInput } from "@/workspace/types/workspace.types";
import {
  buildAutoSelectedWorkspaceConfig,
  mergeWorkspaceProfiles,
} from "@/workspace/utils/module-merger";

type BuilderStep = "profiles" | "mode-select" | "configure";

export interface CustomWorkspaceBuilderWizardProps {
  userDisplayName?: string | null;
  submitting: boolean;
  error: string | null;
  onBackToRoot?: () => void;
  onCreateWorkspace: (params: {
    setupMode: WorkspaceSetupMode;
    config: CustomWorkspaceConfigInput;
  }) => Promise<void>;
}

function ProfileVisualIcon({ id }: { id: WorkspaceProfileType }) {
  switch (id) {
    case "student":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden="true">
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "professional":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden="true">
          <rect x="2" y="7" width="20" height="14" rx="2" />
          <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        </svg>
      );
    case "developer":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden="true">
          <polyline points="16 18 22 12 16 6" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points="8 6 2 12 8 18" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "entrepreneur":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden="true">
          <path d="M3 3v18h18" strokeLinecap="round" strokeLinejoin="round" />
          <path d="m19 9-5 5-4-4-3 3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "personal":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v4l3 3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <path d="M17.5 14v7M14 17.5h7" strokeLinecap="round" />
        </svg>
      );
  }
}

/**
 * Shared 6-option Multi-Profile Custom Workspace Builder:
 * Used cleanly in both first-time onboarding and "Create new workspace" flows.
 */
export function CustomWorkspaceBuilderWizard({
  userDisplayName,
  submitting,
  error,
  onBackToRoot,
  onCreateWorkspace,
}: CustomWorkspaceBuilderWizardProps) {
  const [step, setStep] = useState<BuilderStep>("profiles");
  const [selectedProfiles, setSelectedProfiles] = useState<WorkspaceProfileType[]>([]);
  const [setupMode, setSetupMode] = useState<"auto" | "manual">("auto");
  const [autoDraftConfig, setAutoDraftConfig] = useState<CustomWorkspaceConfigInput | null>(null);

  const nonBlankProfiles = selectedProfiles.filter((p) => p !== "blank");
  const mergePreview = useMemo(() => mergeWorkspaceProfiles(selectedProfiles), [selectedProfiles]);

  const toggleProfile = (id: WorkspaceProfileType) => {
    setSelectedProfiles((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleContinueFromProfiles = () => {
    if (selectedProfiles.length === 0) return;
    if (nonBlankProfiles.length === 0) {
      // Blank Workspace only -> straight to clean empty builder with zero forced defaults
      setSetupMode("manual");
      setAutoDraftConfig(null);
      setStep("configure");
      return;
    }
    setAutoDraftConfig(
      buildAutoSelectedWorkspaceConfig({ selectedProfiles, userDisplayName }),
    );
    setStep("mode-select");
  };

  const handleConfirmAutoSetup = async () => {
    const config =
      autoDraftConfig ??
      buildAutoSelectedWorkspaceConfig({ selectedProfiles, userDisplayName });
    await onCreateWorkspace({ setupMode: "auto", config });
  };

  const handleOpenManualCustomize = () => {
    setSetupMode("manual");
    setAutoDraftConfig(null);
    setStep("configure");
  };

  const handleOpenAutoReview = () => {
    setSetupMode("auto");
    setAutoDraftConfig(
      buildAutoSelectedWorkspaceConfig({ selectedProfiles, userDisplayName }),
    );
    setStep("configure");
  };

  if (step === "configure") {
    return (
      <div
        data-workspace-theme="obsidian-crimson"
        className="theme-workspace dark w-full max-w-5xl"
      >
        <CustomWorkspaceSetup
          mode="create"
          selectedProfiles={selectedProfiles}
          initialSetupMode={setupMode}
          initialConfig={setupMode === "auto" ? autoDraftConfig : null}
          submitting={submitting}
          error={error}
          onSave={async (config) => {
            await onCreateWorkspace({ setupMode, config });
          }}
          onCancel={() => setStep(nonBlankProfiles.length === 0 ? "profiles" : "mode-select")}
        />
      </div>
    );
  }

  if (step === "mode-select") {
    const draft =
      autoDraftConfig ??
      buildAutoSelectedWorkspaceConfig({ selectedProfiles, userDisplayName });

    return (
      <div className="w-full max-w-5xl space-y-7">
        <div className="space-y-2 text-center">
          <span className="inline-flex items-center rounded-full border border-[#A31C1B]/50 bg-[#A31C1B]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F5F3EF]">
            Intelligent Module Merging
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F3EF] sm:text-3xl">
            Unified{" "}
            {nonBlankProfiles.map((p) => getWorkspaceProfileOption(p).shortLabel).join(" + ")}{" "}
            Workspace
          </h1>
          <p className="mx-auto max-w-2xl text-sm text-[#D0D0D0]">
            MAX merged {mergePreview.mergedModules.length} capabilities across your selected
            profiles, deduplicating {mergePreview.duplicateMergesDetected.length} overlapping shared
            module(s) into one coherent environment.
          </p>
        </div>

        {/* Merged Preview Panel */}
        <div className="rounded-2xl border border-white/12 bg-[#06110C]/85 p-5 space-y-4">
          {mergePreview.sharedModules.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-300">
                Shared Core Modules (Deduplicated)
              </div>
              <div className="flex flex-wrap gap-2">
                {mergePreview.sharedModules.map((item) => (
                  <span
                    key={item.module.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-[#F5F3EF]"
                  >
                    <span>{item.module.label}</span>
                    {item.contributedBy.length > 1 && (
                      <span className="text-[10px] text-emerald-300">
                        ({item.contributedBy.map((p) => getWorkspaceProfileOption(p).shortLabel).join(" + ")})
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {Object.entries(mergePreview.profileSpecificModules).map(([profileKey, list]) => {
            if (!list || list.length === 0) return null;
            const meta = getWorkspaceProfileOption(profileKey as WorkspaceProfileType);
            return (
              <div key={profileKey} className="space-y-1.5 border-t border-white/10 pt-3">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#D0D0D0]">
                  {meta.shortLabel} Modules ({list.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((entry) => (
                    <span
                      key={entry.module.id}
                      className="rounded-md border border-white/12 bg-white/5 px-2 py-0.5 text-xs text-[#D0D0D0]"
                    >
                      {entry.module.label}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#A31C1B]/60 bg-[#A31C1B]/15 px-4 py-3 text-sm text-[#f7b5b3]"
          >
            {error}
          </div>
        )}

        {/* Two Choices: Auto Select vs Customize Everything */}
        <div className="grid gap-5 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-2xl border border-[#A31C1B] bg-[#06110C] p-6 shadow-[0_20px_50px_-24px_rgba(163,28,27,0.65)]">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
                  Auto Select — Let MAX Decide
                </span>
                <span className="text-xs text-[#D0D0D0]">Fast setup</span>
              </div>
              <h2 className="text-xl font-semibold text-[#F5F3EF]">Auto Select — Fast setup.</h2>
              <p className="text-xs leading-relaxed text-[#D0D0D0]">
                Automatically activates {draft.enabledModules.length} essential modules and a
                clean layout for <strong>{draft.name}</strong> without forcing paid or external
                account connections.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {draft.enabledModules.map((id) => (
                  <span
                    key={id}
                    className="rounded bg-white/10 px-2 py-0.5 text-[10.5px] text-[#F5F3EF]"
                  >
                    {mergePreview.mergedModules.find((m) => m.module.id === id)?.module.label ?? id}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <Button
                type="button"
                data-testid="auto-select-create-button"
                disabled={submitting}
                onClick={() => void handleConfirmAutoSetup()}
                className="flex-1 rounded-full bg-[#A31C1B] text-[#F5F3EF] hover:bg-[#b82221]"
              >
                {submitting ? (
                  <SpeederLoader
                    variant="inline"
                    showLabel
                    label="Creating workspace…"
                    className="text-[#F5F3EF]"
                  />
                ) : (
                  "Create My Workspace"
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                data-testid="auto-select-review-button"
                onClick={handleOpenAutoReview}
                className="rounded-full border-white/20 text-[#F5F3EF] hover:bg-white/10"
              >
                Review
              </Button>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-white/12 bg-[#1e1e1e]/85 p-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-full border border-white/20 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium text-[#D0D0D0]">
                  Customize Everything
                </span>
                <span className="text-xs text-[#D0D0D0]">Full control</span>
              </div>
              <h2 className="text-xl font-semibold text-[#F5F3EF]">
                Customize Everything — Full control.
              </h2>
              <p className="text-xs leading-relaxed text-[#D0D0D0]">
                Fine-tune workspace name, icon, accent colors, individual modules, widget sizes,
                sections, themes, automation toggles, and custom pages before creation.
              </p>
            </div>

            <div className="mt-5">
              <Button
                type="button"
                data-testid="customize-everything-button"
                disabled={submitting}
                onClick={handleOpenManualCustomize}
                className="w-full rounded-full border border-white/20 bg-white/10 text-[#F5F3EF] hover:bg-white/15"
              >
                Open Full Configuration
              </Button>
            </div>
          </div>
        </div>

        <div className="flex justify-center">
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={() => setStep("profiles")}
            className="text-xs text-[#D0D0D0] hover:text-[#F5F3EF]"
          >
            ← Change selected profiles
          </Button>
        </div>
      </div>
    );
  }

  // Step 1: 6-Option Multi-Profile Selection ("Build Your Own Productivity Universe")
  return (
    <div className="w-full max-w-6xl space-y-7">
      <div className="space-y-2.5 text-center">
        <span className="inline-flex items-center rounded-full border border-[#A31C1B]/50 bg-[#A31C1B]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F5F3EF]">
          Custom Workspace Builder
        </span>
        <h1 className="text-3xl font-semibold tracking-tight text-[#F5F3EF] sm:text-4xl">
          Build Your Own Productivity Universe
        </h1>
        <p className="mx-auto max-w-2xl text-sm leading-relaxed text-[#D0D0D0]">
          Your life is not limited to one category. Choose how you work, study, create and
          organize your life. MAX will build a workspace around you.
        </p>
      </div>

      {/* Selected Counter & Hybrid Preview Strip */}
      <div
        data-testid="selected-profile-counter"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/12 bg-[#06110C]/85 px-4 py-3 text-xs"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#F5F3EF]">
            {selectedProfiles.length === 0
              ? "Select one or multiple profiles below"
              : `${selectedProfiles.length} selected:`}
          </span>
          {selectedProfiles.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => toggleProfile(p)}
              className="inline-flex items-center gap-1 rounded-full border border-[#A31C1B]/60 bg-[#A31C1B]/20 px-2.5 py-0.5 text-[11px] font-medium text-[#F5F3EF] hover:bg-[#A31C1B]/35"
            >
              <span>{getWorkspaceProfileOption(p).shortLabel}</span>
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
        <div className="text-[#D0D0D0]">
          {nonBlankProfiles.length > 1
            ? `Hybrid merge: ${mergePreview.mergedModules.length} modules (${mergePreview.duplicateMergesDetected.length} shared merged)`
            : nonBlankProfiles.length === 1
              ? `${mergePreview.mergedModules.length} curated modules ready`
              : selectedProfiles.includes("blank")
                ? "Blank environment (0 predefined modules)"
                : "Combine profiles freely (e.g. Student + Developer)"}
        </div>
      </div>

      {/* Six Profile Cards Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {WORKSPACE_PROFILE_OPTIONS.map((profile) => {
          const selected = selectedProfiles.includes(profile.id);
          return (
            <button
              key={profile.id}
              type="button"
              aria-pressed={selected}
              data-testid={`profile-card-${profile.id}`}
              disabled={submitting}
              onClick={() => toggleProfile(profile.id)}
              className={cn(
                "group flex h-full flex-col justify-between rounded-2xl border p-5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A31C1B]",
                selected
                  ? "border-[#A31C1B] bg-[#06110C] shadow-[0_18px_40px_-22px_rgba(163,28,27,0.7)]"
                  : "border-white/12 bg-[#1c1c1c]/90 hover:border-emerald-500/40 hover:bg-[#06110C]/65",
              )}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#F5F3EF]"
                      style={selected ? { borderColor: profile.accentHex, color: profile.accentHex } : undefined}
                    >
                      <ProfileVisualIcon id={profile.id} />
                    </span>
                    <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#D0D0D0]">
                      {profile.numberLabel}
                    </span>
                  </div>

                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-bold transition-colors",
                      selected
                        ? "border-[#A31C1B] bg-[#A31C1B] text-[#F5F3EF]"
                        : "border-white/25 text-transparent",
                    )}
                  >
                    ✓
                  </span>
                </div>

                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-[#F5F3EF]">{profile.title}</h2>
                  <p className="text-xs leading-relaxed text-[#D0D0D0]">{profile.description}</p>
                </div>

                {/* Attractive visual module preview chips */}
                <div className="flex flex-wrap gap-1 border-t border-white/10 pt-3">
                  {profile.previewHighlights.map((hl) => (
                    <span
                      key={hl}
                      className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-[#D0D0D0]"
                    >
                      {hl}
                    </span>
                  ))}
                  {profile.listedModules.length > 4 && (
                    <span className="px-1 py-0.5 text-[10px] text-emerald-300">
                      +{profile.listedModules.length - 4} more
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        {onBackToRoot && (
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={onBackToRoot}
            className="h-11 rounded-full border border-white/15 px-5 text-sm text-[#D0D0D0] hover:bg-white/5 hover:text-[#F5F3EF]"
          >
            ← Back
          </Button>
        )}
        <Button
          type="button"
          data-testid="profiles-continue-button"
          disabled={submitting || selectedProfiles.length === 0}
          onClick={handleContinueFromProfiles}
          className="h-11 min-w-[260px] rounded-full bg-[#A31C1B] px-7 text-sm font-semibold text-[#F5F3EF] shadow-[0_14px_34px_-12px_rgba(163,28,27,0.85)] hover:bg-[#b82221] disabled:opacity-50"
        >
          {selectedProfiles.length === 0
            ? "Select at least one option"
            : nonBlankProfiles.length === 0
              ? "Configure Blank Workspace"
              : `Continue (${selectedProfiles.length} ${selectedProfiles.length === 1 ? "profile" : "profiles"})`}
        </Button>
      </div>
    </div>
  );
}

