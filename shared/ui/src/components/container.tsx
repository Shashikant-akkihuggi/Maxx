import type { HTMLAttributes } from "react";

import { cn } from "@max/utilities";

export type ContainerProps = HTMLAttributes<HTMLDivElement>;

/** Responsive, centered content width. The shared layout primitive. */
export function Container({ className, ...props }: ContainerProps) {
  return (
    <div className={cn("mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8", className)} {...props} />
  );
}
