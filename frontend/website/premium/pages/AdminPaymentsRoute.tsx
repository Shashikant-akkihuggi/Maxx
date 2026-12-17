import { useEffect, useState } from "react";

import { Button, Container, LoadingState, Logo } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { ProtectedRoute, useAuth } from "@/authentication";
import { AdminPaymentsPage } from "@/premium/pages/AdminPaymentsPage";
import { checkAdminAccess } from "@/premium/services/admin-payments.service";

function AdminPaymentsGuard() {
  const { user } = useAuth();
  const { navigate } = useRouter();
  const uid = user?.uid ?? null;

  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);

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

  if (checking) {
    return (
      <div className="min-h-screen bg-[#06110C] text-[#F5F3EF]">
        <LoadingState fullscreen label="Verifying administrator authorization…" />
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#06110C] px-4 text-[#F5F3EF]">
        <div
          data-testid="admin-access-denied"
          className="w-full max-w-md space-y-4 rounded-2xl border border-white/15 bg-white/5 p-6 text-center"
        >
          <h1 className="text-lg font-semibold">Administrator Access Required</h1>
          <p className="text-xs text-[#D0D0D0]">
            This route is restricted to verified MAX administrators. Your current account does not
            hold server-side admin privileges.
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
      data-workspace-theme="obsidian"
      className="dark theme-workspace min-h-screen bg-background text-foreground"
    >
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
        <Container className="flex h-12 max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Logo size={22} />
            <span className="text-xs font-medium text-muted-foreground">/ Admin Panel</span>
          </div>
          <div className="flex items-center gap-3">
            {user?.email && (
              <span className="hidden text-xs text-muted-foreground sm:inline">{user.email}</span>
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
      <main className="bg-background-secondary py-8">
        <Container className="max-w-5xl">
          <AdminPaymentsPage onBackToDashboard={() => navigate("/app")} />
        </Container>
      </main>
    </div>
  );
}

/** Protected `/admin/payments` route enforcing Firebase Auth + backend admin role verification. */
export function AdminPaymentsRoute() {
  return (
    <ProtectedRoute>
      <AdminPaymentsGuard />
    </ProtectedRoute>
  );
}
