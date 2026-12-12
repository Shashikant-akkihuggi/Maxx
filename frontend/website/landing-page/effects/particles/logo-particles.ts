/**
 * Controlled, deterministic particle sampler and renderer for the MAX brand lockup:
 * 1) Reconstructs the official `assets/branding/max-logo.png` symbol with true
 *    pixel positions, proportions, and gradient colors via controlled inward convergence.
 * 2) Samples each letter ("M", "A", "X") using the approved landing wordmark typography
 *    for sequential inward assembly without explosion, jitter, or post-settle drift.
 */

let heroEntranceCompletedInSpa = false;

/** Returns true once the landing entrance has completed in the current SPA session. */
export function hasLandingEntranceCompleted(): boolean {
  return heroEntranceCompletedInSpa;
}

/** Marks the landing entrance complete for the rest of the current SPA session. */
export function markLandingEntranceCompleted(): void {
  heroEntranceCompletedInSpa = true;
}

export interface ControlledParticle {
  /** Controlled start coordinates around target (canvas pixel space) */
  sx: number;
  sy: number;
  /** Gentle laminar control point between start and target (same side, subtle curve) */
  cx: number;
  cy: number;
  /** Exact assembled target coordinates (canvas pixel space) */
  tx: number;
  ty: number;
  /** True sampled pixel color */
  r: number;
  g: number;
  b: number;
  alpha: number;
  /** Visual dot radius in CSS pixels */
  size: number;
  /** Controlled stagger [0..0.16] */
  delay: number;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothStep(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

export interface SampleSymbolParticlesOptions {
  image: HTMLImageElement;
  symbolWidth: number;
  symbolHeight: number;
  offsetX: number;
  offsetY: number;
  maxParticles: number;
}

/**
 * Samples pixel coordinates and authentic colors from `assets/branding/max-logo.png`.
 * Start positions form a restrained ring around the symbol center so every particle
 * moves strictly inward into its target position without chaotic outward burst.
 */
export function sampleSymbolParticles({
  image,
  symbolWidth,
  symbolHeight,
  offsetX,
  offsetY,
  maxParticles,
}: SampleSymbolParticlesOptions): ControlledParticle[] | null {
  try {
    const grid = Math.max(64, Math.min(120, Math.round(Math.max(symbolWidth, symbolHeight))));
    const offscreen = document.createElement("canvas");
    offscreen.width = grid;
    offscreen.height = grid;
    const ctx = offscreen.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    ctx.clearRect(0, 0, grid, grid);
    ctx.drawImage(image, 0, 0, grid, grid);

    const { data } = ctx.getImageData(0, 0, grid, grid);
    const hits: Array<{
      x: number;
      y: number;
      r: number;
      g: number;
      b: number;
      a: number;
    }> = [];

    const scaleX = symbolWidth / grid;
    const scaleY = symbolHeight / grid;
    const step = grid >= 88 ? 2 : 1;

    for (let py = 0; py < grid; py += step) {
      for (let px = 0; px < grid; px += step) {
        const idx = (py * grid + px) * 4;
        const alphaByte = data[idx + 3];
        if (alphaByte < 40) continue;
        hits.push({
          x: (px + 0.5) * scaleX,
          y: (py + 0.5) * scaleY,
          r: data[idx],
          g: data[idx + 1],
          b: data[idx + 2],
          a: alphaByte / 255,
        });
      }
    }

    if (hits.length === 0) return null;

    const rand = mulberry32(20261212);
    const skipRatio = hits.length > maxParticles ? hits.length / maxParticles : 1;
    const centerX = offsetX + symbolWidth / 2;
    const centerY = offsetY + symbolHeight / 2;
    const haloScale = Math.min(symbolWidth, symbolHeight) * 0.45;
    const particles: ControlledParticle[] = [];

    for (let cursor = 0; cursor < hits.length; cursor += skipRatio) {
      const hit = hits[Math.min(hits.length - 1, Math.floor(cursor))];
      const tx = offsetX + hit.x;
      const ty = offsetY + hit.y;

      const relX = tx - centerX;
      const relY = ty - centerY;
      const radial = Math.hypot(relX, relY);
      const angle =
        radial > 0.5 ? Math.atan2(relY, relX) : rand() * Math.PI * 2;

      // Restrained halo offset outward from the pixel's own sector -> pure inward drift
      const startGap = haloScale * (0.55 + rand() * 0.55);
      const sectorOffset = (rand() - 0.5) * 0.28;
      const sx = tx + Math.cos(angle + sectorOffset) * startGap;
      const sy = ty + Math.sin(angle + sectorOffset) * startGap;

      // Cohesive gentle clockwise tangent curve mid-flight (zero erratic reversals)
      const midAngle = angle + 0.14;
      const cx = (sx + tx) * 0.5 + Math.cos(midAngle + Math.PI / 2) * (startGap * 0.14);
      const cy = (sy + ty) * 0.5 + Math.sin(midAngle + Math.PI / 2) * (startGap * 0.14);

      particles.push({
        sx,
        sy,
        cx,
        cy,
        tx,
        ty,
        r: hit.r,
        g: hit.g,
        b: hit.b,
        alpha: hit.a,
        size: symbolWidth >= 96 ? 1.45 + rand() * 0.55 : 1.2 + rand() * 0.45,
        delay: Math.min(0.15, (radial / (haloScale + 1)) * 0.08 + rand() * 0.07),
      });
    }

    return particles;
  } catch {
    return null;
  }
}

export interface SampleLetterParticlesOptions {
  letter: string;
  fontCss: string;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  maxParticles: number;
  seedOffset: number;
}

/**
 * Samples pixel coordinates for one wordmark letter ("M", "A", or "X") using
 * the approved MAX brand typography in `#F5F3EF`. Starts tightly within a
 * gentle surrounding perimeter and converges inward cleanly into sharp letterforms.
 */
export function sampleLetterParticles({
  letter,
  fontCss,
  width,
  height,
  offsetX,
  offsetY,
  maxParticles,
  seedOffset,
}: SampleLetterParticlesOptions): ControlledParticle[] | null {
  try {
    const w = Math.max(20, Math.ceil(width));
    const h = Math.max(20, Math.ceil(height));
    const offscreen = document.createElement("canvas");
    offscreen.width = w;
    offscreen.height = h;
    const ctx = offscreen.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    ctx.clearRect(0, 0, w, h);
    ctx.font = fontCss;
    ctx.fillStyle = "#F5F3EF";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";

    const metrics = ctx.measureText(letter);
    const ascent = metrics.actualBoundingBoxAscent || h * 0.72;
    const descent = metrics.actualBoundingBoxDescent || 0;
    const baselineY = (h + ascent - descent) / 2;

    ctx.fillText(letter, w / 2, baselineY);

    const { data } = ctx.getImageData(0, 0, w, h);
    const hits: Array<{ x: number; y: number; a: number }> = [];
    const step = h >= 44 ? 2 : 1;

    for (let py = 0; py < h; py += step) {
      for (let px = 0; px < w; px += step) {
        const a = data[(py * w + px) * 4 + 3];
        if (a < 55) continue;
        hits.push({ x: px + 0.5, y: py + 0.5, a: a / 255 });
      }
    }

    if (hits.length === 0) return null;

    const rand = mulberry32(20260000 + seedOffset);
    const skipRatio = hits.length > maxParticles ? hits.length / maxParticles : 1;
    const cxLocal = offsetX + w / 2;
    const cyLocal = offsetY + h / 2;
    const maxSpread = Math.min(34, Math.max(18, h * 0.52));
    const particles: ControlledParticle[] = [];

    for (let cursor = 0; cursor < hits.length; cursor += skipRatio) {
      const hit = hits[Math.min(hits.length - 1, Math.floor(cursor))];
      const tx = offsetX + hit.x;
      const ty = offsetY + hit.y;

      const relX = tx - cxLocal;
      const relY = ty - cyLocal;
      const radial = Math.hypot(relX, relY);
      const angle = radial > 0.5 ? Math.atan2(relY, relX) : rand() * Math.PI * 2;

      const startGap = maxSpread * (0.45 + rand() * 0.55);
      const sectorOffset = (rand() - 0.5) * 0.24;
      const sx = tx + Math.cos(angle + sectorOffset) * startGap;
      const sy = ty + Math.sin(angle + sectorOffset) * startGap;

      const cx = (sx + tx) * 0.5 + (rand() - 0.5) * 3;
      const cy = (sy + ty) * 0.5 + (rand() - 0.5) * 3;

      particles.push({
        sx,
        sy,
        cx,
        cy,
        tx,
        ty,
        r: 245,
        g: 243,
        b: 239,
        alpha: hit.a,
        size: h >= 44 ? 1.25 + rand() * 0.4 : 1.05 + rand() * 0.35,
        delay: Math.min(0.16, rand() * 0.16),
      });
    }

    return particles;
  } catch {
    return null;
  }
}

export interface ParticleGroupDraw {
  particles: readonly ControlledParticle[];
  /** Group timeline progress [0..1] */
  progress: number;
  /** Group opacity [0..1] */
  alpha: number;
  /** Optional subtle silver-to-color transition start (true for symbol, false for silver letters) */
  tintTransition: boolean;
}

/**
 * Renders one or more active particle groups cleanly in a single canvas pass.
 * When `progress >= 1`, particles sit strictly at exact `(tx, ty)` with zero jitter.
 */
export function renderControlledParticleGroups(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  groups: readonly ParticleGroupDraw[],
): void {
  ctx.clearRect(0, 0, width, height);

  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    const group = groups[gIdx];
    if (group.alpha <= 0.01) continue;

    const { particles, progress, alpha: groupAlpha, tintTransition } = group;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const span = 1 - p.delay;
      const local = span > 0 ? (progress - p.delay) / span : progress;
      const t = smoothStep(local);

      const oneMinus = 1 - t;
      const w0 = oneMinus * oneMinus;
      const w1 = 2 * oneMinus * t;
      const w2 = t * t;

      const x = w0 * p.sx + w1 * p.cx + w2 * p.tx;
      const y = w0 * p.sy + w1 * p.cy + w2 * p.ty;

      const colorMix = tintTransition
        ? Math.min(1, Math.max(0, (t - 0.15) / 0.65))
        : 1;
      const r = Math.round(245 * (1 - colorMix) + p.r * colorMix);
      const g = Math.round(243 * (1 - colorMix) + p.g * colorMix);
      const b = Math.round(239 * (1 - colorMix) + p.b * colorMix);
      const a = p.alpha * groupAlpha * (0.45 + 0.55 * t);

      ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
