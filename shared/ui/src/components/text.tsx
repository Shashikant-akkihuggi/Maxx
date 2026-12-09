import type { ElementType, HTMLAttributes, ReactNode } from "react";

import { cn } from "@max/utilities";

export type TextVariant =
  | "display"
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "lead"
  | "body"
  | "bodySm"
  | "caption"
  | "label"
  | "code";

const variantElement: Record<TextVariant, ElementType> = {
  display: "h1",
  h1: "h1",
  h2: "h2",
  h3: "h3",
  h4: "h4",
  lead: "p",
  body: "p",
  bodySm: "p",
  caption: "span",
  label: "span",
  code: "code",
};

const variantClasses: Record<TextVariant, string> = {
  display: "text-4xl font-bold tracking-tight sm:text-5xl",
  h1: "text-3xl font-semibold tracking-tight",
  h2: "text-2xl font-semibold tracking-tight",
  h3: "text-xl font-semibold tracking-tight",
  h4: "text-lg font-semibold",
  lead: "text-lg text-muted-foreground",
  body: "text-sm leading-relaxed",
  bodySm: "text-xs leading-relaxed",
  caption: "text-xs text-muted-foreground",
  label: "text-sm font-medium",
  code: "font-mono text-sm",
};

export interface TextProps extends HTMLAttributes<HTMLElement> {
  variant?: TextVariant;
  /** Override the rendered element while keeping the type scale. */
  as?: ElementType;
  children?: ReactNode;
}

/**
 * Typography primitive. Keeps headings, body copy and captions on a consistent
 * type scale instead of ad-hoc `text-*` utilities.
 */
export function Text({ variant = "body", as, className, children, ...props }: TextProps) {
  const Component: ElementType = as ?? variantElement[variant];
  return (
    <Component className={cn(variantClasses[variant], className)} {...props}>
      {children}
    </Component>
  );
}
