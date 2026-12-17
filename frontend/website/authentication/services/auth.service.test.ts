import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FirebaseError } from "firebase/app";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  createUserMock,
  updateProfileMock,
  sendEmailVerificationMock,
  reloadMock,
  setPersistenceMock,
  authInstance,
} = vi.hoisted(() => {
  const createUserMock = vi.fn();
  const updateProfileMock = vi.fn();
  const sendEmailVerificationMock = vi.fn();
  const reloadMock = vi.fn();
  const setPersistenceMock = vi.fn().mockResolvedValue(undefined);
  const authInstance: { currentUser: Record<string, unknown> | null } = {
    currentUser: null,
  };
  return {
    createUserMock,
    updateProfileMock,
    sendEmailVerificationMock,
    reloadMock,
    setPersistenceMock,
    authInstance,
  };
});

vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class {
    setCustomParameters = vi.fn();
  },
  browserLocalPersistence: {},
  createUserWithEmailAndPassword: createUserMock,
  onAuthStateChanged: vi.fn(),
  reload: reloadMock,
  sendEmailVerification: sendEmailVerificationMock,
  sendPasswordResetEmail: vi.fn(),
  setPersistence: setPersistenceMock,
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  updateProfile: updateProfileMock,
}));

vi.mock("@/lib/firebase", () => ({
  FirebaseConfigError: class extends Error {},
  getFirebaseAuth: () => authInstance,
}));

const authHookState: {
  status: "loading" | "authenticated" | "unauthenticated";
  user: {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL: string | null;
    emailVerified: boolean;
    maxEmailVerified?: boolean;
    providerIds: string[];
  } | null;
  verificationDelivery: {
    sent: boolean;
    email: string | null;
    error: string | null;
    lastSentAtMs: number | null;
  };
  resendVerificationEmail: () => Promise<void>;
  reloadSession: () => Promise<unknown>;
  logout: () => Promise<void>;
} = {
  status: "authenticated",
  user: null,
  verificationDelivery: {
    sent: false,
    email: null,
    error: null,
    lastSentAtMs: null,
  },
  resendVerificationEmail: vi.fn(),
  reloadSession: vi.fn().mockResolvedValue(null),
  logout: vi.fn(),
};

vi.mock("@/authentication/hooks/useAuth", () => ({
  useAuth: () => authHookState,
}));

vi.mock("@/app/use-router", () => ({
  useRouter: () => ({ pathname: "/app", navigate: vi.fn() }),
}));

import { ProtectedRoute } from "@/authentication/components/ProtectedRoute";
import { VerifyEmailPage } from "@/authentication/pages/VerifyEmailPage";
import {
  buildVerificationActionCodeSettings,
  refreshCurrentUser,
  registerWithEmail,
  sendCurrentUserVerificationEmail,
} from "@/authentication/services/auth.service";

