/**
 * WebGL capability detection for the landing-page effects.
 *
 * The interactive silk and fluid-background effects are enhancements: when a
 * browser cannot provide a WebGL context, callers fall back to a static CSS
 * treatment instead of breaking the page.
 */

let cached: boolean | null = null;

/** Returns true when the browser can create a WebGL context. Result is cached. */
export function isWebglSupported(): boolean {
  if (cached !== null) return cached;
  try {
    const canvas = document.createElement("canvas");
    const context =
      canvas.getContext("webgl2") ??
      canvas.getContext("webgl") ??
      canvas.getContext("experimental-webgl");
    cached = Boolean(context);
  } catch {
    cached = false;
  }
  return cached;
}
