import { cn } from "@max/ui";

export interface PremiumBadgeProps {
  className?: string;
  label?: string;
}

/** Compact "Premium" marker that inherits the active workspace theme. */
export function PremiumBadge({ className, label = "Premium" }: PremiumBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary",
        className,
      )}
    >
      {label}
    </span>
  );
}
