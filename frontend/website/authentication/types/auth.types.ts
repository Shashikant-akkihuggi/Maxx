import type { Timestamp } from "firebase/firestore";

/** Auth route paths exposed by the public website. */
export type AuthRoutePath = "/login" | "/signup" | "/forgot-password" | "/verify-email";

/** Core user profile stored at `users/{uid}` in Cloud Firestore. */
export interface UserProfile {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  providerIds: string[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

/** Normalized user summary exposed by AuthContext (no sensitive tokens/secrets). */
export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  providerIds: string[];
}

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AuthErrorInfo {
  code: string;
  message: string;
  cancelled?: boolean;
}

export interface SignUpInput {
  displayName: string;
  email: string;
  password: string;
}

export interface SignInInput {
  email: string;
  password: string;
}

export interface SignUpResult {
  user: AuthUser;
  profile: UserProfile | null;
  verificationSent: boolean;
}

export interface AuthActionResult {
  user: AuthUser;
  profile: UserProfile | null;
}

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  profile: UserProfile | null;
  isBusy: boolean;
  signUpWithEmail: (input: SignUpInput) => Promise<SignUpResult>;
  signInWithEmail: (input: SignInInput) => Promise<AuthActionResult>;
  signInWithGoogle: () => Promise<AuthActionResult | null>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  reloadSession: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
}

