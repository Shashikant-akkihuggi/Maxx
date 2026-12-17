import {
  AuthProvider,
  AuthSplitPage,
  ForgotPasswordPage,
  VerifyEmailPage,
} from "@/authentication";
import { LandingPage } from "@/landing-page";
import { AdminPaymentsRoute, PremiumProvider } from "@/premium";
import { WorkspaceOnboardingPage, WorkspacePage } from "@/workspace";

import { RouterProvider } from "./router";
import { useRouter } from "./use-router";

function AppRoutes() {
  const { pathname } = useRouter();

  if (pathname === "/login" || pathname === "/signup") {
    return <AuthSplitPage mode={pathname === "/signup" ? "signup" : "login"} />;
  }

  switch (pathname) {
    case "/forgot-password":
      return <ForgotPasswordPage />;
    case "/verify-email":
      return <VerifyEmailPage />;
    case "/onboarding/workspace":
      return <WorkspaceOnboardingPage />;
    case "/admin/payments":
      return <AdminPaymentsRoute />;
    case "/app":
      return <WorkspacePage />;
    default:
      return <LandingPage />;
  }
}

/** Public website shell: provides client-side routing and Firebase auth context. */
export function App() {
  return (
    <RouterProvider>
      <AuthProvider>
        <PremiumProvider>
          <AppRoutes />
        </PremiumProvider>
      </AuthProvider>
    </RouterProvider>
  );
}
