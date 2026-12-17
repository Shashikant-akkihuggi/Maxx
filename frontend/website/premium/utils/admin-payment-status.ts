import type { PremiumPaymentStatus } from "@max/contracts";

export interface StatusBadgeSpec {
  label: string;
  classes: string;
  dotClasses: string;
}

export function isPaymentReviewable(status: string): boolean {
  return status === "PENDING_ADMIN_VERIFICATION" || status === "MANUAL_REVIEW";
}

export function getPaymentStatusSpec(status: PremiumPaymentStatus | string): StatusBadgeSpec {
  switch (status) {
    case "PENDING_ADMIN_VERIFICATION":
      return {
        label: "Pending Verification",
        classes:
          "border-amber-700/35 bg-amber-50 text-amber-900 dark:border-amber-500/45 dark:bg-amber-950/55 dark:text-amber-200",
        dotClasses: "bg-amber-600 dark:bg-amber-400 animate-pulse",
      };
    case "MANUAL_REVIEW":
      return {
        label: "Manual Review",
        classes:
          "border-amber-700/35 bg-amber-50 text-amber-900 dark:border-amber-500/45 dark:bg-amber-950/55 dark:text-amber-200",
        dotClasses: "bg-amber-600 dark:bg-amber-400",
      };
    case "RECONCILED":
      return {
        label: "Approved",
        classes:
          "border-emerald-700/35 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/55 dark:text-emerald-300",
        dotClasses: "bg-emerald-600 dark:bg-emerald-400",
      };
    case "FAILED":
      return {
        label: "Rejected",
        classes:
          "border-[#A31C1B]/40 bg-[#A31C1B]/10 text-[#841413] dark:border-[#A31C1B]/60 dark:bg-[#A31C1B]/25 dark:text-red-200",
        dotClasses: "bg-[#A31C1B] dark:bg-red-400",
      };
    case "EXPIRED":
      return {
        label: "Expired",
        classes:
          "border-[#A31C1B]/35 bg-[#A31C1B]/10 text-[#841413] dark:border-[#A31C1B]/50 dark:bg-[#A31C1B]/20 dark:text-red-200",
        dotClasses: "bg-[#A31C1B] dark:bg-red-400",
      };
    case "CANCELLED":
      return {
        label: "Cancelled",
        classes: "border-border bg-muted text-muted-foreground",
        dotClasses: "bg-muted-foreground",
      };
    case "INITIATED":
    case "ACTIVE":
    default:
      return {
        label: "Awaiting UTR",
        classes: "border-border bg-background-secondary text-foreground",
        dotClasses: "bg-muted-foreground/70",
      };
  }
}

