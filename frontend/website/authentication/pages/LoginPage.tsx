import { useEffect } from "react";

import { LoadingState } from "@max/ui";

import { RouteLink } from "@/app/router";
import { useRouter } from "@/app/use-router";
import { AuthLayout } from "@/authentication/components/AuthLayout";
import { LoginForm } from "@/authentication/components/LoginForm";
import { useAuth } from "@/authentication/hooks/useAuth";

export function LoginPage() {
  const { status, user, isBusy, signInWithEmail, signInWithGoogle } = useAuth();
  const { navigate } = useRouter();

  useEffect(() => {
    if (status !== "authenticated" || !user) return;
    if (!user.emailVerified && user.providerIds.includes("password")) {
      navigate("/verify-email", { replace: true });
    } else {
      navigate("/app", { replace: true });
    }
  }, [status, user, navigate]);

  if (status === "loading" || status === "authenticated") {
    return (
      <div className="min-h-screen bg-[#06110C] text-[#F5F3EF]">
        <LoadingState fullscreen label="Restoring your MAX session…" />
      </div>
    );
  }

  return (
    <AuthLayout
      title="Welcome back"
      description="Sign in to continue to your MAX account."
      footer={
        <>
          New to MAX?{" "}
          <RouteLink
            to="/signup"
            className="font-medium text-[#F5F3EF] underline decoration-[#A31C1B] underline-offset-4 hover:text-white"
          >
            Create an account
          </RouteLink>
        </>
      }
    >
      <LoginForm
        isBusy={isBusy}
        onEmailLogin={async (email, password) => {
          const result = await signInWithEmail({ email, password });
          if (!result.user.emailVerified && result.user.providerIds.includes("password")) {
            navigate("/verify-email", { replace: true });
          } else {
            navigate("/app", { replace: true });
          }
        }}
        onGoogleLogin={async () => {
          const result = await signInWithGoogle();
          if (result) {
            navigate("/app", { replace: true });
          }
        }}
      />
    </AuthLayout>
  );
}

