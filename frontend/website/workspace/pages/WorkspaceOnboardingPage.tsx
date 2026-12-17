import { useEffect, useState } from "react";

import type { WorkspaceKind, WorkspaceSetupMode } from "@max/types";
import { Button, Logo, cn } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { ProtectedRoute, useAuth } from "@/authentication";
import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { CustomWorkspaceBuilderWizard } from "@/workspace/components/CustomWorkspaceBuilderWizard";
import { useWorkspaceSession } from "@/workspace/hooks/useWorkspaceSession";
import type { CustomWorkspaceConfigInput } from "@/workspace/types/workspace.types";

type OnboardingRootStep = "choose-type" | "custom-builder";

interface OnboardingOptionCard {
  kind: WorkspaceKind;
  badge: string;
  title: string;
  description: string;
  highlights: readonly string[];
}

const ONBOARDING_OPTIONS: readonly OnboardingOptionCard[] = [
  {
    kind: "custom",
    badge: "Modular Universe",
    title: "Custom Workspace",
    description: "Build your own productivity environment from scratch or combine multiple profiles.",
    highlights: [
      "Choose from Student, Professional, Developer, Entrepreneur, Personal Life, or Blank",
      "Combine multiple profiles intelligently into one unified hybrid workspace",
      "Fast Auto Select setup or full manual module & dashboard control",
    ],
  },
  {
    kind: "prebuilt",
    badge: "Complete suite",
    title: "Pre-built Workspace",
    description: "Start immediately with the complete MAX productivity environment.",
    highlights: [
      "Tasks, Goals, Habits, Focus Sessions & Calendar ready out of the box",
      "Real-time Productivity Analytics and local AI Coach included",
      "Five switchable MAX visual themes via the interactive pull-cord",
    ],
  },
];

function OnboardingOptionIcon({ kind }: { kind: WorkspaceKind }) {
  if (kind === "custom") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <path d="M17.5 14v7M14 17.5h7" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
      <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
    </svg>
  );
}

