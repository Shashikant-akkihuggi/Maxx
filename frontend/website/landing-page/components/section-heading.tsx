import type { ReactNode } from "react";

import { cn } from "@max/ui";

import { TextReveal } from "@/landing-page/components/text-reveal";

export interface SectionHeadingProps {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  align?: "left" | "center";
  className?: string;
}

const TITLE_CLASSES = "text-3xl font-semibold tracking-tight text-[#F5F3EF] sm:text-4xl lg:text-[2.65rem] lg:leading-[1.14]";

/** Consistent section header: crimson eyebrow, crisp white title and light grey copy. */
export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "center",
  className,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "flex max-w-2xl flex-col gap-4",
        align === "center" ? "mx-auto items-center text-center" : "items-start text-left",
        className,
      )}
    >
      {eyebrow && (
        <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C93332]">
          {eyebrow}
        </span>
      )}
      {typeof title === "string" ? (
        <TextReveal as="h2" text={title} className={TITLE_CLASSES} />
      ) : (
        <h2 className={TITLE_CLASSES}>{title}</h2>
      )}
      {description && (
        <p className="text-base leading-relaxed text-[#D0D0D0] sm:text-lg">{description}</p>
      )}
    </div>
  );
}
