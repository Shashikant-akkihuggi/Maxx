import { gsap } from "./registry";

export interface ParallaxOptions {
  /** Total upward travel in pixels across the scroll range. Negative to invert. */
  distance?: number;
  /** ScrollTrigger start position. */
  start?: string;
  /** ScrollTrigger end position. */
  end?: string;
  /** Smoothing applied to the scroll position (seconds); `true` uses GSAP's default. */
  smooth?: number | boolean;
}

/**
 * Links a scroll-driven vertical drift to `target`, moving it up (or down when
 * `distance` is negative) as it travels through the viewport. The motion is
 * scrubbed, so it never hijacks native scrolling.
 */
export function createParallax(target: Element, options: ParallaxOptions = {}): void {
  const { distance = 48, start = "top bottom", end = "bottom top", smooth = 0.4 } = options;

  gsap.fromTo(
    target,
    { y: 0 },
    {
      y: -distance,
      ease: "none",
      scrollTrigger: {
        trigger: target,
        start,
        end,
        scrub: smooth,
      },
    },
  );
}
