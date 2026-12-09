import { useCallback, useRef, useState } from "react";

import { cn } from "@max/utilities";

import { createSilkEffect } from "@/landing-page/effects/silk/silk-effect";
import { isWebglSupported } from "@/landing-page/effects/webgl/support";
import { usePrefersReducedMotion } from "@/landing-page/hooks/use-reduced-motion";
import { useWebglCanvas } from "@/landing-page/hooks/use-webgl-canvas";

export interface SilkCanvasProps {
  className?: string;
}

/**
 * The interactive silk hero backdrop.
 *
 * - Renders the live GLSL silk when WebGL is available.
 * - Falls back to a static deep-ocean gradient when it is not.
 * - Honours `prefers-reduced-motion` by drawing a single still frame.
 * - Never captures pointer events, so the hero content stays fully clickable.
 */
export function SilkCanvas({ className }: SilkCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [supported] = useState(isWebglSupported);

  const createEffect = useCallback(
    () => createSilkEffect({ interactive: !reducedMotion }),
    [reducedMotion],
  );

  useWebglCanvas(canvasRef, createEffect, { paused: reducedMotion });

  if (!supported) {
    return (
      <div
        aria-hidden
        className={cn(
          "h-full w-full bg-[radial-gradient(120%_100%_at_50%_0%,#0B3D5C_0%,#082A46_52%,#071B33_100%)]",
          className,
        )}
      />
    );
  }

  return <canvas ref={canvasRef} aria-hidden className={cn("h-full w-full", className)} />;
}
