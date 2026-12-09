import * as THREE from "three";

import type { WebglContext, WebglEffect } from "@/landing-page/hooks/use-webgl-canvas";
import { damp } from "@/landing-page/lib/math";

import { silkFragmentShader, silkVertexShader } from "./silk-shaders";

const SEGMENTS = 180;

export interface SilkEffectOptions {
  /** When false the effect renders but ignores the cursor. */
  interactive?: boolean;
}

interface SilkState {
  geometry: THREE.PlaneGeometry;
  material: THREE.ShaderMaterial;
  mesh: THREE.Mesh;
  pointer: { x: number; y: number };
  target: { x: number; y: number };
  strength: number;
  strengthTarget: number;
  interactive: boolean;
  detach: () => void;
}

/**
 * Builds the interactive silk effect: a subdivided plane displaced by a GLSL
 * height field and shaded with a silk-like specular response. The cursor pulls
 * the fabric; easing the pull strength reproduces elastic recovery.
 *
 * This module is intentionally independent of the fluid-background module — the
 * two never share state or input streams.
 */
export function createSilkEffect({ interactive = true }: SilkEffectOptions = {}): WebglEffect {
  let state: SilkState | null = null;

  return {
    init(ctx: WebglContext) {
      const geometry = new THREE.PlaneGeometry(1, 1, SEGMENTS, SEGMENTS);

      const material = new THREE.ShaderMaterial({
        vertexShader: silkVertexShader,
        fragmentShader: silkFragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uPointer: { value: new THREE.Vector2(0.5, 0.5) },
          uAspect: { value: 1 },
          uPointerStrength: { value: 0 },
        },
      });

      const mesh = new THREE.Mesh(geometry, material);
      ctx.scene.add(mesh);

      const pointer = { x: 0.5, y: 0.5 };
      const target = { x: 0.5, y: 0.5 };

      // Track the cursor across the whole hero, not just the backdrop layer, so
      // the fabric reacts even when the pointer is over the headline or CTAs.
      const host = ctx.canvas.closest("section") ?? ctx.canvas.parentElement ?? ctx.canvas;
      const onPointerMove = (event: PointerEvent) => {
        const rect = ctx.canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        target.x = (event.clientX - rect.left) / rect.width;
        target.y = 1 - (event.clientY - rect.top) / rect.height;
        if (state) state.strengthTarget = 1;
      };
      const onPointerLeave = () => {
        if (state) state.strengthTarget = 0;
      };

      const detach = () => {
        host.removeEventListener("pointermove", onPointerMove);
        host.removeEventListener("pointerleave", onPointerLeave);
      };

      if (interactive) {
        host.addEventListener("pointermove", onPointerMove);
        host.addEventListener("pointerleave", onPointerLeave);
      }

      state = {
        geometry,
        material,
        mesh,
        pointer,
        target,
        strength: 0,
        strengthTarget: 0,
        interactive,
        detach,
      };
    },

    onResize(ctx: WebglContext) {
      if (!state) return;
      const { width, height } = ctx.size;

      // Size the plane to exactly cover the camera frustum at z = 0, with a
      // little overscan so displaced edges never reveal the page behind.
      const distance = ctx.camera.position.z;
      const visibleHeight = 2 * Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov) / 2) * distance;
      const visibleWidth = visibleHeight * (width / height);
      state.mesh.scale.set(visibleWidth * 1.06, visibleHeight * 1.06, 1);
      state.material.uniforms.uAspect.value = width / height;
    },

    update(_ctx: WebglContext, elapsed: number, delta: number) {
      if (!state) return;

      if (state.interactive) {
        state.pointer.x = damp(state.pointer.x, state.target.x, 7, delta);
        state.pointer.y = damp(state.pointer.y, state.target.y, 7, delta);
        // Ease in quickly, recover a touch slower — the elastic feel.
        const lambda = state.strengthTarget > state.strength ? 6 : 2.6;
        state.strength = damp(state.strength, state.strengthTarget, lambda, delta);
      } else {
        state.pointer.x = damp(state.pointer.x, 0.5, 1.5, delta);
        state.pointer.y = damp(state.pointer.y, 0.5, 1.5, delta);
        state.strength = damp(state.strength, 0, 2, delta);
      }

      state.material.uniforms.uTime.value = elapsed;
      state.material.uniforms.uPointer.value.set(state.pointer.x, state.pointer.y);
      state.material.uniforms.uPointerStrength.value = state.strength;
    },

    dispose(ctx: WebglContext) {
      if (!state) return;
      state.detach();
      ctx.scene.remove(state.mesh);
      state.geometry.dispose();
      state.material.dispose();
      state = null;
    },
  };
}
