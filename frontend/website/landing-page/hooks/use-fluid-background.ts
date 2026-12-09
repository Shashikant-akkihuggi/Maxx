import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import { createFluidEffect } from "@/landing-page/effects/fluid/fluid-effect";
import {
  FLUID_PHASES,
  FLUID_START,
  type FluidParams,
} from "@/landing-page/effects/fluid/fluid-phases";
import { usePrefersReducedMotion } from "@/landing-page/hooks/use-reduced-motion";
import { useWebglCanvas } from "@/landing-page/hooks/use-webgl-canvas";
import { gsap, ScrollTrigger } from "@/landing-page/lib/gsap/registry";

/** How long each scroll-driven phase transition takes. */
const PHASE_DURATION = 1.25;

/** A coarse pointer, a narrow viewport or few cores all read as "light device". */
function isLightDevice(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const cores = navigator.hardwareConcurrency ?? 8;
  return coarse || window.innerWidth < 768 || cores <= 4;
}

/**
 * Drives the unified water & liquid-silk background:
 * - Owns the single WebGL canvas & effect.
 * - Continuously scrubs `scrollProgress` across the entire landing page via GSAP ScrollTrigger.
 * - Smoothly tweens wave shape, flow angle, amplitude, lighting & depth per section.
 */
export function useFluidBackground(): RefObject<HTMLCanvasElement> {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [light] = useState(isLightDevice);

  // The live parameter object the shaders read every frame; never re-created.
  const paramsRef = useRef<FluidParams>({ ...FLUID_START });

  const createEffect = useCallback(
    () =>
      createFluidEffect({
        params: paramsRef.current,
        interactive: !reducedMotion,
        quality: light ? "low" : "high",
      }),
    [light, reducedMotion],
  );

  useWebglCanvas(canvasRef, createEffect, {
    paused: reducedMotion,
    maxDpr: light ? 1.25 : 2,
  });

  useEffect(() => {
    const params = paramsRef.current;

    if (reducedMotion) {
      gsap.set(params, { ...FLUID_START });
      return;
    }

    const main = document.querySelector<HTMLElement>("main");
    const sections = Array.from(document.querySelectorAll<HTMLElement>("main > section"));
    const triggers: ScrollTrigger[] = [];

    // Continuous page-wide scrub: transforms wave phase, flow direction, and depth continuously.
    if (main) {
      triggers.push(
        ScrollTrigger.create({
          trigger: main,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.5,
          onUpdate: (self) => {
            params.scrollProgress = self.progress;
          },
        }),
      );
    }

    // Section-level phase transitions: smoothly evolve amplitude, frequency, lighting & spread.
    sections.forEach((section, index) => {
      const phase = FLUID_PHASES[Math.min(index, FLUID_PHASES.length - 1)];
      triggers.push(
        ScrollTrigger.create({
          trigger: section,
          start: "top 65%",
          end: "bottom 35%",
          onToggle: (self) => {
            if (!self.isActive) return;
            gsap.to(params, {
              ...phase,
              duration: PHASE_DURATION,
              ease: "power2.inOut",
              overwrite: "auto",
            });
          },
        }),
      );
    });

    return () => {
      triggers.forEach((trigger) => trigger.kill());
      gsap.killTweensOf(params);
    };
  }, [reducedMotion]);

  return canvasRef;
}
