import { createElement } from "react";
import type { ReactNode } from "react";

import { useGsapScope } from "@/landing-page/hooks/use-gsap-scope";
import { createTextReveal } from "@/landing-page/lib/gsap/text-reveal";
import type { TextRevealOptions } from "@/landing-page/lib/gsap/text-reveal";

const WORD_SPLIT = /\s+/;

export interface TextRevealProps {
  /** Plain text to reveal word by word. */
  text: string;
  /** Element to render. Defaults to `h2`. */
  as?: "h1" | "h2" | "h3" | "p" | "span" | "div";
  className?: string;
  /** Delay before the reveal starts, in milliseconds. */
  delay?: number;
  /** Seconds between each word. */
  stagger?: number;
  /** ScrollTrigger start position. */
  start?: string;
}

/**
 * Renders `text` as individual word spans and reveals them one after another as
 * the element scrolls on screen. Words are rendered by React (not mutated by
 * GSAP); the animation only touches the existing spans, and it is skipped when
 * the user prefers reduced motion.
 */
export function TextReveal({
  text,
  as = "h2",
  className,
  delay = 0,
  stagger,
  start,
}: TextRevealProps) {
  const ref = useGsapScope<HTMLElement>((scope) => {
    const options: TextRevealOptions = { delay: delay / 1000 };
    if (stagger !== undefined) options.stagger = stagger;
    if (start !== undefined) options.start = start;
    createTextReveal(scope, options);
  });

  const words = text.split(WORD_SPLIT).filter(Boolean);
  const children: ReactNode[] = [];
  words.forEach((word, index) => {
    children.push(
      <span key={`word-${index}`} data-reveal-word="true" className="inline-block">
        {word}
      </span>,
    );
    if (index < words.length - 1) children.push(" ");
  });

  return createElement(as, { ref, className }, children);
}
