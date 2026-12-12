import logoMark from "../../../../assets/branding/max-logo.png";
import { cn } from "@max/utilities";

/** Canonical URL to the untouched official MAX logo asset (`assets/branding/max-logo.png`). */
export const MAX_LOGO_SRC: string = logoMark;

export interface LogoProps {
  /** Mark size in pixels. */
  size?: number;
  /** Render the "MAX" wordmark beside the mark. */
  showWordmark?: boolean;
  className?: string;
}

/**
 * The official MAX brand mark. Always uses the original supplied asset in
 * `assets/branding/` — never redrawn, recolored or distorted.
 */
export function Logo({ size = 32, showWordmark = true, className }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <img
        src={logoMark}
        alt="MAX"
        width={size}
        height={size}
        className="shrink-0 select-none"
        draggable={false}
      />
      {showWordmark && <span className="text-lg font-semibold tracking-tight">MAX</span>}
    </span>
  );
}
