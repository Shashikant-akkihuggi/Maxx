import { RouteLink } from "@/app/router";
import { AuthLayout } from "@/authentication/components/AuthLayout";
import { ForgotPasswordForm } from "@/authentication/components/ForgotPasswordForm";
import { useAuth } from "@/authentication/hooks/useAuth";

export function ForgotPasswordPage() {
  const { isBusy, sendPasswordReset } = useAuth();

  return (
    <AuthLayout
      title="Reset your password"
      description="Enter your email address and we will send you a password reset link."
      footer={
        <RouteLink
          to="/login"
          className="font-medium text-[#F5F3EF] underline decoration-[#A31C1B] underline-offset-4 hover:text-white"
        >
          Back to sign in
        </RouteLink>
      }
    >
      <ForgotPasswordForm isBusy={isBusy} onResetPassword={sendPasswordReset} />
    </AuthLayout>
  );
}