describe("Firebase email verification service", () => {
  beforeEach(() => {
    createUserMock.mockReset();
    updateProfileMock.mockReset();
    sendEmailVerificationMock.mockReset();
    reloadMock.mockReset();
    authInstance.currentUser = null;
    vi.stubGlobal("window", { location: { origin: "http://localhost:5173" } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("normalizes 127.0.0.1 loopback to authorized localhost continue URL", () => {
    vi.stubGlobal("window", { location: { origin: "http://127.0.0.1:5173" } });
    expect(buildVerificationActionCodeSettings()).toEqual({
      url: "http://localhost:5173/verify-email",
      handleCodeInApp: false,
    });
  });

  it("executes sendEmailVerification immediately after signup with ActionCodeSettings", async () => {
    const mockUser = {
      uid: "u-new-1",
      email: "newuser@example.com",
      emailVerified: false,
    };
    authInstance.currentUser = mockUser;
    createUserMock.mockResolvedValueOnce({ user: mockUser });
    updateProfileMock.mockResolvedValueOnce(undefined);
    sendEmailVerificationMock.mockResolvedValueOnce(undefined);

    const res = await registerWithEmail({
      displayName: "New Member",
      email: "newuser@example.com",
      password: "Password!123",
    });

    expect(createUserMock).toHaveBeenCalledWith(authInstance, "newuser@example.com", "Password!123");
    expect(updateProfileMock).toHaveBeenCalledWith(mockUser, { displayName: "New Member" });
    expect(sendEmailVerificationMock).toHaveBeenCalledWith(mockUser, {
      url: "http://localhost:5173/verify-email",
      handleCodeInApp: false,
    });
    expect(res.verificationSent).toBe(true);
    expect(res.verificationError).toBeNull();
  });

  it("surfaces Firebase email delivery errors explicitly instead of hiding failures", async () => {
    const mockUser = { uid: "u-new-2", email: "newuser2@example.com", emailVerified: false };
    authInstance.currentUser = mockUser;
    createUserMock.mockResolvedValueOnce({ user: mockUser });
    updateProfileMock.mockResolvedValueOnce(undefined);
    sendEmailVerificationMock.mockRejectedValueOnce(
      new FirebaseError("auth/too-many-requests", "Too many requests"),
    );

    const res = await registerWithEmail({
      displayName: "Rate Limited User",
      email: "newuser2@example.com",
      password: "Password!123",
    });

    expect(res.verificationSent).toBe(false);
    expect(res.verificationError).toContain("Too many attempts");
  });

  it("resends verification email with continueUrl and force-refreshes token when verified", async () => {
    const getIdTokenMock = vi.fn().mockResolvedValue("fresh-verified-token");
    const mockUser = {
      uid: "u-1",
      email: "u1@example.com",
      emailVerified: false,
      getIdToken: getIdTokenMock,
    };
    authInstance.currentUser = mockUser;
    sendEmailVerificationMock.mockResolvedValueOnce(undefined);

    await sendCurrentUserVerificationEmail();
    expect(sendEmailVerificationMock).toHaveBeenCalledWith(mockUser, {
      url: "http://localhost:5173/verify-email",
      handleCodeInApp: false,
    });

    reloadMock.mockImplementationOnce(async () => {
      mockUser.emailVerified = false;
    });
    await refreshCurrentUser();
    expect(getIdTokenMock).not.toHaveBeenCalled();

    reloadMock.mockImplementationOnce(async () => {
      mockUser.emailVerified = true;
    });
    const refreshed = await refreshCurrentUser();
    expect(refreshed?.emailVerified).toBe(true);
    expect(getIdTokenMock).toHaveBeenCalledWith(true);
  });

  it("blocks unverified password users in ProtectedRoute while allowing verified & Google users", () => {
    authHookState.status = "authenticated";
    authHookState.user = {
      uid: "pw-unverified",
      email: "unverified@example.com",
      displayName: "Unverified",
      photoURL: null,
      emailVerified: false,
      providerIds: ["password"],
    };
    const blockedHtml = renderToStaticMarkup(
      createElement(ProtectedRoute, {
        requireVerifiedEmail: true,
        children: createElement("div", null, "WORKSPACE_SECRET"),
      }),
    );
    expect(blockedHtml).not.toContain("WORKSPACE_SECRET");
    expect(blockedHtml).toContain("Redirecting…");

    // Google account whose Google email_verified=true, but MAX verification is false -> blocked
    authHookState.user = {
      uid: "google-unverified-max",
      email: "google@example.com",
      displayName: "Google User",
      photoURL: null,
      emailVerified: true,
      maxEmailVerified: false,
      providerIds: ["google.com"],
    };
    const googleBlockedHtml = renderToStaticMarkup(
      createElement(ProtectedRoute, {
        requireVerifiedEmail: true,
        children: createElement("div", null, "WORKSPACE_SECRET"),
      }),
    );
    expect(googleBlockedHtml).not.toContain("WORKSPACE_SECRET");
    expect(googleBlockedHtml).toContain("Redirecting…");

    // Google account after server-side MAX verification -> allowed
    authHookState.user = {
      uid: "google-verified-max",
      email: "google@example.com",
      displayName: "Google User",
      photoURL: null,
      emailVerified: true,
      maxEmailVerified: true,
      providerIds: ["google.com"],
    };
    const googleAllowedHtml = renderToStaticMarkup(
      createElement(ProtectedRoute, {
        requireVerifiedEmail: true,
        children: createElement("div", null, "WORKSPACE_SECRET"),
      }),
    );
    expect(googleAllowedHtml).toContain("WORKSPACE_SECRET");
  });

  it("renders VerifyEmailPage with honest delivery/error banners, spam guidance, and cooldown", () => {
    authHookState.status = "authenticated";
    authHookState.user = {
      uid: "pw-unverified",
      email: "member@example.com",
      displayName: "Member",
      photoURL: null,
      emailVerified: false,
      providerIds: ["password"],
    };
    authHookState.verificationDelivery = {
      sent: true,
      email: "member@example.com",
      error: null,
      lastSentAtMs: Date.now(),
    };

    const sentHtml = renderToStaticMarkup(createElement(VerifyEmailPage));
    expect(sentHtml).toContain("member@example.com");
    expect(sentHtml).toContain("Spam or Junk folder");
    expect(sentHtml).toContain("Verification email sent to");
    expect(sentHtml).toContain("Refresh verification status");
    expect(sentHtml).toContain("Resend available in");
    expect(sentHtml).toContain("Sign out and use a different account");

    authHookState.verificationDelivery = {
      sent: false,
      email: "member@example.com",
      error: "Too many attempts. Please wait a few minutes before trying again.",
      lastSentAtMs: null,
    };
    const failedHtml = renderToStaticMarkup(createElement(VerifyEmailPage));
    expect(failedHtml).not.toContain("Verification email sent to");
    expect(failedHtml).toContain("Too many attempts");
    expect(failedHtml).toContain("Resend verification email");
  });
});
