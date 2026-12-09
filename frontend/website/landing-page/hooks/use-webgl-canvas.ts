import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import * as THREE from "three";

/** Live Three.js objects handed to an effect on every lifecycle callback. */
export interface WebglContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  size: { width: number; height: number; dpr: number };
}

/**
 * A self-contained GPU effect. Implemented separately by the silk and fluid
 * modules so the two never share mutable state.
 */
export interface WebglEffect {
  init(ctx: WebglContext): void;
  update(ctx: WebglContext, elapsed: number, delta: number): void;
  onResize?(ctx: WebglContext): void;
  dispose(ctx: WebglContext): void;
}

export interface UseWebglCanvasOptions {
  /** When true, renders one static frame and skips the animation loop. */
  paused?: boolean;
  /** Upper bound for the device pixel ratio (defaults to 2). */
  maxDpr?: number;
}

/**
 * Owns the WebGL renderer lifecycle for a canvas: renderer/scene/camera setup,
 * device-pixel-ratio aware sizing, resize observation, a requestAnimationFrame
 * loop and full teardown. Effects only describe *what* to draw.
 */
export function useWebglCanvas(
  canvasRef: RefObject<HTMLCanvasElement>,
  createEffect: () => WebglEffect,
  { paused = false, maxDpr = 2 }: UseWebglCanvasOptions = {},
): void {
  // Keep the latest factory without retriggering the whole lifecycle.
  const factoryRef = useRef(createEffect);
  factoryRef.current = createEffect;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      // WebGL refused to initialise — leave the CSS fallback in place.
      return;
    }

    const onContextLost = (event: Event) => {
      event.preventDefault();
      if (frameId) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
    };
    canvas.addEventListener("webglcontextlost", onContextLost);

    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.z = 2.2;

    const ctx: WebglContext = {
      renderer,
      scene,
      camera,
      canvas,
      size: { width: 1, height: 1, dpr: 1 },
    };

    const effect = factoryRef.current();
    effect.init(ctx);

    let disposed = false;
    let frameId = 0;
    let startTime = 0;
    let lastTime = 0;

    const drawFrame = (elapsed: number, delta: number) => {
      effect.update(ctx, elapsed, delta);
      renderer.render(scene, camera);
    };

    const resize = () => {
      // The canvas CSS size is authoritative: it is `h-full w-full` inside its
      // host for the silk (parent-driven) and `fixed inset-0` for the fluid
      // (viewport-driven), so measuring the canvas fits both cases.
      const width = canvas.clientWidth || window.innerWidth;
      const height = canvas.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);

      camera.aspect = width / height;
      camera.updateProjectionMatrix();

      ctx.size = { width, height, dpr };
      effect.onResize?.(ctx);

      if (paused) drawFrame(0, 0);
    };

    const loop = (now: number) => {
      if (disposed) return;
      const elapsed = (now - startTime) / 1000;
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      drawFrame(elapsed, delta);
      frameId = requestAnimationFrame(loop);
    };

    resize();

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => resize());
      observer.observe(canvas);
    } else {
      window.addEventListener("resize", resize);
    }

    // Pause the loop while the tab is hidden to save battery.
    const onVisibility = () => {
      if (paused) return;
      if (document.hidden) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      } else if (!frameId) {
        startTime = performance.now() - lastTime;
        lastTime = performance.now();
        frameId = requestAnimationFrame(loop);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    if (paused) {
      drawFrame(0, 0);
    } else {
      startTime = performance.now();
      lastTime = startTime;
      frameId = requestAnimationFrame(loop);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      effect.dispose(ctx);
      renderer.dispose();
    };
  }, [canvasRef, paused, maxDpr]);
}
