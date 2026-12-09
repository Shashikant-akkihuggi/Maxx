import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, Label, Spinner } from "@max/ui";

import { RouteLink } from "@/app/router";
import { PasswordField } from "@/authentication/components/PasswordField";
import { GoogleSignInButton } from "@/authentication/components/GoogleSignInButton";
import { mapFirebaseAuthError } from "@/authentication/services/auth.service";

export interface LoginFormProps {
  isBusy: boolean;
  onEmailLogin: (email: string, password: string) => Promise<void>;
  onGoogleLogin: () => Promise<void>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginForm({ isBusy, onEmailLogin, onGoogleLogin }: LoginFormProps) {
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
          <Label htmlFor="login-email" className="text-[#F5F3EF]">
            Email
          </Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={disabled}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
            className="border-white/15 bg-[#101613]/85 text-[#F5F3EF] placeholder:text-[#D0D0D0]/50 focus-visible:ring-[#A31C1B]"
          />
          {fieldErrors.email && (
            <p id="login-email-error" role="alert" className="text-xs text-[#f28b88]">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <PasswordField
            id="login-password"
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={disabled}
            error={fieldErrors.password}
          />
          <div className="flex justify-end">
            <RouteLink
              to="/forgot-password"
              className="text-xs font-medium text-[#D0D0D0] transition-colors hover:text-[#F5F3EF]"
            >
              Forgot password?
            </RouteLink>
          </div>
        </div>

        <Button
          type="submit"
          disabled={disabled}
          className="h-10 w-full rounded-full bg-[#A31C1B] text-[#F5F3EF] shadow-[0_10px_28px_-10px_rgba(163,28,27,0.8)] hover:bg-[#b82221]"
        >
          {pendingAction === "email" ? (
            <>
              <Spinner size="sm" className="text-[#F5F3EF]" />
              Signing in…
            </>
          ) : (
            "Sign in"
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
      />
    </div>
  );
}

