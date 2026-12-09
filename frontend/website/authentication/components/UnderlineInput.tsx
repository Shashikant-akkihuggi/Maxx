import type { CSSProperties, InputHTMLAttributes, ReactNode } from "react";

import { cn } from "@max/utilities";

export interface UnderlineInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "placeholder"> {
  id: string;
  label: string;
  icon: ReactNode;
  error?: string;
  wrapperClassName?: string;
  wrapperStyle?: CSSProperties;
}

/** Floating-label underline input matching the split-screen authentication card. */
export function UnderlineInput({
  id,
  label,
  icon,
  error,
  wrapperClassName,
  wrapperStyle,
  className,
  ...props
}: UnderlineInputProps) {
  return (
    <div className={cn(wrapperClassName)} style={wrapperStyle}>
      <div className="max-input-box">
        <input
          id={id}
          placeholder=" "
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={className}
          {...props}
        />
        <label htmlFor={id}>{label}</label>
        <span className="max-input-icon" aria-hidden="true">
          {icon}
        </span>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-[11.5px] text-[#f28b88]">
          {error}
        </p>
      )}
    </div>
  );
}
