/** Small numeric helpers shared by the landing-page effects. */

/**
 * Frame-rate independent exponential damping.
 * Eases `current` toward `target`; `lambda` controls how fast (higher = snappier).
 */
export function damp(current: number, target: number, lambda: number, delta: number): number {
  return target + (current - target) * Math.exp(-lambda * delta);
}
