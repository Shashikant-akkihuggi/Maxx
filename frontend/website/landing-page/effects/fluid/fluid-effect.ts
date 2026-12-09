import * as THREE from "three";

import type { WebglContext, WebglEffect } from "@/landing-page/hooks/use-webgl-canvas";
import { damp } from "@/landing-page/lib/math";

import type { FluidParams } from "./fluid-phases";
import { fluidFragmentShader, fluidVertexShader } from "./fluid-shaders";

const OVERSCAN = 1.18;
const POINTER_FOLLOW = 7.5;
const POINTER_RELAX = 0.95;
const VELOCITY_RELAX = 5.0;
const CAMERA_FOLLOW = 2.6;

export interface FluidEffectOptions {
  /** The live, scroll-driven parameters. Read every frame; never copied. */
  params: FluidParams;
  /** When false the effect renders one calm frame and ignores the cursor. */
  interactive?: boolean;
  /** "low" optimizes mesh density and drops the mid veil for lighter devices. */
  quality?: "high" | "low";
}

interface LayerConfig {
  /** Role in fragment shader: 0 = deep water surface, 1 = mid silk veil, 2 = foreground silver ribbons. */
  role: number;
  /** Base z offset, multiplied by the scroll-driven spread. */
  depth: number;
  /** Per-layer shader phase, so the layers drift independently. */
  phase: number;
  width: number;
  height: number;
  opacity: number;
  additive: boolean;
}

/** Three depth layers sharing one geometry inside a single WebGLRenderer. */
const LAYERS: LayerConfig[] = [
  { role: 0, depth: -1.35, phase: 0.0, width: 1.32, height: 1.32, opacity: 1.0, additive: false },
  { role: 1, depth: -0.35, phase: 1.4, width: 1.16, height: 1.16, opacity: 0.85, additive: true },
  { role: 2, depth: 0.45, phase: 2.8, width: 1.08, height: 1.08, opacity: 0.95, additive: true },
];

interface FluidLayer {
  config: LayerConfig;
  material: THREE.ShaderMaterial;
  mesh: THREE.Mesh;
}

interface FluidState {
  geometry: THREE.PlaneGeometry;
  layers: FluidLayer[];
  pointerX: number;
  pointerY: number;
  targetX: number;
  targetY: number;
  velX: number;
  velY: number;
  strength: number;
  time: number;
  cameraY: number;
  aspect: number;
  interactive: boolean;
  detach: () => void;
}

/**
 * Builds the unified scroll- and cursor-responsive water & liquid-silk background.
 * Uses a single WebGLRenderer and shared geometry for laptop/mobile efficiency.
 */
