import { Button, cn } from "@max/ui";

import { PremiumBadge } from "@/premium/components/PremiumBadge";

export interface PremiumUpsellProps {
  /** Human-readable name of the gated feature (e.g. "Advanced AI"). */
  featureLabel: string;
  description?: string;
  /** Optional capability bullet list explaining what upgrading unlocks. */
  highlights?: readonly string[];
  /** Optional reassurance note shown under the CTA. */
  note?: string;
  /** Opens the centralized Premium page. */
  onUpgrade: () => void;
  className?: string;
}

/** Upgrade prompt shown to free users on Premium-only features. */
export function PremiumUpsell({
  featureLabel,
  description,
  highlights,
  note,
  onUpgrade,
  className,
}: PremiumUpsellProps) {
  return (
    <div
      data-testid="premium-upsell"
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
      {highlights && highlights.length > 0 && (
        <ul className="w-full space-y-1.5 rounded-xl border border-border bg-background-secondary p-4 text-left text-xs text-muted-foreground">
          {highlights.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-0.5 text-primary">
                ✓
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
      <Button type="button" size="md" onClick={onUpgrade}>
        Upgrade to Premium
      </Button>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}
