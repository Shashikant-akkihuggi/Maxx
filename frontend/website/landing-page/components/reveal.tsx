import type { ReactNode } from "react";

import { useGsapScope } from "@/landing-page/hooks/use-gsap-scope";
import { createReveal } from "@/landing-page/lib/gsap/reveal";

export interface RevealProps {
  children: ReactNode;
  className?: string;
  /** Stagger delay in milliseconds. */
  delay?: number;
  /** Stagger the direct children instead of animating the block as a whole. */
  stagger?: boolean;
}

/**
 * Fades and lifts its children into view once, when they scroll on screen.
 * Powered by GSAP + ScrollTrigger and cleanly reverted on unmount; it becomes
 * a no-op when the user prefers reduced motion.
 */
export function Reveal({ children, className, delay = 0, stagger = false }: RevealProps) {
  const ref = useGsapScope<HTMLDivElement>((element) => {
    createReveal(element, {
      delay: delay / 1000,
      staggerChildren: stagger,
    });
  });

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
