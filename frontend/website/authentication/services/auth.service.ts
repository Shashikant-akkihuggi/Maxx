import { FirebaseError } from "firebase/app";
import {
  type ActionCodeSettings,
  GoogleAuthProvider,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import type { Unsubscribe, User } from "firebase/auth";

import { FirebaseConfigError, getFirebaseAuth } from "@/lib/firebase";

import type {
  AuthErrorInfo,
  AuthUser,
  SignInInput,
  SignUpInput,
} from "@/authentication/types/auth.types";

let persistencePromise: Promise<void> | null = null;

function ensurePersistence(): Promise<void> {
  if (!persistencePromise) {
    const auth = getFirebaseAuth();
    persistencePromise = setPersistence(auth, browserLocalPersistence).catch(() => {
      // Fallback to Firebase's default persistence if browser storage is restricted.
    });
  }
  return persistencePromise;
}

/** Projects a Firebase `User` into the minimal public-safe `AuthUser` shape. */
export function toAuthUser(user: User): AuthUser {
  const providerIds = user.providerData
    .map((entry) => entry.providerId)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  return {
    uid: user.uid,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    photoURL: user.photoURL ?? null,
    emailVerified: user.emailVerified,
    providerIds: Array.from(new Set(providerIds)),
  };
}

/** Maps internal Firebase errors into safe, user-facing messages. */
export function mapFirebaseAuthError(error: unknown): AuthErrorInfo {
  if (error instanceof FirebaseConfigError) {
    return {
      code: "firebase/not-configured",
      message: "Authentication is not configured for this environment yet.",
    };
  }

  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "auth/email-already-in-use":
        return {
          code: error.code,
          message: "An account with this email already exists. Try signing in instead.",
        };
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return {
          code: error.code,
          message: "Incorrect email or password. Please check your credentials and try again.",
        };
      case "auth/invalid-email":
        return {
          code: error.code,
          message: "Please enter a valid email address.",
        };
      case "auth/weak-password":
        return {
          code: error.code,
          message: "Password is too weak. Choose a stronger password with at least 8 characters.",
        };
      case "auth/too-many-requests":
        return {
          code: error.code,
          message: "Too many attempts. Please wait a few minutes before trying again.",
        };
      case "auth/network-request-failed":
        return {
          code: error.code,
          message: "Network connection failed. Check your internet connection and try again.",
        };
      case "auth/popup-closed-by-user":
      case "auth/cancelled-popup-request":
        return {
          code: error.code,
          message: "Google sign-in was cancelled.",
          cancelled: true,
        };
      case "auth/popup-blocked":
        return {
          code: error.code,
          message: "Pop-up was blocked by your browser. Please allow pop-ups for this site.",
        };
      case "auth/account-exists-with-different-credential":
        return {
          code: error.code,
          message: "An account already exists with this email using a different sign-in method.",
        };
      case "auth/user-disabled":
        return {
          code: error.code,
          message: "This account has been disabled. Contact support for assistance.",
        };
      case "auth/requires-recent-login":
        return {
          code: error.code,
          message: "Please sign in again before completing this action.",
        };
      case "auth/unauthorized-continue-uri":
      case "auth/invalid-continue-uri":
      case "auth/missing-continue-uri":
        return {
          code: error.code,
          message:
            "Verification link redirect URL is not authorized in Firebase Authentication. Add this host under Authorized domains in Firebase Console.",
        };
      case "auth/quota-exceeded":
        return {
          code: error.code,
          message:
            "Firebase email verification quota has been reached. Try again later or configure a custom SMTP sender in Firebase Console.",
        };
      default:
        return {
          code: error.code,
          message: "Unable to complete authentication right now. Please try again.",
        };
    }
  }

  return {
    code: "auth/unknown",
    message: "An unexpected error occurred. Please try again.",
  };
}

/** Subscribe to Firebase Auth state changes (used to restore persistent sessions). */
export function subscribeToAuthState(
  callback: (user: User | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const auth = getFirebaseAuth();
  void ensurePersistence();
  return onAuthStateChanged(auth, callback, onError);
}

/**
 * Build `ActionCodeSettings` so clicking the Firebase email verification link
 * returns the user to MAX's `/verify-email` route instead of stopping on Firebase's
 * generic hosted page. Normalizes loopback IP `127.0.0.1` -> `localhost` because
 * Firebase's default authorized domains allow `localhost`.
 */
export function buildVerificationActionCodeSettings(): ActionCodeSettings | undefined {
  if (typeof window === "undefined" || !window.location?.origin) return undefined;
  try {
    const url = new URL("/verify-email", window.location.origin);
    if (url.hostname === "127.0.0.1" || url.hostname === "0.0.0.0") {
      url.hostname = "localhost";
    }
    return {
      url: url.toString(),
      handleCodeInApp: false,
    };
  } catch {
    return undefined;
  }
}

/** Register a new account with email & password and trigger email verification. */
export async function registerWithEmail({
  displayName,
  email,
  password,
}: SignUpInput): Promise<{ user: User; verificationSent: boolean; verificationError: string | null }> {
  await ensurePersistence();
  const auth = getFirebaseAuth();
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);

  const trimmedName = displayName.trim();
  if (trimmedName.length > 0) {
    await updateProfile(credential.user, { displayName: trimmedName });
  }

  const targetUser = auth.currentUser ?? credential.user;
  let verificationSent = false;
  let verificationError: string | null = null;
  try {
    await sendEmailVerification(targetUser, buildVerificationActionCodeSettings());
    verificationSent = true;
  } catch (err) {
    // User account is now created; surface the exact Firebase delivery failure honestly
    // on /verify-email instead of pretending an email was sent.
    verificationSent = false;
    verificationError = mapFirebaseAuthError(err).message;
  }

  return { user: targetUser, verificationSent, verificationError };
}

/** Sign in an existing user with email and password. */
export async function loginWithEmail({ email, password }: SignInInput): Promise<User> {
  await ensurePersistence();
  const auth = getFirebaseAuth();
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

/** Sign in or register using a Google account via Firebase popup. */
export async function loginWithGoogle(): Promise<User> {
  await ensurePersistence();
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const credential = await signInWithPopup(auth, provider);
  return credential.user;
}

/** Send a Firebase password reset email. */
export async function sendResetPasswordEmail(email: string): Promise<void> {
  const auth = getFirebaseAuth();
  await sendPasswordResetEmail(auth, email.trim());
}

/** Re-send email verification to the currently signed-in user. */
export async function sendCurrentUserVerificationEmail(): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth.currentUser) {
    throw new Error("No signed-in user available for verification.");
  }
  await sendEmailVerification(auth.currentUser, buildVerificationActionCodeSettings());
}

/** Reload the current Firebase user record and force-refresh the ID token when verified. */
export async function refreshCurrentUser(): Promise<User | null> {
  const auth = getFirebaseAuth();
  if (!auth.currentUser) return null;
  await reload(auth.currentUser);
  if (auth.currentUser.emailVerified) {
    // Force-refresh ID token so backend API calls immediately receive `email_verified: true`.
    await auth.currentUser.getIdToken(true);
  }
  return auth.currentUser;
}

/** Sign out the current Firebase session. */
export async function logoutCurrentUser(): Promise<void> {
  const auth = getFirebaseAuth();
  await signOut(auth);
}

