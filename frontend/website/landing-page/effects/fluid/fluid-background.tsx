import { useState } from "react";

import { cn } from "@max/utilities";

import { isWebglSupported } from "@/landing-page/effects/webgl/support";
import { useFluidBackground } from "@/landing-page/hooks/use-fluid-background";

export interface FluidBackgroundProps {
  className?: string;
}

/**
 * The continuous, scroll- and cursor-responsive water & liquid-silk backdrop
 * shared across the entire landing page.
 *
 * - Renders a single live Three.js/GLSL WebGL scene when WebGL is available.
 * - Falls back gracefully to a deep forest-green/charcoal layered CSS gradient
 *   with subtle silver-emerald wave sheens when WebGL is unavailable.
 * - Sits behind content (`pointer-events: none`) so links and selection work normally.
 */
export function FluidBackground({ className }: FluidBackgroundProps) {
  const canvasRef = useFluidBackground();
  const [supported] = useState(isWebglSupported);

  if (!supported) {
    return (
      <div
        aria-hidden
        className={cn(
          "pointer-events-none fixed inset-0 z-0 bg-[#06110c]",
          "bg-[radial-gradient(95%_55%_at_78%_12%,rgba(245,243,239,0.14)_0%,rgba(22,104,66,0.22)_34%,transparent_70%),radial-gradient(110%_50%_at_38%_74%,rgba(245,243,239,0.12)_0%,rgba(16,82,52,0.32)_36%,rgba(6,17,12,0.96)_76%,#171717_100%)]",
          className,
        )}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={cn("pointer-events-none fixed inset-0 z-0 h-full w-full", className)}
    />
  );
}
