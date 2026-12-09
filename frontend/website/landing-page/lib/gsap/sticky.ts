import { gsap } from "./registry";

/** Attribute that marks the panel a sticky-story section animates. */
export const STICKY_STORY_SELECTOR = "[data-sticky-story]";

export interface StickyStoryOptions {
  /** Vertical settle distance (px) applied while the panel enters. */
  settle?: number;
  /** ScrollTrigger start position. */
  start?: string;
  /** ScrollTrigger end position. */
  end?: string;
  /** Smoothing applied to the scroll position (seconds). */
  scrub?: number | boolean;
}

/**
 * Adds a scroll-linked "settle" to a panel that is pinned with CSS
 * `position: sticky`. The section wrapper is the trigger and the panel is read
 * from `[data-sticky-story]`. Because the pinning is done with CSS, native
 * scrolling is untouched and no spacer elements are injected into the layout.
 */
export function createStickyStory(container: Element, options: StickyStoryOptions = {}): void {
  const target = container.querySelector(STICKY_STORY_SELECTOR);
  if (!target) return;

  const { settle = 18, start = "top 80%", end = "top 30%", scrub = 0.4 } = options;

  gsap.fromTo(
    target,
    { y: settle, scale: 0.975, autoAlpha: 0.85 },
    {
      y: 0,
      scale: 1,
      autoAlpha: 1,
      ease: "none",
      scrollTrigger: {
        trigger: container,
        start,
        end,
        scrub,
      },
    },
  );
}