export function createFluidEffect({
  params,
  interactive = true,
  quality = "high",
}: FluidEffectOptions): WebglEffect {
  let state: FluidState | null = null;

  const segments = quality === "low" ? 56 : 96;
  const configs = quality === "low" ? [LAYERS[0], LAYERS[2]] : LAYERS;

  return {
    init(ctx: WebglContext) {
      const geometry = new THREE.PlaneGeometry(1, 1, segments, segments);

      const layers: FluidLayer[] = configs.map((config) => {
        const material = new THREE.ShaderMaterial({
          vertexShader: fluidVertexShader,
          fragmentShader: fluidFragmentShader,
          transparent: config.additive,
          blending: config.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
          depthWrite: !config.additive,
          uniforms: {
            uTime: { value: 0 },
            uPointer: { value: new THREE.Vector2(0.5, 0.5) },
            uPointerVel: { value: new THREE.Vector2(0, 0) },
            uAspect: { value: 1 },
            uPointerStrength: { value: 0 },
            uAmplitude: { value: params.amplitude },
            uFrequency: { value: params.frequency },
            uIntricacy: { value: params.intricacy },
            uLayerPhase: { value: config.phase },
            uLayerIndex: { value: config.role },
            uOpacity: { value: config.opacity },
            uReflectivity: { value: params.reflectivity },
            uFlowAngle: { value: params.flowAngle },
            uEmeraldGlow: { value: params.emeraldGlow },
            uScrollProgress: { value: params.scrollProgress },
          },
        });

        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.z = config.depth;
        mesh.renderOrder = config.role;
        ctx.scene.add(mesh);

        return { config, material, mesh };
      });

      const onPointerMove = (event: PointerEvent) => {
        if (!state) return;
        const nextX = event.clientX / Math.max(window.innerWidth, 1);
        const nextY = 1 - event.clientY / Math.max(window.innerHeight, 1);
        state.velX = THREE.MathUtils.clamp((nextX - state.targetX) * 8.0, -0.35, 0.35);
        state.velY = THREE.MathUtils.clamp((nextY - state.targetY) * 8.0, -0.35, 0.35);
        state.targetX = nextX;
        state.targetY = nextY;
        state.strength = 1;
      };

      const onPointerDown = (event: PointerEvent) => {
        if (!state) return;
        state.targetX = event.clientX / Math.max(window.innerWidth, 1);
        state.targetY = 1 - event.clientY / Math.max(window.innerHeight, 1);
        state.strength = 1;
      };

      const detach = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerdown", onPointerDown);
      };

      if (interactive) {
        window.addEventListener("pointermove", onPointerMove, { passive: true });
        window.addEventListener("pointerdown", onPointerDown, { passive: true });
      }

      state = {
        geometry,
        layers,
        pointerX: 0.5,
        pointerY: 0.5,
        targetX: 0.5,
        targetY: 0.5,
        velX: 0,
        velY: 0,
        strength: 0,
        time: 0,
        cameraY: 0,
        aspect: 1,
        interactive,
        detach,
      };
    },

    onResize(ctx: WebglContext) {
      if (!state) return;
      state.aspect = ctx.size.width / Math.max(ctx.size.height, 1);
    },

    update(ctx: WebglContext, _elapsed: number, delta: number) {
      if (!state) return;
      const camera = ctx.camera;

      if (state.interactive) {
        state.pointerX = damp(state.pointerX, state.targetX, POINTER_FOLLOW, delta);
        state.pointerY = damp(state.pointerY, state.targetY, POINTER_FOLLOW, delta);
        state.velX = damp(state.velX, 0, VELOCITY_RELAX, delta);
        state.velY = damp(state.velY, 0, VELOCITY_RELAX, delta);
        state.strength *= Math.exp(-POINTER_RELAX * delta);
      } else {
        state.velX = 0;
        state.velY = 0;
        state.strength = 0;
      }

      state.cameraY = damp(state.cameraY, params.cameraY, CAMERA_FOLLOW, delta);
      camera.position.y = state.cameraY;

      state.time += delta * params.speed;

      const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;

      for (const layer of state.layers) {
        const z = layer.config.depth * params.spread;
        layer.mesh.position.z = z;

        const distance = camera.position.z - z;
        const visibleHeight = 2 * Math.tan(halfFov) * distance;
        const visibleWidth = visibleHeight * state.aspect;
        layer.mesh.scale.set(
          visibleWidth * layer.config.width * OVERSCAN,
          visibleHeight * layer.config.height * OVERSCAN,
          1,
        );

        const u = layer.material.uniforms;
        u.uTime.value = state.time;
        u.uPointer.value.set(state.pointerX, state.pointerY);
        u.uPointerVel.value.set(state.velX, state.velY);
        u.uAspect.value = state.aspect;
        u.uPointerStrength.value = state.strength;
        u.uAmplitude.value = params.amplitude;
        u.uFrequency.value = params.frequency;
        u.uIntricacy.value = params.intricacy;
        u.uReflectivity.value = params.reflectivity;
        u.uFlowAngle.value = params.flowAngle;
        u.uEmeraldGlow.value = params.emeraldGlow;
        u.uScrollProgress.value = params.scrollProgress;
      }
    },

    dispose(ctx: WebglContext) {
      if (!state) return;
      state.detach();
      for (const layer of state.layers) {
        ctx.scene.remove(layer.mesh);
        layer.material.dispose();
      }
      state.geometry.dispose();
      state = null;
    },
  };
}
