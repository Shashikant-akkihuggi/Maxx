import type { PremiumPaymentStatus } from "@max/contracts";
import { cn } from "@max/utilities";

import { getPaymentStatusSpec } from "@/premium/utils/admin-payment-status";

export function AdminPaymentStatusBadge({
  status,
  className,
}: {
  status: PremiumPaymentStatus | string;
  className?: string;
}) {
  const spec = getPaymentStatusSpec(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        spec.classes,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", spec.dotClasses)} aria-hidden="true" />
      {spec.label}
    </span>
  );
}

export function AdminAuditActionBadge({
  action,
  className,
}: {
  action: string;
  className?: string;
}) {
  const normalized = action.trim().toUpperCase();
  const isApproved = normalized === "APPROVED";
  const isRejected = normalized === "REJECTED";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap",
        isApproved
          ? "border-emerald-700/35 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/55 dark:text-emerald-300"
          : isRejected
            ? "border-[#A31C1B]/40 bg-[#A31C1B]/10 text-[#841413] dark:border-[#A31C1B]/60 dark:bg-[#A31C1B]/25 dark:text-red-200"
            : "border-border bg-muted text-foreground",
        className,
      )}
    >
      {normalized || "EVENT"}
    </span>
  );
}
