import type { RefObject } from "react";

import { useGsapScope } from "@/landing-page/hooks/use-gsap-scope";
import { createStickyStory } from "@/landing-page/lib/gsap/sticky";
import type { StickyStoryOptions } from "@/landing-page/lib/gsap/sticky";

/**
 * Returns a ref for a sticky-story section. The section should contain an
 * element marked with `data-sticky-story` (pinned via CSS `position: sticky`);
 * this hook links that panel to a scroll-scrubbed "settle".
 */
export function useStickyStory<T extends HTMLElement = HTMLElement>(
  options?: StickyStoryOptions,
): RefObject<T> {
  return useGsapScope<T>((scope) => {
    createStickyStory(scope, options);
  });
}
