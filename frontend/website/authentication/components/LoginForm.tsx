import { useState } from "react";
import type { FormEvent } from "react";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

import { RouteLink } from "@/app/router";
import { GoogleSignInButton } from "@/authentication/components/GoogleSignInButton";
import { PasswordField } from "@/authentication/components/PasswordField";
import { UnderlineInput } from "@/authentication/components/UnderlineInput";
import { animStyle } from "@/authentication/styles/anim-style";
import { mapFirebaseAuthError } from "@/authentication/services/auth.service";

export interface LoginFormProps {
  isBusy: boolean;
  onEmailLogin: (email: string, password: string) => Promise<void>;
  onGoogleLogin: () => Promise<void>;
  onSwitchToSignup: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginForm({
  isBusy,
  onEmailLogin,
  onGoogleLogin,
  onSwitchToSignup,
}: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<"email" | "google" | null>(null);

  const disabled = isBusy || pendingAction !== null;

  const validate = (): boolean => {
    const errors: { email?: string; password?: string } = {};
    if (!email.trim()) {
      errors.email = "Email address is required.";
    } else if (!EMAIL_PATTERN.test(email.trim())) {
      errors.email = "Enter a valid email address.";
    }
    if (!password) {
      errors.password = "Password is required.";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!validate()) return;

    setPendingAction("email");
    try {
      await onEmailLogin(email.trim(), password);
    } catch (error) {
      const mapped = mapFirebaseAuthError(error);
      setFormError(mapped.message);
    } finally {
      setPendingAction(null);
    }
  };

  const handleGoogle = async () => {
    setFormError(null);
    setPendingAction("google");
    try {
      await onGoogleLogin();
    } catch (error) {
      const mapped = mapFirebaseAuthError(error);
      if (!mapped.cancelled) {
        setFormError(mapped.message);
      }
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <span
        className="max-anim mb-1.5 block text-[11px] font-bold uppercase tracking-[0.2em] text-[#C93332]"
        style={animStyle(0, 17)}
      >
        Member Access
      </span>
      <h1
        className="max-anim mb-3 text-[30px] font-bold leading-[1.15] tracking-tight text-[#F5F3EF]"
        style={animStyle(1, 18)}
      >
        Sign In
      </h1>

      {formError && (
        <div
          role="alert"
          className="max-anim mb-2 rounded-lg border border-[#A31C1B]/60 bg-[#A31C1B]/15 px-3 py-2 text-xs text-[#f7b5b3]"
          style={animStyle(1, 18)}
        >
          {formError}
        </div>
      )}

      <UnderlineInput
        id="login-email"
        type="email"
        label="Email"
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        disabled={disabled}
        error={fieldErrors.email}
        wrapperClassName="max-anim"
        wrapperStyle={animStyle(2, 19)}
        icon={
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-[17px] w-[17px]"
          >
            <rect x="2" y="4" width="20" height="16" rx="2" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
          </svg>
        }
      />

      <PasswordField
        id="login-password"
        label="Password"
        variant="underline"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        disabled={disabled}
        error={fieldErrors.password}
        wrapperClassName="max-anim"
        wrapperStyle={animStyle(3, 20)}
      />

      <div className="max-anim mt-2.5 flex justify-end" style={animStyle(3, 20)}>
        <RouteLink
          to="/forgot-password"
          className="text-xs font-medium text-[#B8B8B8] transition-colors hover:text-[#F5F3EF]"
        >
          Forgot password?
        </RouteLink>
      </div>

      <button
        type="submit"
        disabled={disabled}
        className="max-anim max-btn-submit mt-5"
        style={animStyle(4, 21)}
      >
        {pendingAction === "email" ? (
          <SpeederLoader
            variant="inline"
            showLabel
            label="Signing in…"
            className="text-[#F5F3EF]"
          />
        ) : (
          "Sign In"
        )}
      </button>

      <div
        className="max-anim my-4 flex items-center gap-3 text-[11px] uppercase tracking-[0.16em] text-[#B8B8B8]/70"
        style={animStyle(5, 22)}
      >
        <span className="h-px flex-1 bg-white/10" />
        or
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <div className="max-anim" style={animStyle(5, 22)}>
        <GoogleSignInButton
          onClick={handleGoogle}
          disabled={disabled}
          loading={pendingAction === "google"}
        />
      </div>

      <p
        className="max-anim mt-4 text-center text-[13px] text-[#B8B8B8]"
        style={animStyle(6, 23)}
      >
        Don&apos;t have an account?
        <button
          type="button"
          onClick={onSwitchToSignup}
          disabled={disabled}
          className="max-switch-btn"
        >
          Sign Up
        </button>
      </p>
    </form>
  );
}
