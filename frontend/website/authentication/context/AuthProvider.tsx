import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "firebase/auth";

import { isFirebaseConfigured } from "@/lib/firebase";

import { AuthContext } from "@/authentication/context/auth-context";
import {
  loginWithEmail,
  loginWithGoogle,
  logoutCurrentUser,
  mapFirebaseAuthError,
  refreshCurrentUser,
  registerWithEmail,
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
 * Restores and maintains the Firebase Authentication session and corresponding
 * Firestore `users/{uid}` profile across page refreshes.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const configured = isFirebaseConfigured();
  const [status, setStatus] = useState<AuthStatus>(configured ? "loading" : "unauthenticated");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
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

  const syncUserSession = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      activeUidRef.current = null;
      setUser(null);
      setProfile(null);
      setStatus("unauthenticated");
      return;
    }

    activeUidRef.current = firebaseUser.uid;
    const mapped = toAuthUser(firebaseUser);
    setUser(mapped);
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
      // Do not break auth state if Firestore is temporarily unreachable; profile can retry later.
    }
  }, []);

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
        let ensuredProfile: UserProfile | null = null;
        try {
          ensuredProfile = await ensureUserProfile(firebaseUser, {
            displayName: input.displayName,
          });
        } catch {
          ensuredProfile = null;
        }
        const mapped = toAuthUser(firebaseUser);
        setVerificationDelivery({
          sent: verificationSent,
          email: mapped.email,
          error: verificationError,
          lastSentAtMs: verificationSent ? Date.now() : null,
        });
        setUser(mapped);
        setProfile(ensuredProfile);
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
        let ensuredProfile: UserProfile | null = null;
        try {
          ensuredProfile = await ensureUserProfile(firebaseUser);
        } catch {
          ensuredProfile = null;
        }
        const mapped = toAuthUser(firebaseUser);
        setUser(mapped);
        setProfile(ensuredProfile);
        setStatus("authenticated");
        return { user: mapped, profile: ensuredProfile };
      }),
    [runBusy],
  );

  const signInWithGoogle = useCallback(
    (): Promise<AuthActionResult | null> =>
      runBusy(async () => {
        const firebaseUser = await loginWithGoogle();
        let ensuredProfile: UserProfile | null = null;
        try {
          ensuredProfile = await ensureUserProfile(firebaseUser);
        } catch {
          ensuredProfile = null;
        }
        const mapped = toAuthUser(firebaseUser);
        setUser(mapped);
        setProfile(ensuredProfile);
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
        try {
          await sendCurrentUserVerificationEmail();
          setVerificationDelivery((prev) => ({
            sent: true,
            email: user?.email ?? prev.email,
            error: null,
            lastSentAtMs: Date.now(),
          }));
        } catch (error) {
          const msg = mapFirebaseAuthError(error).message;
          setVerificationDelivery((prev) => ({
            sent: false,
            email: user?.email ?? prev.email,
            error: msg,
            lastSentAtMs: prev.lastSentAtMs,
          }));
          throw error;
        }
      }),
    [runBusy, user?.email],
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
        const mapped = toAuthUser(reloaded);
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
      verificationDelivery,
      signUpWithEmail,
      signInWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      resendVerificationEmail,
      reloadSession,
      logout,
    }),
    [
      status,
      user,
      profile,
      pendingCount,
      verificationDelivery,
      signUpWithEmail,
      signInWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      resendVerificationEmail,
      reloadSession,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

