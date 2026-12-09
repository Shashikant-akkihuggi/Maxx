import type { RefObject } from "react";

import { useGsapScope } from "@/landing-page/hooks/use-gsap-scope";
import { createParallax } from "@/landing-page/lib/gsap/parallax";
import type { ParallaxOptions } from "@/landing-page/lib/gsap/parallax";

/**
 * Returns a ref whose element drifts vertically as it scrolls through the
 * viewport. Pass the ref to the element you want to move.
 */
export function useParallax<T extends HTMLElement = HTMLDivElement>(
  options?: ParallaxOptions,
): RefObject<T> {
  return useGsapScope<T>((scope) => {
    createParallax(scope, options);
  });
}
