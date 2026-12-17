import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "firebase/auth";

import { getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase";

import { AuthContext } from "@/authentication/context/auth-context";
import {
  confirmBackendVerificationToken,
  fetchBackendVerificationStatus,
  loginWithEmail,
  loginWithGoogle,
  logoutCurrentUser,
  mapFirebaseAuthError,
  refreshCurrentUser,
  registerWithEmail,
  sendBackendVerificationEmail,
  sendCurrentUserVerificationEmail,
  sendResetPasswordEmail,
  subscribeToAuthState,
  toAuthUser,
} from "@/authentication/services/auth.service";
import { ensureUserProfile, getUserProfile } from "@/authentication/services/profile.service";
import type {
  AuthActionResult,
  AuthContextValue,
  AuthStatus,
  AuthUser,
  SignInInput,
  SignUpInput,
  SignUpResult,
  UserProfile,
  VerificationDeliveryState,
} from "@/authentication/types/auth.types";

const INITIAL_VERIFICATION_DELIVERY: VerificationDeliveryState = {
  sent: false,
  email: null,
  error: null,
  lastSentAtMs: null,
};

export interface AuthProviderProps {
  children: ReactNode;
}

/**
 * Restores and maintains the Firebase Authentication session, MAX-specific
 * server verification state (for both Email/Password and Google Sign-In),
 * and Firestore `users/{uid}` profile across page refreshes.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const configured = isFirebaseConfigured();
  const [status, setStatus] = useState<AuthStatus>(configured ? "loading" : "unauthenticated");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [maxVerificationChecking, setMaxVerificationChecking] = useState(false);
  const [verificationDelivery, setVerificationDelivery] = useState<VerificationDeliveryState>(
    INITIAL_VERIFICATION_DELIVERY,
  );
  const activeUidRef = useRef<string | null>(null);

  const runBusy = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    setPendingCount((count) => count + 1);
    try {
      return await task();
    } finally {
      setPendingCount((count) => Math.max(0, count - 1));
    }
  }, []);

  const resolveMaxVerification = useCallback(async (firebaseUser: User): Promise<boolean> => {
    try {
      const backendStatus = await fetchBackendVerificationStatus();
      if (activeUidRef.current !== firebaseUser.uid) return false;
      const lastSentMs = backendStatus.lastEmailSentAt
        ? Date.parse(backendStatus.lastEmailSentAt)
        : null;
      setVerificationDelivery((prev) => ({
        sent: backendStatus.verified ? false : prev.sent,
        email: firebaseUser.email ?? prev.email,
        error: backendStatus.emailChanged
          ? "Your account email changed. Verify your current email address to continue."
          : prev.error,
        lastSentAtMs:
          typeof lastSentMs === "number" && Number.isFinite(lastSentMs)
            ? lastSentMs
            : prev.lastSentAtMs,
      }));
      return backendStatus.verified;
    } catch (error) {
      // Fail closed: never grant workspace access when verification status cannot be verified.
      if (activeUidRef.current === firebaseUser.uid) {
        const message =
          error instanceof Error ? error.message : "Unable to verify email confirmation status.";
        setVerificationDelivery((prev) => ({
          ...prev,
          email: firebaseUser.email ?? prev.email,
          error: prev.error ?? message,
        }));
      }
      return false;
    }
  }, []);

  const syncUserSession = useCallback(
    async (firebaseUser: User | null) => {
      if (!firebaseUser) {
        activeUidRef.current = null;
        setUser(null);
        setProfile(null);
        setMaxVerificationChecking(false);
        setStatus("unauthenticated");
        return;
      }

      activeUidRef.current = firebaseUser.uid;
      setMaxVerificationChecking(true);
      setUser(toAuthUser(firebaseUser, false));
      setStatus("authenticated");

      try {
        const existing = await getUserProfile(firebaseUser.uid);
        if (activeUidRef.current !== firebaseUser.uid) return;
        if (existing) {
          setProfile(existing);
        } else {
          const created = await ensureUserProfile(firebaseUser);
          if (activeUidRef.current === firebaseUser.uid) {
            setProfile(created);
          }
        }
      } catch {
        // Profile fetch failure is non-blocking for auth state.
      }

      const verified = await resolveMaxVerification(firebaseUser);
      if (activeUidRef.current === firebaseUser.uid) {
        setUser(toAuthUser(firebaseUser, verified));
        setMaxVerificationChecking(false);
      }
    },
    [resolveMaxVerification],
  );

  useEffect(() => {
    if (!configured) {
      setStatus("unauthenticated");
      return;
    }

    let mounted = true;
    const unsubscribe = subscribeToAuthState(
      (firebaseUser) => {
        if (!mounted) return;
        void syncUserSession(firebaseUser);
      },
      () => {
        if (!mounted) return;
        setUser(null);
        setProfile(null);
        setMaxVerificationChecking(false);
        setVerificationDelivery(INITIAL_VERIFICATION_DELIVERY);
        setStatus("unauthenticated");
      },
    );

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [configured, syncUserSession]);

  const signUpWithEmail = useCallback(
    (input: SignUpInput): Promise<SignUpResult> =>
      runBusy(async () => {
        const {
          user: firebaseUser,
          verificationSent,
          verificationError,
        } = await registerWithEmail(input);
        activeUidRef.current = firebaseUser.uid;
        let ensuredProfile: UserProfile | null = null;
        try {
          ensuredProfile = await ensureUserProfile(firebaseUser, {
            displayName: input.displayName,
          });
        } catch {
          ensuredProfile = null;
        }
        const mapped = toAuthUser(firebaseUser, false);
        setVerificationDelivery({
          sent: verificationSent,
          email: mapped.email,
          error: verificationError,
          lastSentAtMs: verificationSent ? Date.now() : null,
        });
        setUser(mapped);
        setProfile(ensuredProfile);
        setMaxVerificationChecking(false);
        setStatus("authenticated");
        return {
          user: mapped,
          profile: ensuredProfile,
          verificationSent,
          verificationError,
        };
      }),
    [runBusy],
  );

  const signInWithEmail = useCallback(
    (input: SignInInput): Promise<AuthActionResult> =>
      runBusy(async () => {
        const firebaseUser = await loginWithEmail(input);
        activeUidRef.current = firebaseUser.uid;
        let ensuredProfile: UserProfile | null = null;
        try {
          ensuredProfile = await ensureUserProfile(firebaseUser);
        } catch {
          ensuredProfile = null;
        }
        const verified = firebaseUser.emailVerified
          ? await resolveMaxVerification(firebaseUser)
          : false;
        const mapped = toAuthUser(firebaseUser, verified);
        setUser(mapped);
        setProfile(ensuredProfile);
        setMaxVerificationChecking(false);
        setStatus("authenticated");
        return { user: mapped, profile: ensuredProfile };
      }),
    [resolveMaxVerification, runBusy],
  );

  const signInWithGoogle = useCallback(
    (): Promise<AuthActionResult | null> =>
      runBusy(async () => {
        const firebaseUser = await loginWithGoogle();
        activeUidRef.current = firebaseUser.uid;
        let ensuredProfile: UserProfile | null = null;
        try {
          ensuredProfile = await ensureUserProfile(firebaseUser);
        } catch {
          ensuredProfile = null;
        }

        let verified = false;
        try {
          const backendStatus = await fetchBackendVerificationStatus();
          verified = backendStatus.verified;
          if (!verified) {
            if (backendStatus.cooldownSecondsRemaining === 0) {
              try {
                const sendRes = await sendBackendVerificationEmail();
                setVerificationDelivery({
                  sent: sendRes.sent,
                  email: sendRes.email ?? firebaseUser.email ?? null,
                  error: null,
                  lastSentAtMs: sendRes.sent ? Date.now() : null,
                });
              } catch (sendErr) {
                const errMsg =
                  sendErr instanceof Error
                    ? sendErr.message
                    : "Unable to send MAX verification email.";
                setVerificationDelivery({
                  sent: false,
                  email: firebaseUser.email ?? null,
                  error: errMsg,
                  lastSentAtMs: null,
                });
              }
            } else {
              const lastSentMs = backendStatus.lastEmailSentAt
                ? Date.parse(backendStatus.lastEmailSentAt)
                : Date.now();
              setVerificationDelivery({
                sent: true,
                email: firebaseUser.email ?? null,
                error: null,
                lastSentAtMs: Number.isFinite(lastSentMs) ? lastSentMs : Date.now(),
              });
            }
          } else {
            setVerificationDelivery(INITIAL_VERIFICATION_DELIVERY);
          }
        } catch (err) {
          verified = false;
          setVerificationDelivery({
            sent: false,
            email: firebaseUser.email ?? null,
            error:
              err instanceof Error
                ? err.message
                : "Unable to verify MAX email confirmation status.",
            lastSentAtMs: null,
          });
        }

        const mapped = toAuthUser(firebaseUser, verified);
        setUser(mapped);
        setProfile(ensuredProfile);
        setMaxVerificationChecking(false);
        setStatus("authenticated");
        return { user: mapped, profile: ensuredProfile };
      }),
    [runBusy],
  );

  const sendPasswordReset = useCallback(
    (email: string): Promise<void> => runBusy(() => sendResetPasswordEmail(email)),
    [runBusy],
  );

  const resendVerificationEmail = useCallback(
    (): Promise<void> =>
      runBusy(async () => {
        const current = getFirebaseAuth().currentUser;
        const isUnverifiedPasswordUser =
          Boolean(user?.providerIds.includes("password")) && !current?.emailVerified;

        try {
          if (isUnverifiedPasswordUser) {
            await sendCurrentUserVerificationEmail();
            setVerificationDelivery((prev) => ({
              sent: true,
              email: user?.email ?? prev.email,
              error: null,
              lastSentAtMs: Date.now(),
            }));
          } else {
            const res = await sendBackendVerificationEmail();
            setVerificationDelivery({
              sent: res.sent,
              email: res.email ?? user?.email ?? null,
              error: null,
              lastSentAtMs: res.sent ? Date.now() : null,
            });
          }
        } catch (error) {
          const msg =
            error instanceof Error && !(error instanceof Error && error.name === "FirebaseError")
              ? error.message
              : mapFirebaseAuthError(error).message;
          setVerificationDelivery((prev) => ({
            sent: false,
            email: user?.email ?? prev.email,
            error: msg,
            lastSentAtMs: prev.lastSentAtMs,
          }));
          throw error;
        }
      }),
    [runBusy, user?.email, user?.providerIds],
  );

  const reloadSession = useCallback(
    (): Promise<AuthUser | null> =>
      runBusy(async () => {
        const reloaded = await refreshCurrentUser();
        if (!reloaded) {
          setUser(null);
          setProfile(null);
          setStatus("unauthenticated");
          return null;
        }
        const verified = await resolveMaxVerification(reloaded);
        const mapped = toAuthUser(reloaded, verified);
        setUser(mapped);
        setStatus("authenticated");
        return mapped;
      }),
    [resolveMaxVerification, runBusy],
  );

  const confirmVerificationToken = useCallback(
    (token: string): Promise<AuthUser | null> =>
      runBusy(async () => {
        await confirmBackendVerificationToken(token);
        const reloaded = await refreshCurrentUser();
        if (!reloaded) return null;
        const mapped = toAuthUser(reloaded, true);
        setVerificationDelivery({
          sent: false,
          email: mapped.email,
          error: null,
          lastSentAtMs: null,
        });
        setUser(mapped);
        setStatus("authenticated");
        return mapped;
      }),
    [runBusy],
  );

  const logout = useCallback(
    (): Promise<void> =>
      runBusy(async () => {
        await logoutCurrentUser();
        activeUidRef.current = null;
        setUser(null);
        setProfile(null);
        setMaxVerificationChecking(false);
        setVerificationDelivery(INITIAL_VERIFICATION_DELIVERY);
        setStatus("unauthenticated");
      }),
    [runBusy],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      profile,
      isBusy: pendingCount > 0,
      maxVerificationChecking,
      verificationDelivery,
      signUpWithEmail,
      signInWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      resendVerificationEmail,
      reloadSession,
      confirmVerificationToken,
      logout,
    }),
    [
      status,
      user,
      profile,
      pendingCount,
      maxVerificationChecking,
      verificationDelivery,
      signUpWithEmail,
      signInWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      resendVerificationEmail,
      reloadSession,
      confirmVerificationToken,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
