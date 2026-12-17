/**
 * From Uiverse.io by anand_4957 - https://uiverse.io/anand_4957/moody-ladybug-99
 * MIT License, Copyright (c) anand_4957 (Anand Kotadiya)
 */

import { cn } from "@max/utilities";

import "./SpeederLoader.css";

export type SpeederLoaderVariant = "fullpage" | "section" | "inline";

export interface SpeederLoaderProps {
  /**
   * Presentation variant:
   * - `fullpage`: viewport-centered loader for initial bootstrap & route guards.
   * - `section`: content-area loader for module and panel data fetches.
   * - `inline`: compact non-distorting loader inside buttons and action strips.
   */
  variant?: SpeederLoaderVariant;
  /** Accessible status message; rendered visibly for fullpage/section and optionally inline. */
  label?: string;
  /** Explicitly show or hide the visible text label beside the speeder. */
  showLabel?: boolean;
  className?: string;
  labelClassName?: string;
}

const STAGE_CLASS: Record<SpeederLoaderVariant, string> = {
  fullpage: "max-speeder-stage--fullpage",
  section: "max-speeder-stage--section",
  inline: "max-speeder-stage--inline",
};

/**
 * Shared animated Speeder loading indicator across MAX 2.0.
 * Adapts contrast via `currentColor` / theme `--foreground` across all 5 MAX themes
 * and respects `prefers-reduced-motion`.
 */
export function SpeederLoader({
  variant = "section",
  label,
  showLabel,
  className,
  labelClassName,
}: SpeederLoaderProps) {
  const defaultLabel = variant === "inline" ? "Loading" : "Loading…";
  const resolvedLabel = label ?? defaultLabel;
  const shouldShowLabel = showLabel ?? variant !== "inline";

  if (variant === "inline") {
    return (
      <span
        role="status"
        aria-live="polite"
        aria-label={shouldShowLabel ? undefined : resolvedLabel}
        className={cn(
          "max-speeder-root inline-flex items-center gap-1.5 align-middle",
          className,
        )}
      >
        <span className={cn("max-speeder-stage", STAGE_CLASS.inline)} aria-hidden="true">
          <span className="max-speeder-viewport block">
            <span className="max-speeder-loader block">
              <span>
                <span />
                <span />
                <span />
                <span />
              </span>
              <span className="max-speeder-base block">
                <span />
                <span className="max-speeder-face block" />
              </span>
            </span>
            <span className="max-speeder-longfazers block">
              <span />
              <span />
              <span />
              <span />
            </span>
          </span>
        </span>
        {shouldShowLabel && (
          <span className={cn("text-xs leading-none", labelClassName)}>{resolvedLabel}</span>
        )}
      </span>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={shouldShowLabel ? undefined : resolvedLabel}
      className={cn(
        "max-speeder-root flex w-full flex-col items-center justify-center gap-2 text-center text-foreground",
        variant === "fullpage" ? "min-h-screen overflow-x-hidden px-4 py-8" : "p-8",
        className,
      )}
    >
      <div className={cn("max-speeder-stage", STAGE_CLASS[variant])} aria-hidden="true">
        <div className="max-speeder-viewport">
          <div className="max-speeder-loader">
            <span>
              <span />
              <span />
              <span />
              <span />
            </span>
            <div className="max-speeder-base">
              <span />
              <div className="max-speeder-face" />
            </div>
          </div>
          <div className="max-speeder-longfazers">
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>
      </div>

      {shouldShowLabel && (
        <p className={cn("text-xs text-muted-foreground", labelClassName)}>{resolvedLabel}</p>
      )}
    </div>
  );
}

