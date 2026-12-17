import { useEffect } from "react";
import type { ReactNode } from "react";

import { useRouter } from "@/app/use-router";
import { useAuth } from "@/authentication/hooks/useAuth";
import { isAccountFullyVerified } from "@/authentication/services/auth.service";
import { SpeederLoader } from "@/components/ui/SpeederLoader";

export interface ProtectedRouteProps {
  children: ReactNode;
  /** Enforce MAX universal email verification across Email/Password and Google Sign-In. */
  requireVerifiedEmail?: boolean;
}

/**
 * Authentication guard for protected routes.
 * - Shows a loading screen while Firebase restores the session or checks MAX verification.
 * - Redirects unauthenticated visitors to `/login`.
 * - Redirects any unverified account (Email/Password OR Google Sign-In) to `/verify-email`.
 */
export function ProtectedRoute({
  children,
  requireVerifiedEmail = false,
}: ProtectedRouteProps) {
  const { status, user, maxVerificationChecking } = useAuth();
  const { navigate } = useRouter();

  const checkingVerification =
    requireVerifiedEmail &&
    status === "authenticated" &&
    user !== null &&
    Boolean(maxVerificationChecking);

  const needsVerification =
    requireVerifiedEmail &&
    status === "authenticated" &&
    user !== null &&
    !checkingVerification &&
    !isAccountFullyVerified(user);

  useEffect(() => {
    if (status === "unauthenticated") {
      navigate("/login", { replace: true });
    } else if (needsVerification) {
      navigate("/verify-email", { replace: true });
    }
  }, [status, needsVerification, navigate]);

  if (
    status === "loading" ||
    status === "unauthenticated" ||
    checkingVerification ||
    needsVerification
  ) {
    return (
      <div className="min-h-screen bg-[#06110C] text-[#F5F3EF]">
        <SpeederLoader
          variant="fullpage"
          className="text-[#F5F3EF]"
          label={
            status === "loading"
              ? "Restoring your MAX session…"
              : checkingVerification
                ? "Verifying MAX account security…"
                : "Redirecting…"
          }
        />
      </div>
    );
  }

  return <>{children}</>;
}
