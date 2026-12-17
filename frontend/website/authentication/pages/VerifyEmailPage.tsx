import { useEffect, useRef, useState } from "react";

import { Button } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { AuthLayout } from "@/authentication/components/AuthLayout";
import { ProtectedRoute } from "@/authentication/components/ProtectedRoute";
import { useAuth } from "@/authentication/hooks/useAuth";
import {
  isAccountFullyVerified,
  mapFirebaseAuthError,
} from "@/authentication/services/auth.service";

const RESEND_COOLDOWN_SECONDS = 60;

function computeRemainingCooldown(lastSentAtMs: number | null, nowMs: number): number {
  if (!lastSentAtMs) return 0;
  const elapsedSec = Math.floor((nowMs - lastSentAtMs) / 1000);
  return Math.max(0, RESEND_COOLDOWN_SECONDS - elapsedSec);
}

function readMaxTokenFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("maxToken");
    return token && token.trim().length > 0 ? token.trim() : null;
  } catch {
    return null;
  }
}

function stripTokenQueryFromUrl(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("maxToken")) {
      url.searchParams.delete("maxToken");
      const next = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, "", next);
    }
  } catch {
    // Ignore history restrictions cleanly.
  }
}

function VerifyEmailContent() {
  const {
    user,
    isBusy,
    verificationDelivery,
    resendVerificationEmail,
    reloadSession,
    confirmVerificationToken,
    logout,
  } = useAuth();
  const { navigate } = useRouter();

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    "reload" | "resend" | "logout" | "confirm" | null
  >(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const handledTokenRef = useRef<string | null>(null);
  const autoCheckedOnMountRef = useRef(false);

  const cooldownRemaining = computeRemainingCooldown(verificationDelivery.lastSentAtMs, nowMs);
  const verified = isAccountFullyVerified(user);
  const isGoogleUser =
    Boolean(user?.providerIds.includes("google.com")) &&
    !user?.providerIds.includes("password");

  useEffect(() => {
    if (!verificationDelivery.lastSentAtMs) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [verificationDelivery.lastSentAtMs]);

  useEffect(() => {
    if (verified) {
      navigate("/app", { replace: true });
    }
  }, [verified, navigate]);

  // If returning from Firebase/MAX email link with `?maxToken=...`, confirm server-side atomically.
  useEffect(() => {
    if (!user || verified) return;
    const rawToken = readMaxTokenFromLocation();
    if (!rawToken || handledTokenRef.current === rawToken) return;
    handledTokenRef.current = rawToken;
    stripTokenQueryFromUrl();

    setErrorMessage(null);
    setStatusMessage(null);
    setPendingAction("confirm");
    void confirmVerificationToken(rawToken)
      .then((updated) => {
        if (updated && isAccountFullyVerified(updated)) {
          navigate("/app", { replace: true });
        }
      })
      .catch((err) => {
        setErrorMessage(
          err instanceof Error ? err.message : "Could not validate your verification token.",
        );
      })
      .finally(() => {
        setPendingAction(null);
      });
  }, [user, verified, confirmVerificationToken, navigate]);

  // On mount for Email/Password users returning from Firebase hosted `/__/auth/action`,
  // reload once to pick up `emailVerified: true` automatically.
  useEffect(() => {
    if (autoCheckedOnMountRef.current || !user || verified || readMaxTokenFromLocation()) return;
    autoCheckedOnMountRef.current = true;
    void reloadSession()
      .then((updated) => {
        if (
          isAccountFullyVerified(updated) &&
          typeof window !== "undefined" &&
          window.location.pathname === "/verify-email"
        ) {
          navigate("/app", { replace: true });
        }
      })
      .catch(() => {
        // User can refresh manually.
      });
  }, [user, verified, reloadSession, navigate]);

  const disabled = isBusy || pendingAction !== null;

  const handleCheckVerified = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setPendingAction("reload");
    try {
      const updated = await reloadSession();
      if (
        isAccountFullyVerified(updated) &&
        typeof window !== "undefined" &&
        window.location.pathname === "/verify-email"
      ) {
        navigate("/app", { replace: true });
      } else {
        setStatusMessage(
          isGoogleUser
            ? "MAX email verification is not complete yet. Open the verification link sent to your Google email (check Spam/Junk too), then return via that link."
            : "Your email is still marked unverified. Open the link in your email (check Spam/Junk too), then click Refresh verification status again.",
        );
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : mapFirebaseAuthError(error).message,
      );
    } finally {
      setPendingAction(null);
    }
  };

  const handleResend = async () => {
    if (cooldownRemaining > 0) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setPendingAction("resend");
    try {
      await resendVerificationEmail();
      setNowMs(Date.now());
      setStatusMessage(
        `Verification email accepted by Firebase for ${user?.email ?? "your email"}. Check your inbox and spam/junk folder.`,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error && error.name !== "FirebaseError"
          ? error.message
          : mapFirebaseAuthError(error).message,
      );
    } finally {
      setPendingAction(null);
    }
  };

  const handleLogout = async () => {
    setErrorMessage(null);
    setPendingAction("logout");
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      setErrorMessage(mapFirebaseAuthError(error).message);
    } finally {
      setPendingAction(null);
    }
  };

  const effectiveError = errorMessage ?? (!statusMessage ? verificationDelivery.error : null);
  const showInitialSentBanner =
    !effectiveError && !statusMessage && verificationDelivery.sent;

  return (
    <AuthLayout
      title="Verify your email"
      description={
        isGoogleUser
          ? "Verify your Google account email address to activate MAX workspace access."
          : "Confirm your email address before accessing your MAX workspace."
      }
      footer={
        <button
          type="button"
          onClick={handleLogout}
          disabled={disabled}
          className="font-medium text-[#D0D0D0] underline underline-offset-4 transition-colors hover:text-[#F5F3EF] disabled:opacity-50"
        >
          {pendingAction === "logout" ? "Signing out…" : "Sign out and use a different account"}
        </button>
      }
    >
      <div className="space-y-4">
        <div className="max-glass-chip space-y-2 rounded-xl p-4 text-sm text-[#D0D0D0]">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B8B8B8]">
              Registered email
            </span>
            <p
              data-testid="verify-registered-email"
              className="mt-0.5 break-all font-medium text-[#F5F3EF]"
            >
              {user?.email ?? "No email available"}
            </p>
          </div>
          <p className="text-xs leading-relaxed text-[#D0D0D0]">
            {isGoogleUser
              ? "MAX requires one-time email confirmation for every account, including Google Sign-In. Check your inbox and your "
              : "Check your inbox for a verification email from MAX / Firebase, and check your "}
            <strong className="text-[#F5F3EF]">Spam or Junk folder</strong> if you don&apos;t see it
            within a minute.
          </p>
        </div>

        {pendingAction === "confirm" && (
          <div className="rounded-lg border border-white/15 bg-[#111714]/90 px-3.5 py-2.5 text-xs text-[#F5F3EF]">
            <SpeederLoader
              variant="inline"
              showLabel
              label="Validating single-use verification link…"
              className="text-[#F5F3EF]"
            />
          </div>
        )}

        {showInitialSentBanner && (
          <div
            role="status"
            data-testid="verify-sent-banner"
            className="rounded-lg border border-[#2A8A5C]/45 bg-[#0f2e1f]/70 px-3.5 py-2.5 text-xs text-[#d1fae5]"
          >
            Verification email sent to{" "}
            <span className="font-medium">{verificationDelivery.email ?? user?.email}</span>. Open
            the link in your email to activate MAX workspace access.
          </div>
        )}

        {effectiveError && (
          <div
            role="alert"
            data-testid="verify-error-banner"
            className="rounded-lg border border-[#A31C1B]/55 bg-[#A31C1B]/15 px-3.5 py-2.5 text-xs text-[#f7b5b3]"
          >
            {effectiveError}
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            data-testid="verify-status-banner"
            className="rounded-lg border border-[#2A8A5C]/45 bg-[#0f2e1f]/70 px-3.5 py-2.5 text-xs text-[#d1fae5]"
          >
            {statusMessage}
          </div>
        )}

        <div className="flex flex-col gap-3">
          <Button
            type="button"
            disabled={disabled}
            onClick={handleCheckVerified}
            data-testid="verify-refresh-button"
            className="h-10 w-full rounded-full bg-[#A31C1B] text-[#F5F3EF] shadow-[0_10px_28px_-10px_rgba(163,28,27,0.8)] hover:bg-[#b82221]"
          >
            {pendingAction === "reload" ? (
              <SpeederLoader
                variant="inline"
                showLabel
                label="Checking verification…"
                className="text-[#F5F3EF]"
              />
            ) : (
              "Refresh verification status"
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={disabled || cooldownRemaining > 0}
            onClick={handleResend}
            data-testid="verify-resend-button"
            className="max-glass-chip h-10 w-full rounded-full border-white/15 bg-[#111714]/90 text-[#F5F3EF] hover:border-[#2A8A5C]/45 hover:bg-[#17211c] hover:text-[#F5F3EF]"
          >
            {pendingAction === "resend" ? (
              <SpeederLoader
                variant="inline"
                showLabel
                label="Sending email…"
                className="text-[#F5F3EF]"
              />
            ) : cooldownRemaining > 0 ? (
              `Resend available in ${cooldownRemaining}s`
            ) : (
              "Resend verification email"
            )}
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  return (
    <ProtectedRoute requireVerifiedEmail={false}>
      <VerifyEmailContent />
    </ProtectedRoute>
  );
}
