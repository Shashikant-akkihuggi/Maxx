import { gsap } from "./registry";

export interface RevealOptions {
  /** Delay before the reveal starts, in seconds. */
  delay?: number;
  /** Distance (px) the content travels from. */
  y?: number;
  /** Tween duration, in seconds. */
  duration?: number;
  /** ScrollTrigger start position. */
  start?: string;
  /** Stagger (seconds) between direct children when `staggerChildren` is set. */
  stagger?: number;
  /** Stagger the element's direct children instead of animating it as a block. */
  staggerChildren?: boolean;
}

/**
 * Fades and lifts `target` into view once, when it scrolls on screen. The
 * inline styles are cleared when the tween finishes so the element returns to
 * its natural, CSS-defined state (leaving no lingering transform behind).
 */
export function createReveal(target: Element, options: RevealOptions = {}): void {
  const {
    delay = 0,
    y = 26,
    duration = 0.8,
    start = "top 85%",
    stagger = 0.12,
    staggerChildren = false,
  } = options;

  const targets: Element | Element[] = staggerChildren ? Array.from(target.children) : target;
  if (Array.isArray(targets) && targets.length === 0) return;

  gsap.from(targets, {
    autoAlpha: 0,
    y,
    duration,
    delay,
    stagger: staggerChildren ? stagger : 0,
    ease: "power3.out",
    clearProps: "all",
    scrollTrigger: {
      trigger: target,
      start,
      once: true,
    },
  });
}
