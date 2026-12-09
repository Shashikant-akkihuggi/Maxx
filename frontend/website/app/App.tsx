import {
  AccountGatePage,
  AuthProvider,
  ForgotPasswordPage,
  LoginPage,
  SignupPage,
  VerifyEmailPage,
} from "@/authentication";
import { LandingPage } from "@/landing-page";

import { RouterProvider } from "./router";
import { useRouter } from "./use-router";

function AppRoutes() {
  const { pathname } = useRouter();

  switch (pathname) {
    case "/login":
      return <LoginPage />;
    case "/signup":
      return <SignupPage />;
    case "/forgot-password":
      return <ForgotPasswordPage />;
    case "/verify-email":
      return <VerifyEmailPage />;
    case "/app":
      return <AccountGatePage />;
    default:
      return <LandingPage />;
  }
}

/** Public website shell: provides client-side routing and Firebase auth context. */
export function App() {
  return (
    <RouterProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </RouterProvider>
  );
}
