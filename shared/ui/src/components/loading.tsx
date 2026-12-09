import type { HTMLAttributes } from "react";

import { cn } from "@max/utilities";
import { Text } from "./text";

export type SpinnerSize = "sm" | "md" | "lg";

const spinnerSizes: Record<SpinnerSize, string> = {
  sm: "h-4 w-4 border-2",
  md: "h-6 w-6 border-2",
  lg: "h-8 w-8 border-[3px]",
};

export interface SpinnerProps extends HTMLAttributes<HTMLSpanElement> {
  size?: SpinnerSize;
}

/** Indeterminate loading indicator. */
export function Spinner({ size = "md", className, ...props }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn(
        "inline-block animate-spin rounded-full border-current border-t-transparent text-primary",
        spinnerSizes[size],
        className,
      )}
      {...props}
    />
  );
}

export interface LoadingStateProps {
  label?: string;
  /** Center within the full viewport height. */
  fullscreen?: boolean;
  className?: string;
}

/** Centered spinner with a label, for page/section loading states. */
export function LoadingState({ label = "Loading…", fullscreen = false, className }: LoadingStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 p-8 text-center",
        fullscreen && "min-h-screen",
        className,
      )}
    >
      <Spinner size="lg" />
      {label && <Text variant="caption">{label}</Text>}
    </div>
  );
}
