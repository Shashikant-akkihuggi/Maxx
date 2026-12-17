import type { ReactNode } from "react";

import { PremiumUpsell } from "@/premium/components/PremiumUpsell";
import { usePremium } from "@/premium/hooks/usePremium";

export interface PremiumGateProps {
  /** Human-readable name of the gated feature. */
  featureLabel: string;
  description?: string;
  highlights?: readonly string[];
  note?: string;
  /** Opens the centralized Premium page from the upgrade prompt. */
  onUpgrade: () => void;
  children: ReactNode;
}

/**
 * Renders children for Premium users, otherwise an upgrade prompt. The same gate
 * and prompt are reused in every workspace type — nothing is duplicated per
 * dashboard.
 */
export function PremiumGate({
  featureLabel,
  description,
  highlights,
  note,
  onUpgrade,
  children,
}: PremiumGateProps) {
  const { isPremium } = usePremium();

  if (isPremium) return <>{children}</>;

  return (
    <PremiumUpsell
      featureLabel={featureLabel}
      description={description}
      highlights={highlights}
      note={note}
      onUpgrade={onUpgrade}
    />
  );
}
