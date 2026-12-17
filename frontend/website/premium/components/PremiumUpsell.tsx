import { Button, cn } from "@max/ui";

import { PremiumBadge } from "@/premium/components/PremiumBadge";

export interface PremiumUpsellProps {
  /** Human-readable name of the gated feature (e.g. "AI productivity coach"). */
  featureLabel: string;
  description?: string;
  /** Opens the centralized Premium page. */
  onUpgrade: () => void;
  className?: string;
}

/** Upgrade prompt shown to free users on Premium-only features. */
export function PremiumUpsell({
  featureLabel,
  description,
  onUpgrade,
  className,
}: PremiumUpsellProps) {
  return (
    <div
      className={cn(
        "mx-auto flex max-w-xl flex-col items-center gap-4 rounded-2xl border border-border bg-card p-8 text-center",
        className,
      )}
    >
      <PremiumBadge />
      <div className="space-y-2">
        <h2 className="text-lg font-semibold text-foreground">
          {featureLabel} is a Premium feature
        </h2>
        <p className="text-sm text-muted-foreground">
          {description ??
            `Upgrade to MAX Premium to unlock ${featureLabel}. Premium is a one-time purchase tied to your account and works in every workspace.`}
        </p>
      </div>
      <Button type="button" size="md" onClick={onUpgrade}>
        Upgrade to Premium
      </Button>
    </div>
  );
}
