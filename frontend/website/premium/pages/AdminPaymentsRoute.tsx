import { useEffect, useState } from "react";

import {
  DEFAULT_WORKSPACE_THEME_ID,
  WORKSPACE_THEMES,
  getWorkspaceTheme,
  type WorkspaceThemeId,
  Button,
  Container,
  Logo,
  cn,
} from "@max/ui";

import { useRouter } from "@/app/use-router";
import { ProtectedRoute, useAuth } from "@/authentication";
import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { AdminPaymentsPage } from "@/premium/pages/AdminPaymentsPage";
import { checkAdminAccess } from "@/premium/services/admin-payments.service";
import {
  loadSavedWorkspaceTheme,
  loadWorkspacePreferences,
  saveWorkspacePreferences,
} from "@/workspace/services/workspace-preferences.service";

function AdminPaymentsGuard() {
  const { user } = useAuth();
  const { navigate } = useRouter();
  const uid = user?.uid ?? null;

  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [themeId, setThemeId] = useState<WorkspaceThemeId>(() =>
    uid ? loadSavedWorkspaceTheme(uid) : DEFAULT_WORKSPACE_THEME_ID,
  );

  useEffect(() => {
    setThemeId(uid ? loadSavedWorkspaceTheme(uid) : DEFAULT_WORKSPACE_THEME_ID);
  }, [uid]);

  useEffect(() => {
    let active = true;
    if (!uid) {
      setAuthorized(false);
      setChecking(false);
      return;
    }
    setChecking(true);
    void checkAdminAccess()
      .then((allowed) => {
        if (!active) return;
        setAuthorized(allowed);
        setChecking(false);
      })
      .catch(() => {
        if (!active) return;
        setAuthorized(false);
        setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [uid]);

  const activeTheme = getWorkspaceTheme(themeId);

  // Sync the active MAX theme onto <html> so both page surfaces and Modal portals
  // rendered into document.body inherit the exact semantic contrast tokens.
  useEffect(() => {
    if (!authorized) return;
    const root = document.documentElement;
    root.dataset.workspaceTheme = themeId;
    if (activeTheme.colorScheme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    return () => {
      delete root.dataset.workspaceTheme;
      root.classList.remove("dark");
    };
  }, [authorized, themeId, activeTheme.colorScheme]);

  const handleSelectTheme = (nextId: WorkspaceThemeId) => {
    setThemeId(nextId);
    const prefs = loadWorkspacePreferences(uid);
    saveWorkspacePreferences({ ...prefs, themeId: nextId }, uid);
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-[#06110C] text-[#F5F3EF]">
        <SpeederLoader
          variant="fullpage"
          className="text-[#F5F3EF]"
          label="Verifying administrator authorization…"
        />
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#06110C] px-4 text-[#F5F3EF]">
        <div
          data-testid="admin-access-denied"
          className="w-full max-w-md space-y-4 rounded-xl border border-[#24322B] bg-[#171717] p-6 text-center shadow-popover"
        >
          <div className="mx-auto inline-flex items-center gap-2 rounded-md border border-[#A31C1B]/50 bg-[#A31C1B]/15 px-2.5 py-1 text-[11px] font-medium text-[#F5F3EF]">
            Restricted Operations Route
          </div>
          <h1 className="text-lg font-semibold text-[#F5F3EF]">
            Administrator Access Required
          </h1>
          <p className="text-xs leading-relaxed text-[#B8B8B8]">
            This payment administration console is restricted to verified MAX administrators. Your
            current account does not hold server-side admin privileges.
          </p>
          <Button type="button" variant="outline" onClick={() => navigate("/app", { replace: true })}>
            Return to Workspace
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-workspace-theme={themeId}
      className={cn(
        "theme-workspace flex min-h-screen flex-col bg-background text-foreground",
        activeTheme.colorScheme === "dark" && "dark",
      )}
    >
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-md">
        <Container className="flex min-h-14 max-w-7xl flex-wrap items-center justify-between gap-3 py-2">
          <div className="flex items-center gap-3">
            <Logo size={24} />
            <span className="h-5 w-px bg-border" aria-hidden="true" />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-foreground">
                Payment Administration
              </span>
              <span className="hidden rounded border border-border bg-background-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-block">
                Direct UPI · ₹100.00 INR
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Compact 5-theme MAX switcher */}
            <div
              role="group"
              aria-label="MAX dashboard theme"
              className="hidden items-center gap-1 rounded-md border border-border bg-background-secondary px-1.5 py-1 md:flex"
            >
              {WORKSPACE_THEMES.map((item) => {
                const selected = item.id === themeId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.name}
                    aria-label={`Switch theme to ${item.name}`}
                    aria-pressed={selected}
                    onClick={() => handleSelectTheme(item.id)}
                    className={cn(
                      "flex h-5 w-5 items-center justify-center rounded transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected && "ring-2 ring-ring ring-offset-1 ring-offset-background",
                    )}
                    style={{ backgroundColor: item.swatches.background }}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-white/25"
                      style={{ backgroundColor: item.swatches.accent }}
                    />
                  </button>
                );
              })}
            </div>

            {user?.email && (
              <div
                data-testid="admin-header-email"
                className="flex items-center gap-2 rounded-md border border-border bg-background-secondary px-2.5 py-1 text-xs"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                  aria-hidden="true"
                />
                <span className="max-w-[200px] truncate font-medium text-foreground">
                  {user.email}
                </span>
              </div>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => navigate("/app")}
            >
              Back to Workspace
            </Button>
          </div>
        </Container>
      </header>

      <main className="flex-1 bg-background-secondary py-6 sm:py-8">
        <Container className="max-w-7xl">
          <AdminPaymentsPage
            adminEmail={user?.email ?? null}
            onBackToDashboard={() => navigate("/app")}
          />
        </Container>
      </main>
    </div>
  );
}

/** Protected `/admin/payments` route enforcing Firebase Auth, verified email, and admin role. */
export function AdminPaymentsRoute() {
  return (
    <ProtectedRoute requireVerifiedEmail>
      <AdminPaymentsGuard />
    </ProtectedRoute>
  );
}
