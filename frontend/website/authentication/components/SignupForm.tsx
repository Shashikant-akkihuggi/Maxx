import { useState } from "react";
import type { FormEvent } from "react";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

import { GoogleSignInButton } from "@/authentication/components/GoogleSignInButton";
import { PasswordField } from "@/authentication/components/PasswordField";
import { UnderlineInput } from "@/authentication/components/UnderlineInput";
import { animStyle } from "@/authentication/styles/anim-style";
import { mapFirebaseAuthError } from "@/authentication/services/auth.service";
import type { SignUpInput } from "@/authentication/types/auth.types";

export interface SignupFormProps {
  isBusy: boolean;
  onEmailSignup: (input: SignUpInput) => Promise<void>;
  onGoogleSignup: () => Promise<void>;
  onSwitchToLogin: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export function SignupForm({
  isBusy,
  onEmailSignup,
  onGoogleSignup,
  onSwitchToLogin,
}: SignupFormProps) {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    displayName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<"email" | "google" | null>(null);

  const disabled = isBusy || pendingAction !== null;

  const validate = (): boolean => {
    const errors: typeof fieldErrors = {};
    if (!displayName.trim()) {
      errors.displayName = "Please enter your full name.";
    }
    if (!email.trim()) {
      errors.email = "Email address is required.";
    } else if (!EMAIL_PATTERN.test(email.trim())) {
      errors.email = "Enter a valid email address.";
    }
    if (!password) {
      errors.password = "Password is required.";
    } else if (password.length < MIN_PASSWORD_LENGTH) {
      errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    }
    if (!confirmPassword) {
      errors.confirmPassword = "Please confirm your password.";
    } else if (confirmPassword !== password) {
      errors.confirmPassword = "Passwords do not match.";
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
      await onEmailSignup({
        displayName: displayName.trim(),
        email: email.trim(),
        password,
      });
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
      await onGoogleSignup();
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
        className="max-anim mb-1 block text-[11px] font-bold uppercase tracking-[0.2em] text-[#C93332]"
        style={animStyle(17, 0)}
      >
        New Workspace Member
      </span>
      <h1
        className="max-anim mb-2 text-[28px] font-bold leading-[1.15] tracking-tight text-[#F5F3EF]"
        style={animStyle(18, 1)}
      >
        Create Account
      </h1>

      {formError && (
        <div
          role="alert"
          className="max-anim mb-1 rounded-lg border border-[#A31C1B]/60 bg-[#A31C1B]/15 px-3 py-2 text-xs text-[#f7b5b3]"
          style={animStyle(18, 1)}
        >
          {formError}
        </div>
      )}

      <UnderlineInput
        id="signup-name"
        type="text"
        label="Full name"
        autoComplete="name"
        value={displayName}
        onChange={(event) => setDisplayName(event.target.value)}
        disabled={disabled}
        error={fieldErrors.displayName}
        wrapperClassName="max-anim"
        wrapperStyle={animStyle(19, 2)}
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
            <path d="M20 21a8 8 0 0 0-16 0" />
            <circle cx="12" cy="7" r="4" />
          </svg>
        }
      />

      <UnderlineInput
        id="signup-email"
        type="email"
        label="Email"
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        disabled={disabled}
        error={fieldErrors.email}
        wrapperClassName="max-anim"
        wrapperStyle={animStyle(20, 3)}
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
        id="signup-password"
        label="Password"
        variant="underline"
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        disabled={disabled}
        error={fieldErrors.password}
        wrapperClassName="max-anim"
        wrapperStyle={animStyle(21, 4)}
      />

      <PasswordField
        id="signup-confirm-password"
        label="Confirm password"
        variant="underline"
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
        disabled={disabled}
        error={fieldErrors.confirmPassword}
        wrapperClassName="max-anim"
        wrapperStyle={animStyle(22, 5)}
      />

      <button
        type="submit"
        disabled={disabled}
        className="max-anim max-btn-submit mt-4"
        style={animStyle(23, 6)}
      >
        {pendingAction === "email" ? (
          <SpeederLoader
            variant="inline"
            showLabel
            label="Creating account…"
            className="text-[#F5F3EF]"
          />
        ) : (
          "Create Account"
        )}
      </button>

      <div
        className="max-anim my-3.5 flex items-center gap-3 text-[11px] uppercase tracking-[0.16em] text-[#B8B8B8]/70"
        style={animStyle(24, 6)}
      >
        <span className="h-px flex-1 bg-white/10" />
        or
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <div className="max-anim" style={animStyle(24, 6)}>
        <GoogleSignInButton
          onClick={handleGoogle}
          disabled={disabled}
          loading={pendingAction === "google"}
          label="Continue with Google"
        />
      </div>

      <p
        className="max-anim mt-3.5 text-center text-[13px] text-[#B8B8B8]"
        style={animStyle(25, 7)}
      >
        Already have an account?
        <button
          type="button"
          onClick={onSwitchToLogin}
          disabled={disabled}
          className="max-switch-btn"
        >
          Sign In
        </button>
      </p>
    </form>
  );
}
