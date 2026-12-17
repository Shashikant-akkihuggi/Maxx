import { useEffect, useRef } from "react";

import { cn } from "@max/ui";

import { useRouter } from "@/app/use-router";
import { AuthTopBar } from "@/authentication/components/AuthLayout";
import { LoginForm } from "@/authentication/components/LoginForm";
import { SignupForm } from "@/authentication/components/SignupForm";
import { isAccountFullyVerified } from "@/authentication/services/auth.service";
import { animStyle } from "@/authentication/styles/anim-style";
import { useAuth } from "@/authentication/hooks/useAuth";
import { SpeederLoader } from "@/components/ui/SpeederLoader";
import "@/authentication/styles/auth-curtain.css";

export type AuthSplitMode = "login" | "signup";

export interface AuthSplitPageProps {
  mode: AuthSplitMode;
}

/**
 * Unified split-screen authentication card with animated diagonal forest-green
 * curtain transitions between /login and /signup while preserving URL history.
 */
export function AuthSplitPage({ mode }: AuthSplitPageProps) {
  const {
    status,
    user,
    isBusy,
    maxVerificationChecking,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
  } = useAuth();
  const { navigate } = useRouter();

  const loginSectionRef = useRef<HTMLElement>(null);
  const signupSectionRef = useRef<HTMLElement>(null);
  const isSignup = mode === "signup";

  // Keep off-screen panels inert so keyboard Tab and screen readers skip them.
  useEffect(() => {
    if (status === "loading" || status === "authenticated") return;
    if (loginSectionRef.current) {
      loginSectionRef.current.inert = isSignup;
    }
    if (signupSectionRef.current) {
      signupSectionRef.current.inert = !isSignup;
    }
  }, [isSignup, status]);

  const navigateFromAuth = (target: "/verify-email" | "/app") => {
    if (
      typeof window !== "undefined" &&
      (window.location.pathname === "/login" || window.location.pathname === "/signup")
    ) {
      navigate(target, { replace: true });
    }
  };

  useEffect(() => {
    // Wait until active signUpWithEmail / signInWithEmail / Google verification check completes
    // before navigating so verification email dispatch & errors stay visible and race-free.
    if (isBusy || maxVerificationChecking || status !== "authenticated" || !user) return;
    if (!isAccountFullyVerified(user)) {
      navigate("/verify-email", { replace: true });
    } else {
      navigate("/app", { replace: true });
    }
  }, [isBusy, maxVerificationChecking, status, user, navigate]);

  if (status === "loading" || (!isBusy && !maxVerificationChecking && status === "authenticated")) {
    return (
      <div className="min-h-screen bg-[#171717] text-[#F5F3EF]">
        <SpeederLoader
          variant="fullpage"
          className="text-[#F5F3EF]"
          label="Restoring your MAX session…"
        />
      </div>
    );
  }

  return (
    <div className="max-auth-shell relative flex min-h-screen flex-col overflow-x-hidden bg-[#171717] text-[#F5F3EF]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_18%_20%,rgba(163,28,27,0.12),transparent_48%),radial-gradient(circle_at_82%_80%,rgba(16,66,43,0.22),transparent_52%)]"
      />

      <AuthTopBar />

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className="max-border-shell">
          <div className={cn("max-auth-card", isSignup && "active")}>
            <div className="max-curved-shape" aria-hidden="true" />
            <div className="max-curved-shape2" aria-hidden="true" />

            {/* Login form (left panel) */}
            <section
              ref={loginSectionRef}
              className="max-form-box login"
              aria-label="Sign in"
              aria-hidden={isSignup}
            >
              <LoginForm
                isBusy={isBusy}
                onSwitchToSignup={() => navigate("/signup")}
                onEmailLogin={async (email, password) => {
                  const result = await signInWithEmail({ email, password });
                  if (!isAccountFullyVerified(result.user)) {
                    navigateFromAuth("/verify-email");
                  } else {
                    navigateFromAuth("/app");
                  }
                }}
                onGoogleLogin={async () => {
                  const result = await signInWithGoogle();
                  if (result) {
                    navigateFromAuth(isAccountFullyVerified(result.user) ? "/app" : "/verify-email");
                  }
                }}
              />
            </section>

            {/* Login welcome panel (right diagonal forest-green curtain) */}
            <aside className="max-info-content login" aria-hidden={isSignup}>
              <span
                className="max-anim mb-3.5 inline-block rounded-full border border-[#A31C1B]/55 bg-[#A31C1B]/18 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#F5F3EF]"
                style={animStyle(0, 17)}
              >
                MAX Workspace
              </span>
              <h2 className="max-silver-heading max-anim" style={animStyle(1, 18)}>
                Welcome
                <br />
                Back.
              </h2>
              <p
                className="max-anim max-w-[225px] text-[13.5px] leading-[1.65] text-[#B8B8B8]"
                style={animStyle(2, 19)}
              >
                Your tasks, goals, habits and focus sessions stay right where you left them.
              </p>
            </aside>

            {/* Signup form (right panel) */}
            <section
              ref={signupSectionRef}
              className="max-form-box register"
              aria-label="Create account"
              aria-hidden={!isSignup}
            >
              <SignupForm
                isBusy={isBusy}
                onSwitchToLogin={() => navigate("/login")}
                onEmailSignup={async (input) => {
                  const res = await signUpWithEmail(input);
                  if (!isAccountFullyVerified(res.user)) {
                    navigate("/verify-email", { replace: true });
                  } else {
                    navigate("/app", { replace: true });
                  }
                }}
                onGoogleSignup={async () => {
                  const result = await signInWithGoogle();
                  if (result) {
                    navigateFromAuth(isAccountFullyVerified(result.user) ? "/app" : "/verify-email");
                  }
                }}
              />
            </section>

            {/* Signup welcome panel (left diagonal forest-green curtain) */}
            <aside className="max-info-content register" aria-hidden={!isSignup}>
              <span
                className="max-anim mb-3.5 inline-block rounded-full border border-[#A31C1B]/55 bg-[#A31C1B]/18 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#F5F3EF]"
                style={animStyle(17, 0)}
              >
                MAX Workspace
              </span>
              <h2 className="max-silver-heading max-anim" style={animStyle(18, 1)}>
                Welcome
                <br />
                to MAX.
              </h2>
              <p
                className="max-anim max-w-[225px] text-[13.5px] leading-[1.65] text-[#B8B8B8]"
                style={animStyle(19, 2)}
              >
                Create your account to unify planning, execution and calm, local-first focus.
              </p>
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}
