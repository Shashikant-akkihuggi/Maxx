import { forwardRef } from "react";
import type { LabelHTMLAttributes } from "react";

import { cn } from "@max/utilities";

export type LabelProps = LabelHTMLAttributes<HTMLLabelElement>;

/** Accessible form label paired with Input / Textarea. */
export const Label = forwardRef<HTMLLabelElement, LabelProps>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn(
      "text-sm font-medium leading-none text-foreground",
      "peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
      className,
    )}
    {...props}
  />
));
Label.displayName = "Label";
