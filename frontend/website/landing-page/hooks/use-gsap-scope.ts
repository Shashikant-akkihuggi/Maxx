import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import { usePrefersReducedMotion } from "@/landing-page/hooks/use-reduced-motion";
import { gsap } from "@/landing-page/lib/gsap/registry";

export type GsapScopeCallback<T extends HTMLElement> = (scope: T) => void;

/**
 * Runs `callback` inside a `gsap.context()` scoped to the returned ref, so all
 * animations and ScrollTriggers created there share one lifecycle.
 *
 * The context is reverted on unmount (and on React's StrictMode double-invoke),
 * which kills every ScrollTrigger it created — preventing duplicate instances.
 * When the user prefers reduced motion the callback is skipped entirely.
 */
export function useGsapScope<T extends HTMLElement = HTMLDivElement>(
  callback: GsapScopeCallback<T>,
): RefObject<T> {
  const scopeRef = useRef<T>(null);
  const reducedMotion = usePrefersReducedMotion();

  // Keep the latest callback without re-running the effect on every render.
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useLayoutEffect(() => {
    const scope = scopeRef.current;
    if (!scope || reducedMotion) return;

    const context = gsap.context(() => {
      callbackRef.current(scope);
    }, scope);

    return () => context.revert();
  }, [reducedMotion]);

  return scopeRef;
}
