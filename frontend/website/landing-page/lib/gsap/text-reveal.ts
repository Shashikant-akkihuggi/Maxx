import { gsap } from "./registry";

/** Attribute that marks the word elements rendered by the `TextReveal` component. */
export const TEXT_REVEAL_WORD_ATTRIBUTE = "data-reveal-word";

const WORD_SELECTOR = `[${TEXT_REVEAL_WORD_ATTRIBUTE}]`;

export interface TextRevealOptions {
  /** Delay before the reveal starts, in seconds. */
  delay?: number;
  /** Stagger between words, in seconds. */
  stagger?: number;
  /** Tween duration, in seconds. */
  duration?: number;
  /** ScrollTrigger start position. */
  start?: string;
  /** Percentage of the word height each word rises from. */
  yPercent?: number;
}

/**
 * Reveals the words inside `scope` one after another when the element scrolls
 * on screen. Words are rendered as plain React spans (see `TextReveal`), so no
 * DOM is mutated outside React — this only animates the existing marks.
 */
export function createTextReveal(scope: Element, options: TextRevealOptions = {}): void {
  const {
    delay = 0,
    stagger = 0.06,
    duration = 0.7,
    start = "top 88%",
    yPercent = 60,
  } = options;

  const words = scope.querySelectorAll(WORD_SELECTOR);
  if (words.length === 0) return;

  gsap.from(words, {
    autoAlpha: 0,
    yPercent,
    duration,
    delay,
    stagger,
    ease: "power3.out",
    clearProps: "all",
    scrollTrigger: {
      trigger: scope,
      start,
      once: true,
    },
  });
}
