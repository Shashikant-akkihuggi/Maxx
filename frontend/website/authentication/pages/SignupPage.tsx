import { useEffect } from "react";

import { LoadingState } from "@max/ui";

import { RouteLink } from "@/app/router";
import { useRouter } from "@/app/use-router";
import { AuthLayout } from "@/authentication/components/AuthLayout";
import { SignupForm } from "@/authentication/components/SignupForm";
import { useAuth } from "@/authentication/hooks/useAuth";

export function SignupPage() {
  const { status, user, isBusy, signUpWithEmail, signInWithGoogle } = useAuth();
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
      title="Create your MAX account"
      description="Set up your local-first productivity identity."
      footer={
        <>
          Already have an account?{" "}
          <RouteLink
            to="/login"
            className="font-medium text-[#F5F3EF] underline decoration-[#A31C1B] underline-offset-4 hover:text-white"
          >
            Sign in
          </RouteLink>
        </>
      }
    >
      <SignupForm
        isBusy={isBusy}
        onEmailSignup={async (input) => {
          await signUpWithEmail(input);
          navigate("/verify-email", { replace: true });
        }}
        onGoogleSignup={async () => {
          const result = await signInWithGoogle();
          if (result) {
            navigate("/app", { replace: true });
          }
        }}
      />
    </AuthLayout>
  );
}

