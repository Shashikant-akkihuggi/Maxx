import type { CSSProperties } from "react";

/** Builds CSS custom properties (`--D`, `--S`) for staggered split-card transitions. */
export function animStyle(d: number, s: number): CSSProperties {
  return {
    "--D": d,
    "--S": s,
  } as CSSProperties;
}

