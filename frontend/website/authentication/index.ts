export { AuthProvider } from "./context/AuthProvider";
export { useAuth } from "./hooks/useAuth";
export { ProtectedRoute } from "./components/ProtectedRoute";
export { AccountGatePage } from "./pages/AccountGatePage";
export { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
export { LoginPage } from "./pages/LoginPage";
export { SignupPage } from "./pages/SignupPage";
export { VerifyEmailPage } from "./pages/VerifyEmailPage";
export type {
  AuthActionResult,
  AuthContextValue,
  AuthErrorInfo,
  AuthRoutePath,
  AuthStatus,
  AuthUser,
  SignInInput,
  SignUpInput,
  SignUpResult,
  UserProfile,
} from "./types/auth.types";

