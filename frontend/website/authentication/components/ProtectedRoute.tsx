import { useEffect } from "react";
import type { ReactNode } from "react";

import { useRouter } from "@/app/use-router";
import { useAuth } from "@/authentication/hooks/useAuth";
import { SpeederLoader } from "@/components/ui/SpeederLoader";

export interface ProtectedRouteProps {
  children: ReactNode;
  /** When true, unverified email/password accounts are routed to /verify-email. */
  requireVerifiedEmail?: boolean;
}

/**
 * Authentication guard for protected routes.
 * - Shows a loading screen while Firebase restores the persisted session.
 * - Redirects unauthenticated visitors to /login without flashing protected UI.
 */
export function ProtectedRoute({
  children,
  requireVerifiedEmail = false,
}: ProtectedRouteProps) {
  const { status, user } = useAuth();
  const { navigate } = useRouter();

  const needsVerification =
    requireVerifiedEmail &&
    status === "authenticated" &&
    user !== null &&
    !user.emailVerified &&
    user.providerIds.includes("password");

  useEffect(() => {
    if (status === "unauthenticated") {
      navigate("/login", { replace: true });
    } else if (needsVerification) {
      navigate("/verify-email", { replace: true });
    }
  }, [status, needsVerification, navigate]);

  if (status === "loading" || status === "unauthenticated" || needsVerification) {
    return (
      <div className="min-h-screen bg-[#06110C] text-[#F5F3EF]">
        <SpeederLoader
          variant="fullpage"
          className="text-[#F5F3EF]"
          label={
            status === "loading" ? "Restoring your MAX session…" : "Redirecting…"
          }
        />
      </div>
    );
  }

  return <>{children}</>;
}

