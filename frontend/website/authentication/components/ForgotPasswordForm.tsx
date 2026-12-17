import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, Label } from "@max/ui";

import { mapFirebaseAuthError } from "@/authentication/services/auth.service";
import { SpeederLoader } from "@/components/ui/SpeederLoader";

export interface ForgotPasswordFormProps {
  isBusy: boolean;
  onResetPassword: (email: string) => Promise<void>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordForm({ isBusy, onResetPassword }: ForgotPasswordFormProps) {
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const disabled = isBusy || submitting;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setSentTo(null);

    const trimmed = email.trim();
    if (!trimmed) {
      setFieldError("Email address is required.");
      return;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setFieldError("Enter a valid email address.");
      return;
    }
    setFieldError(null);

    setSubmitting(true);
    try {
      await onResetPassword(trimmed);
      setSentTo(trimmed);
    } catch (error) {
      const mapped = mapFirebaseAuthError(error);
      setFormError(mapped.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {formError && (
        <div
          role="alert"
          className="rounded-lg border border-[#A31C1B]/55 bg-[#A31C1B]/15 px-3.5 py-2.5 text-sm text-[#f7b5b3]"
        >
          {formError}
        </div>
      )}

      {sentTo && (
        <div
          role="status"
          className="rounded-lg border border-[#2A8A5C]/45 bg-[#0f2e1f]/70 px-3.5 py-3 text-sm text-[#d1fae5]"
        >
          Password reset instructions have been sent to{" "}
          <span className="font-medium text-[#F5F3EF]">{sentTo}</span>. Check your inbox and spam
          folder.
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="reset-email" className="text-[#F5F3EF]">
            Email
          </Label>
          <Input
            id="reset-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={disabled}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? "reset-email-error" : undefined}
            className="border-white/15 bg-[#101613]/85 text-[#F5F3EF] placeholder:text-[#D0D0D0]/50 focus-visible:ring-[#A31C1B]"
          />
          {fieldError && (
            <p id="reset-email-error" role="alert" className="text-xs text-[#f28b88]">
              {fieldError}
            </p>
          )}
        </div>

        <Button
          type="submit"
          disabled={disabled}
          className="h-10 w-full rounded-full bg-[#A31C1B] text-[#F5F3EF] shadow-[0_10px_28px_-10px_rgba(163,28,27,0.8)] hover:bg-[#b82221]"
        >
          {submitting ? (
            <SpeederLoader
              variant="inline"
              showLabel
              label="Sending reset link…"
              className="text-[#F5F3EF]"
            />
          ) : (
            "Send reset link"
          )}
        </Button>
      </form>
    </div>
  );
}

