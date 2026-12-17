import { useEffect, useState } from "react";

import { Button } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { SpeederLoader } from "@/components/ui/SpeederLoader";
import { AuthLayout } from "@/authentication/components/AuthLayout";
import { ProtectedRoute } from "@/authentication/components/ProtectedRoute";
import { useAuth } from "@/authentication/hooks/useAuth";
import { mapFirebaseAuthError } from "@/authentication/services/auth.service";

function VerifyEmailContent() {
  const { user, isBusy, resendVerificationEmail, reloadSession, logout } = useAuth();
  const { navigate } = useRouter();

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<"reload" | "resend" | "logout" | null>(null);

  useEffect(() => {
    if (user?.emailVerified) {
      navigate("/app", { replace: true });
    }
  }, [user, navigate]);

  const disabled = isBusy || pendingAction !== null;

  const handleCheckVerified = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setPendingAction("reload");
    try {
      const updated = await reloadSession();
      if (
        updated?.emailVerified &&
        typeof window !== "undefined" &&
        window.location.pathname === "/verify-email"
      ) {
        navigate("/app", { replace: true });
      } else if (!updated?.emailVerified) {
        setStatusMessage("Your email is not verified yet. Open the link we sent to your inbox.");
      }
    } catch (error) {
      setErrorMessage(mapFirebaseAuthError(error).message);
    } finally {
      setPendingAction(null);
    }
  };

  const handleResend = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setPendingAction("resend");
    try {
      await resendVerificationEmail();
      setStatusMessage("A new verification email has been sent. Check your inbox and spam folder.");
    } catch (error) {
      setErrorMessage(mapFirebaseAuthError(error).message);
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

  return (
    <AuthLayout
      title="Verify your email"
      description="Confirm your email address to complete setting up your MAX account."
      footer={
        <button
          type="button"
          onClick={handleLogout}
          disabled={disabled}
          className="font-medium text-[#D0D0D0] underline underline-offset-4 transition-colors hover:text-[#F5F3EF] disabled:opacity-50"
        >
          {pendingAction === "logout" ? "Signing out…" : "Sign in with a different account"}
        </button>
      }
    >
      <div className="space-y-4">
        <div className="max-glass-chip rounded-xl p-4 text-sm text-[#D0D0D0]">
          We sent a verification link to{" "}
          <span className="font-medium text-[#F5F3EF]">{user?.email ?? "your email"}</span>. Open
          the link in your email, then return here and continue.
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-[#A31C1B]/55 bg-[#A31C1B]/15 px-3.5 py-2.5 text-sm text-[#f7b5b3]"
          >
            {errorMessage}
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className="rounded-lg border border-[#2A8A5C]/45 bg-[#0f2e1f]/70 px-3.5 py-2.5 text-sm text-[#d1fae5]"
          >
            {statusMessage}
          </div>
        )}

        <div className="flex flex-col gap-3">
          <Button
            type="button"
            disabled={disabled}
            onClick={handleCheckVerified}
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
              "I've verified my email"
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={handleResend}
            className="max-glass-chip h-10 w-full rounded-full border-white/15 bg-[#111714]/90 text-[#F5F3EF] hover:border-[#2A8A5C]/45 hover:bg-[#17211c] hover:text-[#F5F3EF]"
          >
            {pendingAction === "resend" ? (
              <SpeederLoader
                variant="inline"
                showLabel
                label="Sending email…"
                className="text-[#F5F3EF]"
              />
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

