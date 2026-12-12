/**
 * Scroll-responsive states for the unified WebGL water & liquid-silk background.
 *
 * GSAP ScrollTrigger both scrubs `scrollProgress` continuously across the page
 * and tweens a single mutable `FluidParams` object between section phases.
 * The WebGL effect reads this object every frame with zero React re-renders.
 */
export interface FluidParams {
  /** Wave height — how pronounced the 3D displacement and silk folds are. */
  amplitude: number;
  /** Spatial frequency — how tightly the waves and ribbons are packed. */
  frequency: number;
  /** Flow speed — how fast the liquid surface advances horizontally. */
  speed: number;
  /** Fine-detail amount — caustic & silky fold intricacy. */
  intricacy: number;
  /** Silver-white specular & reflective water intensity. */
  reflectivity: number;
  /** Depth separation (Z-spread) between the water and silk layers. */
  spread: number;
  /** Vertical camera offset, revealing parallax depth on scroll. */
  cameraY: number;
  /** Flow tilt angle in radians, shifting wave direction per section. */
  flowAngle: number;
  /** Emerald undertone richness (0.6 - 1.35). */
  emeraldGlow: number;
  /** Continuous normalized page scroll [0..1] scrubbed by ScrollTrigger. */
  scrollProgress: number;
}

/** One fluid state per landing page section, in document order. */
export const FLUID_PHASES: Omit<FluidParams, "scrollProgress">[] = [
  // 0: Hero — luminous silver-white ribbons sweeping over deep emerald reflective water.
  {
    amplitude: 1.0,
    frequency: 1.0,
    speed: 0.72,
    intricacy: 0.35,
    reflectivity: 0.85,
    spread: 0.95,
    cameraY: 0.0,
    flowAngle: -0.08,
    emeraldGlow: 1.0,
  },
  // 1: Intro ("Why MAX" + "How it works") — matches reference composition: wide horizontal waves & shimmering lower reflections.
  {
    amplitude: 1.18,
    frequency: 1.06,
    speed: 0.85,
    intricacy: 0.48,
    reflectivity: 0.95,
    spread: 1.12,
    cameraY: 0.06,
    flowAngle: 0.04,
    emeraldGlow: 1.15,
  },
  // 2: Showcase / Productivity Universe — balanced wide flow supporting the workspace preview.
  {
    amplitude: 1.12,
    frequency: 1.08,
    speed: 0.8,
    intricacy: 0.5,
    reflectivity: 0.9,
    spread: 1.08,
    cameraY: 0.06,
    flowAngle: -0.05,
    emeraldGlow: 1.08,
  },
  // 3: Custom Workspaces — dynamic ribbon shift across the 5 profile identities.
  {
    amplitude: 1.32,
    frequency: 1.16,
    speed: 0.96,
    intricacy: 0.68,
    reflectivity: 1.02,
    spread: 1.28,
    cameraY: 0.09,
    flowAngle: 0.09,
    emeraldGlow: 1.18,
  },
  // 4: AI Coach — intricate caustic filaments & heightened emerald luminescence.
  {
    amplitude: 1.28,
    frequency: 1.34,
    speed: 0.95,
    intricacy: 1.05,
    reflectivity: 1.12,
    spread: 1.25,
    cameraY: 0.08,
    flowAngle: -0.1,
    emeraldGlow: 1.3,
  },
  // 5: Connected Features — deeper parallax separation, livelier silk folds & silver crests.
  {
    amplitude: 1.42,
    frequency: 1.18,
    speed: 1.05,
    intricacy: 0.72,
    reflectivity: 1.05,
    spread: 1.38,
    cameraY: 0.11,
    flowAngle: 0.12,
    emeraldGlow: 1.22,
  },
  // 6: Privacy — calmer, steadier horizon waves with deep forest-green depth.
  {
    amplitude: 0.92,
    frequency: 0.96,
    speed: 0.65,
    intricacy: 0.32,
    reflectivity: 0.78,
    spread: 0.9,
    cameraY: 0.04,
    flowAngle: 0.02,
    emeraldGlow: 0.92,
  },
  // 7: Final CTA — serene, elegant settling wave with soft silver sheen.
  {
    amplitude: 0.8,
    frequency: 0.9,
    speed: 0.52,
    intricacy: 0.25,
    reflectivity: 0.72,
    spread: 0.75,
    cameraY: 0.0,
    flowAngle: 0.0,
    emeraldGlow: 0.95,
  },
];

/** The state the fluid starts in, before any scrolling. */
export const FLUID_START: FluidParams = {
  ...FLUID_PHASES[0],
  scrollProgress: 0,
};
