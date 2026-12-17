import { useState } from "react";

import { Button } from "@max/ui";

import { RouteLink } from "@/app/router";
import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { useRouter } from "@/app/use-router";
import { AuthLayout } from "@/authentication/components/AuthLayout";
import { ProtectedRoute } from "@/authentication/components/ProtectedRoute";
import { useAuth } from "@/authentication/hooks/useAuth";
import { mapFirebaseAuthError } from "@/authentication/services/auth.service";

/**
 * Minimal authenticated session boundary page for verifying protected routes.
 * Workspace and dashboard modules are intentionally deferred to later phases.
 */
function AuthenticatedShell() {
  const { user, profile, isBusy, logout } = useAuth();
  const { navigate } = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogout = async () => {
    setError(null);
    setSigningOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (err) {
      setError(mapFirebaseAuthError(err).message);
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <AuthLayout
      title="Signed in to MAX"
      description="Your account session is active and protected."
      footer={
        <RouteLink
          to="/"
          className="font-medium text-[#D0D0D0] underline underline-offset-4 hover:text-[#F5F3EF]"
        >
          Return to MAX home
        </RouteLink>
      }
    >
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#A31C1B]/55 bg-[#A31C1B]/15 px-3.5 py-2.5 text-sm text-[#f7b5b3]"
          >
            {error}
          </div>
        )}

        <div className="max-glass-chip space-y-2 rounded-xl p-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#D0D0D0]">Account</span>
            <span className="truncate font-medium text-[#F5F3EF]">
              {profile?.displayName || user?.displayName || "MAX Member"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#D0D0D0]">Email</span>
            <span className="truncate text-[#F5F3EF]">{user?.email ?? "—"}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#D0D0D0]">Verification</span>
            <span className="rounded-full border border-[#2A8A5C]/45 bg-[#0f2e1f]/70 px-2.5 py-0.5 text-xs font-medium text-[#d1fae5]">
              {user?.emailVerified ? "Verified" : "Pending"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#D0D0D0]">Profile synced</span>
            <span className="text-xs text-[#D0D0D0]">
              {profile ? "Firestore ready" : "Syncing…"}
            </span>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[#D0D0D0]/80">
          Workspaces and productivity modules will appear here in the next development phase.
        </p>

        <Button
          type="button"
          onClick={handleLogout}
          disabled={isBusy || signingOut}
          className="h-10 w-full rounded-full bg-[#A31C1B] text-[#F5F3EF] hover:bg-[#b82221]"
        >
          {signingOut ? (
            <SpeederLoader
              variant="inline"
              showLabel
              label="Signing out…"
              className="text-[#F5F3EF]"
            />
          ) : (
            "Sign out"
          )}
        </Button>
      </div>
    </AuthLayout>
  );
}

export function AccountGatePage() {
  return (
    <ProtectedRoute requireVerifiedEmail>
      <AuthenticatedShell />
    </ProtectedRoute>
  );
}