function WorkspaceOnboardingShell() {
  const { user, profile, logout } = useAuth();
  const { navigate } = useRouter();
  const uid = user?.uid ?? null;
  const session = useWorkspaceSession(uid);

  const [rootStep, setRootStep] = useState<OnboardingRootStep>("choose-type");
  const [selectedKind, setSelectedKind] = useState<WorkspaceKind>("custom");
  const [signingOut, setSigningOut] = useState(false);

  const displayName = profile?.displayName || user?.displayName || null;

  useEffect(() => {
    if (session.status === "ready") {
      navigate("/app", { replace: true });
    }
  }, [session.status, navigate]);

  const handleContinueType = async () => {
    if (session.submitting) return;
    if (selectedKind === "prebuilt") {
      const created = await session.completeOnboarding("prebuilt");
      if (created) {
        navigate("/app", { replace: true });
      }
      return;
    }
    setRootStep("custom-builder");
  };

  const handleCreateCustomWorkspace = async (params: {
    setupMode: WorkspaceSetupMode;
    config: CustomWorkspaceConfigInput;
  }) => {
    if (session.submitting) return;
    const created = await session.completeOnboarding("custom", {
      setupMode: params.setupMode,
      config: params.config,
      userDisplayName: displayName,
    });
    if (created) {
      navigate("/app", { replace: true });
    }
  };

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  if (session.status === "loading" || session.status === "ready") {
    return (
      <div className="min-h-screen bg-[#06110C] text-[#F5F3EF]">
        <SpeederLoader
          variant="fullpage"
          className="text-[#F5F3EF]"
          label={
            session.status === "ready"
              ? "Opening your MAX workspace…"
              : "Checking your workspace status…"
          }
        />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#171717] text-[#F5F3EF]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(163,28,27,0.14),transparent_46%),radial-gradient(circle_at_85%_82%,rgba(16,66,43,0.28),transparent_52%)]"
      />

      <header className="relative z-10 border-b border-white/10 bg-[#06110C]/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} />
          <div className="flex items-center gap-3 text-xs text-[#D0D0D0]">
            {user?.email && <span className="hidden truncate sm:inline">{user.email}</span>}
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut || session.submitting}
              className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-[#F5F3EF] transition-colors hover:bg-white/10 disabled:opacity-50"
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:px-6 sm:py-12">
        {session.status === "error" ? (
          <div
            role="alert"
            className="mx-auto flex max-w-2xl flex-col items-start justify-between gap-3 rounded-xl border border-[#A31C1B]/60 bg-[#A31C1B]/15 px-4 py-3 text-sm text-[#f7b5b3] sm:flex-row sm:items-center"
          >
            <span>{session.error || "Unable to load your workspace state."}</span>
            <Button
              type="button"
              size="sm"
              onClick={() => void session.refresh()}
              className="shrink-0 bg-[#A31C1B] text-[#F5F3EF] hover:bg-[#b82221]"
            >
              Retry check
            </Button>
          </div>
        ) : rootStep === "custom-builder" ? (
          <CustomWorkspaceBuilderWizard
            userDisplayName={displayName}
            submitting={session.submitting}
            error={session.error}
            onBackToRoot={() => setRootStep("choose-type")}
            onCreateWorkspace={handleCreateCustomWorkspace}
          />
        ) : (
          <div className="w-full max-w-4xl space-y-8">
            <div className="space-y-3 text-center">
              <span className="inline-flex items-center rounded-full border border-[#A31C1B]/50 bg-[#A31C1B]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F5F3EF]">
                First-time workspace setup
              </span>
              <h1 className="text-3xl font-semibold tracking-tight text-[#F5F3EF] sm:text-4xl">
                Welcome to MAX
              </h1>
              <p className="mx-auto max-w-xl text-sm leading-relaxed text-[#D0D0D0] sm:text-base">
                {displayName ? `Hi ${displayName}, choose ` : "Choose "}
                how you want to start. Launch immediately with the complete Pre-built Workspace or
                build a personalized Custom Workspace around your roles.
              </p>
            </div>

            {session.error && (
              <div
                role="alert"
                className="mx-auto max-w-2xl rounded-xl border border-[#A31C1B]/60 bg-[#A31C1B]/15 px-4 py-3 text-sm text-[#f7b5b3]"
              >
                {session.error}
              </div>
            )}

            <div
              role="radiogroup"
              aria-label="Choose workspace type"
              className="grid gap-5 md:grid-cols-2"
            >
              {ONBOARDING_OPTIONS.map((option) => {
                const selected = selectedKind === option.kind;
                return (
                  <button
                    key={option.kind}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`onboarding-option-${option.kind}`}
                    disabled={session.submitting}
                    onClick={() => setSelectedKind(option.kind)}
                    className={cn(
                      "group relative flex h-full flex-col justify-between rounded-2xl border p-6 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A31C1B]",
                      selected
                        ? "border-[#A31C1B] bg-[#06110C] shadow-[0_20px_50px_-24px_rgba(163,28,27,0.65)]"
                        : "border-white/12 bg-[#1e1e1e]/85 hover:border-emerald-500/40 hover:bg-[#06110C]/65",
                    )}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div
                          className={cn(
                            "flex h-10 w-10 items-center justify-center rounded-xl border transition-colors",
                            selected
                              ? "border-[#A31C1B]/60 bg-[#A31C1B]/20 text-[#F5F3EF]"
                              : "border-white/10 bg-white/5 text-[#D0D0D0] group-hover:text-[#F5F3EF]",
                          )}
                        >
                          <OnboardingOptionIcon kind={option.kind} />
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
                            {option.badge}
                          </span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex h-5 w-5 items-center justify-center rounded-full border transition-colors",
                              selected
                                ? "border-[#A31C1B] bg-[#A31C1B] text-[#F5F3EF]"
                                : "border-white/25 bg-transparent",
                            )}
                          >
                            {selected && (
                              <svg
                                viewBox="0 0 16 16"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth={2.2}
                                className="h-3 w-3"
                              >
                                <path
                                  d="M3.5 8.5l3 3 6-6.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            )}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <h2 className="text-xl font-semibold text-[#F5F3EF]">{option.title}</h2>
                        <p className="text-sm leading-relaxed text-[#D0D0D0]">
                          {option.description}
                        </p>
                      </div>

                      <ul className="space-y-2 border-t border-white/10 pt-4 text-xs text-[#D0D0D0]">
                        {option.highlights.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <span
                              aria-hidden="true"
                              className={cn(
                                "mt-1 h-1.5 w-1.5 shrink-0 rounded-full",
                                selected ? "bg-[#A31C1B]" : "bg-emerald-400/70",
                              )}
                            />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col items-center gap-3 pt-2">
              <Button
                type="button"
                data-testid="onboarding-continue-button"
                disabled={session.submitting}
                onClick={() => void handleContinueType()}
                className="h-11 min-w-[260px] rounded-full bg-[#A31C1B] px-7 text-sm font-semibold text-[#F5F3EF] shadow-[0_14px_34px_-12px_rgba(163,28,27,0.85)] transition-all hover:bg-[#b82221] disabled:opacity-60"
              >
                {session.submitting ? (
                  <SpeederLoader
                    variant="inline"
                    showLabel
                    label="Initializing MAX Workspace…"
                    className="text-[#F5F3EF]"
                  />
                ) : selectedKind === "custom" ? (
                  "Build Custom Workspace"
                ) : (
                  "Launch Pre-built Workspace"
                )}
              </Button>
              <p className="text-xs text-[#D0D0D0]/75">
                Your selection is saved securely to your MAX account.
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

/** First-time workspace onboarding route mounted at `/onboarding/workspace`. */
export function WorkspaceOnboardingPage() {
  return (
    <ProtectedRoute requireVerifiedEmail>
      <WorkspaceOnboardingShell />
    </ProtectedRoute>
  );
}
