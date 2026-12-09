import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, Label, Spinner } from "@max/ui";

import { GoogleSignInButton } from "@/authentication/components/GoogleSignInButton";
import { PasswordField } from "@/authentication/components/PasswordField";
import { mapFirebaseAuthError } from "@/authentication/services/auth.service";
import type { SignUpInput } from "@/authentication/types/auth.types";

export interface SignupFormProps {
  isBusy: boolean;
  onEmailSignup: (input: SignUpInput) => Promise<void>;
  onGoogleSignup: () => Promise<void>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export function SignupForm({ isBusy, onEmailSignup, onGoogleSignup }: SignupFormProps) {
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
      errors.displayName = "Please enter your name.";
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
    <div className="space-y-5">
      {formError && (
        <div
          role="alert"
          className="rounded-lg border border-[#A31C1B]/55 bg-[#A31C1B]/15 px-3.5 py-2.5 text-sm text-[#f7b5b3]"
        >
          {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="signup-name" className="text-[#F5F3EF]">
            Full name
          </Label>
          <Input
            id="signup-name"
            type="text"
            autoComplete="name"
            placeholder="Alex Morgan"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            disabled={disabled}
            aria-invalid={Boolean(fieldErrors.displayName)}
            aria-describedby={fieldErrors.displayName ? "signup-name-error" : undefined}
            className="border-white/15 bg-[#101613]/85 text-[#F5F3EF] placeholder:text-[#D0D0D0]/50 focus-visible:ring-[#A31C1B]"
          />
          {fieldErrors.displayName && (
            <p id="signup-name-error" role="alert" className="text-xs text-[#f28b88]">
              {fieldErrors.displayName}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="signup-email" className="text-[#F5F3EF]">
            Email
          </Label>
          <Input
            id="signup-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={disabled}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "signup-email-error" : undefined}
            className="border-white/15 bg-[#101613]/85 text-[#F5F3EF] placeholder:text-[#D0D0D0]/50 focus-visible:ring-[#A31C1B]"
          />
          {fieldErrors.email && (
            <p id="signup-email-error" role="alert" className="text-xs text-[#f28b88]">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <PasswordField
          id="signup-password"
          label="Password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={disabled}
          error={fieldErrors.password}
        />

        <PasswordField
          id="signup-confirm-password"
          label="Confirm password"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          disabled={disabled}
          error={fieldErrors.confirmPassword}
        />

        <Button
          type="submit"
          disabled={disabled}
          className="h-10 w-full rounded-full bg-[#A31C1B] text-[#F5F3EF] shadow-[0_10px_28px_-10px_rgba(163,28,27,0.8)] hover:bg-[#b82221]"
        >
          {pendingAction === "email" ? (
            <>
              <Spinner size="sm" className="text-[#F5F3EF]" />
              Creating account…
            </>
          ) : (
            "Create account"
          )}
        </Button>
      </form>

      <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-[#D0D0D0]/60">
        <span className="h-px flex-1 bg-white/10" />
        or
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <GoogleSignInButton
        onClick={handleGoogle}
        disabled={disabled}
        loading={pendingAction === "google"}
        label="Sign up with Google"
      />
    </div>
  );
}

