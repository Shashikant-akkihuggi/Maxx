import { useState } from "react";
import type { CSSProperties, InputHTMLAttributes } from "react";

import { Input, Label, cn } from "@max/ui";

export interface PasswordFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "id"> {
  id: string;
  label: string;
  error?: string;
  /** "underline" uses the split-card floating-label input style; "default" uses boxed input. */
  variant?: "default" | "underline";
  wrapperClassName?: string;
  wrapperStyle?: CSSProperties;
}

/** Accessible password input with an inline show/hide visibility toggle. */
export function PasswordField({
  id,
  label,
  error,
  variant = "default",
  className,
  wrapperClassName,
  wrapperStyle,
  disabled,
  placeholder,
  ...props
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  const eyeIcon = visible ? (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-[17px] w-[17px]"
      aria-hidden="true"
    >
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <path d="M1 1l22 22" />
    </svg>
  ) : (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-[17px] w-[17px]"
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );

  if (variant === "underline") {
    return (
      <div className={cn(wrapperClassName)} style={wrapperStyle}>
        <div className="max-input-box">
          <input
            id={id}
            type={visible ? "text" : "password"}
            placeholder=" "
            disabled={disabled}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            className={className}
            {...props}
          />
          <label htmlFor={id}>{label}</label>
          <button
            type="button"
            onClick={() => setVisible((prev) => !prev)}
            disabled={disabled}
            aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            aria-pressed={visible}
            className="max-toggle-pw"
          >
            {eyeIcon}
          </button>
        </div>
        {error && (
          <p id={`${id}-error`} role="alert" className="mt-1 text-[11.5px] text-[#f28b88]">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", wrapperClassName)} style={wrapperStyle}>
      <Label htmlFor={id} className="text-[#F5F3EF]">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cn(
            "border-white/15 bg-[#101613]/85 pr-11 text-[#F5F3EF] placeholder:text-[#B8B8B8]/60 focus-visible:ring-[#A31C1B]",
            error && "border-[#C93332]",
            className,
          )}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          disabled={disabled}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-[#B8B8B8] transition-colors hover:text-[#F5F3EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A31C1B] disabled:pointer-events-none disabled:opacity-50"
        >
          {eyeIcon}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-[#f28b88]">
          {error}
        </p>
      )}
    </div>
  );
}
