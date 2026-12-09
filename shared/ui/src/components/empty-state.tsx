import type { ReactNode } from "react";

import { cn } from "@max/utilities";
import { Text } from "./text";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

/** Neutral placeholder for empty lists, search results and first-run screens. */
export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-card/50 p-10 text-center",
        className,
      )}
    >
      {icon && (
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground [&>svg]:h-5 [&>svg]:w-5">
          {icon}
        </span>
      )}
      <div className="flex flex-col gap-1">
        <Text variant="h4" as="p">
          {title}
        </Text>
        {description && (
          <Text variant="body" className="max-w-sm text-muted-foreground">
            {description}
          </Text>
        )}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
