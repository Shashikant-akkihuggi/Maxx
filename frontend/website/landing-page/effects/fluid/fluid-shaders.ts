/**
 * GLSL shaders for MAX's unified 3D water & silky liquid-fabric backdrop.
 *
 * Layer 0 renders the deep forest-green/charcoal water abyss with shimmering
 * lower-horizon specular reflections. Layers 1 and 2 (additive-blended) render
 * translucent emerald silk drapes and fine, luminous silver-white (#F5F3EF)
 * liquid-fabric crest filaments driven by a shared 3D height field.
 */

const fluidCommon = /* glsl */ `
uniform float uTime;
uniform vec2 uPointer;
uniform vec2 uPointerVel;
uniform float uAspect;
uniform float uPointerStrength;
uniform float uAmplitude;
uniform float uFrequency;
uniform float uIntricacy;
uniform float uLayerPhase;
uniform float uFlowAngle;
uniform float uScrollProgress;

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * noise2(p);
    p = m * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

// Shared 3D surface height field: horizontal swells + cross ripples + cursor wake.
float fluidHeight(vec2 uv) {
  float f = uFrequency * (1.0 + uLayerPhase * 0.08);
  float t = uTime + uLayerPhase * 1.25 + uScrollProgress * 2.2;

  vec2 p = rot2(uFlowAngle * 0.5) * (uv - 0.5) + 0.5;

  float h = 0.0;
  h += sin(p.x * 4.8 * f - t * 0.45 + sin(p.y * 3.0 - t * 0.2) * 0.65) * 0.068;
  h += sin(p.y * 5.8 * f + t * 0.28 + p.x * 1.8) * 0.048;
  h += cos((p.x * 1.3 - p.y * 0.85) * 5.2 * f - t * 0.52) * 0.026;

  float micro = sin(p.x * 16.0 * f - t * 0.95 + p.y * 5.5) *
                cos(p.y * 20.0 * f + t * 0.78);
  h += micro * 0.012 * (0.4 + uIntricacy * 0.7);

  h *= uAmplitude;

  // Interactive cursor disturbance: smooth swell + concentric ripple rings + drag wake.
  vec2 d = (uv - uPointer) * vec2(uAspect, 1.0);
  float dist = length(d);
  float centerPull = exp(-dist * dist * 13.0);
  float rippleRing = sin(dist * 38.0 - uTime * 7.5) * exp(-dist * 7.2);
  float wake = dot(d, uPointerVel) * exp(-dist * dist * 16.0) * 1.5;

  h += (centerPull * 0.085 + rippleRing * 0.032 + wake * 0.028) * uPointerStrength * max(uAmplitude, 0.75);

  return h;
}
`;

export const fluidVertexShader = /* glsl */ `
varying vec2 vUv;
varying float vHeight;

${fluidCommon}

void main() {
  vUv = uv;
  float h = fluidHeight(uv);
  vHeight = h;

  vec3 transformed = position;
  transformed.z += h;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
}
`;

export const fluidFragmentShader = /* glsl */ `
varying vec2 vUv;
varying float vHeight;

uniform float uLayerIndex;
uniform float uOpacity;
uniform float uReflectivity;
uniform float uEmeraldGlow;

${fluidCommon}

// Gossamer silk ribbon: razor-thin luminous crest + asymmetric trailing liquid drape.
vec2 silkRibbon(float dist, float coreWidth, float skirtWidth) {
  float core = exp(-(dist * dist) / (coreWidth * coreWidth));
  float up = max(dist, 0.0);
  float down = max(-dist, 0.0);
  float skirt = exp(-up / skirtWidth) * 0.75 + exp(-down / (skirtWidth * 1.9)) * 0.48;
  return vec2(core, skirt);
}

void main() {
  // 1. Reconstruct 3D surface normal from the height field.
  float e = 1.0 / 220.0;
  float h = fluidHeight(vUv);
  float hx = fluidHeight(vUv + vec2(e, 0.0));
  float hy = fluidHeight(vUv + vec2(0.0, e));
  vec3 normal = normalize(vec3((h - hx) / e, (h - hy) / e, 1.0) * vec3(0.42, 0.48, 1.0));

  // Cursor interaction in aspect-corrected space.
  vec2 ptrVec = (vUv - uPointer) * vec2(uAspect, 1.0);
  float ptrDist = length(ptrVec);
  float ptrInfluence = exp(-ptrDist * ptrDist * 14.0) * uPointerStrength;
  float ptrRipple = sin(ptrDist * 38.0 - uTime * 7.5) * exp(-ptrDist * 7.5) * uPointerStrength;

  // Aspect-corrected flow coordinates rotated smoothly by scroll angle.
  vec2 centered = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec2 flowPos = rot2(uFlowAngle + uScrollProgress * 0.28) * centered;
  flowPos += ptrVec * (-0.11 * ptrInfluence) + uPointerVel * (0.18 * exp(-ptrDist * 4.5) * uPointerStrength);
  flowPos.y += ptrRipple * 0.022;

  float t = uTime * 0.34 + uScrollProgress * 2.1;
  float warp = fbm(vec2(flowPos.x * 1.15 - t * 0.30, flowPos.y * 1.55 + t * 0.14));

  // Exact target palette.
  vec3 abyssGreen  = vec3(0.015, 0.036, 0.026); // deeper than #06110C for rich contrast
  vec3 forestBlack = vec3(0.024, 0.067, 0.047); // #06110C
  vec3 charcoal    = vec3(0.090, 0.090, 0.090); // #171717
  vec3 deepEmerald = vec3(0.032, 0.165, 0.105);
  vec3 midEmerald  = vec3(0.070, 0.345, 0.215);
  vec3 brightEm    = vec3(0.140, 0.520, 0.340);
  vec3 silverWhite = vec3(0.961, 0.953, 0.937); // #F5F3EF
  vec3 crimson     = vec3(0.639, 0.110, 0.106); // #A31C1B

  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 lightDir = normalize(vec3(0.24, 0.56, 0.79));
  vec3 halfDir = normalize(lightDir + viewDir);

  float specular = pow(max(dot(normal, halfDir), 0.0), 96.0);
  float fresnel = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 3.6);

  // =========================================================================
  // LAYER 0: Deep Charcoal-Forest Water Abyss + Crisp Lower Water Reflections
  // =========================================================================
  if (uLayerIndex < 0.5) {
    vec3 baseBg = mix(abyssGreen, forestBlack, 0.55 + 0.45 * warp);
    baseBg = mix(baseBg, charcoal * 0.55, smoothstep(0.35, 0.98, vUv.y) * 0.40);

    // Subtle dark-emerald pool toward the bottom & right edge.
    float lowerWater = smoothstep(0.36, 0.02, vUv.y + sin(uScrollProgress * 3.14159) * 0.05);
    float leftPool = smoothstep(0.72, 0.05, vUv.x);

    // Horizontal rippling water reflections (matching bottom-left of reference):
    // tight horizontal wavelets catching silver-white specular glints on black water.
    float waveSignal = sin(
      vUv.y * (86.0 + uIntricacy * 24.0) +
      sin(vUv.x * 14.0 - t * 1.4 + warp * 5.2) * 2.2 -
      t * 2.3 +
      ptrRipple * 5.5
    );
    float glintBand = pow(clamp(waveSignal * 0.5 + 0.5, 0.0, 1.0), 12.0);
    float secondaryBand = pow(clamp(sin(vUv.y * 44.0 + vUv.x * 6.0 - t * 1.5) * 0.5 + 0.5, 0.0, 1.0), 6.0);

    vec3 color = baseBg;
    color += deepEmerald * lowerWater * (0.35 + 0.35 * secondaryBand) * uEmeraldGlow;
    color += midEmerald * secondaryBand * lowerWater * 0.25 * uEmeraldGlow;

    // Concentrated silver-white water reflection streaks in lower-left pool + subtle 3D specular.
    float silverGlint = (glintBand * lowerWater * (0.30 + 0.85 * leftPool) * 0.72 + specular * 0.22) *
                        (0.65 + uReflectivity * 0.35);
    color += silverWhite * clamp(silverGlint, 0.0, 0.78);

    // Subtle cursor ripple glint on dark water.
    float cursorGlint = pow(max(ptrRipple, 0.0), 1.8) * 0.24;
    color += mix(midEmerald, silverWhite, 0.68) * cursorGlint;
    color += fresnel * crimson * 0.025 * uReflectivity;

    gl_FragColor = vec4(color, 1.0);
    return;
  }

  // =========================================================================
  // LAYER 1 (Additive): Mid-Depth Soft Emerald & Translucent Silk Drapery
  // =========================================================================
  if (uLayerIndex < 1.5) {
    float curveA = -0.15 + 0.11 * sin(flowPos.x * 1.75 - t * 0.80 + warp * 1.9)
                 + 0.04 * cos(flowPos.x * 3.1 + t * 0.45);
    float curveB = 0.28 + 0.13 * sin(flowPos.x * 1.30 + t * 0.55 - 0.7 + warp * 1.4)
                 - 0.09 * flowPos.x;

    vec2 rA = silkRibbon(flowPos.y - curveA, 0.016, 0.085);
    vec2 rB = silkRibbon(flowPos.y - curveB, 0.020, 0.095);

    // Fine silk fiber striations along the fold.
    float fiberA = pow(0.5 + 0.5 * sin((flowPos.y - curveA) * 115.0 + warp * 6.5 - t * 1.5), 2.2);
    float fiberB = pow(0.5 + 0.5 * sin((flowPos.y - curveB) * 105.0 + warp * 5.0 + t * 1.2), 2.2);

    float upperRightMask = smoothstep(-0.55, 0.55, flowPos.x + 0.15);
    float emField = (rA.y * (0.45 + 0.55 * fiberA) * 0.65 + rB.y * (0.45 + 0.55 * fiberB) * 0.55 * upperRightMask);

    vec3 color = deepEmerald * emField * 0.72 * uEmeraldGlow;
    color += midEmerald * (rA.x * 0.45 + rB.x * 0.35 * upperRightMask) * uEmeraldGlow;
    color += silverWhite * (rA.x * fiberA * 0.18 + rB.x * fiberB * 0.14 * upperRightMask) * uReflectivity;
    color += mix(midEmerald, silverWhite, 0.55) * pow(max(ptrRipple, 0.0), 2.2) * 0.14;

    color *= uOpacity;
    gl_FragColor = vec4(color, 1.0);
    return;
  }

  // =========================================================================
  // LAYER 2 (Additive): Foreground Luminous Silver-White & Emerald Silk Waves
  // =========================================================================
  // Upper-right sweeping ribbon curving gracefully under navbar & behind card top.
  float upperCurve = 0.29
    + 0.13 * sin(flowPos.x * 1.45 - t * 0.68 + 0.45 + warp * 1.15)
    - 0.10 * flowPos.x
    + 0.035 * sin(uScrollProgress * 4.0 + flowPos.x * 2.0);
  float upperFold = upperCurve + 0.042 * sin(flowPos.x * 2.4 + t * 0.50 + 1.1);

  // Lower-middle sweeping horizontal liquid-silk wave with braided dual strands.
  float lowerCurve1 = -0.15
    + 0.10 * sin(flowPos.x * 1.85 - t * 0.88 + warp * 1.45)
    + 0.028 * cos(flowPos.x * 3.8 - t * 1.1);
  float lowerCurve2 = -0.19
    + 0.12 * sin(flowPos.x * 1.55 - t * 0.74 + 1.10 + warp * 1.65)
    + 0.024 * sin(flowPos.x * 3.2 + t * 0.55);
  float lowerCurve3 = -0.12
    + 0.09 * sin(flowPos.x * 2.15 - t * 0.96 - 0.65 + warp * 1.30);

  vec2 ribUp1  = silkRibbon(flowPos.y - upperCurve,  0.0055, 0.055);
  vec2 ribUp2  = silkRibbon(flowPos.y - upperFold,   0.0045, 0.042);
  vec2 ribLow1 = silkRibbon(flowPos.y - lowerCurve1, 0.0052, 0.058);
  vec2 ribLow2 = silkRibbon(flowPos.y - lowerCurve2, 0.0068, 0.068);
  vec2 ribLow3 = silkRibbon(flowPos.y - lowerCurve3, 0.0042, 0.038);

  // Horizontal luminance modulation so waves brighten & taper organically.
  float maskUpper = smoothstep(-0.55, 0.55, flowPos.x + 0.20) * (0.62 + 0.38 * sin(flowPos.x * 2.6 - t));
  float maskLow1  = 0.60 + 0.40 * sin(flowPos.x * 3.0 - t * 1.05 + 0.5);
  float maskLow2  = 0.55 + 0.45 * cos(flowPos.x * 2.4 - t * 0.90);
  float maskLow3  = 0.50 + 0.50 * sin(flowPos.x * 3.6 - t * 1.25 + 1.7);

  // Gossamer woven silk threads inside the ribbon skirts.
  float weaveUp  = pow(0.5 + 0.5 * sin((flowPos.y - upperCurve)  * 130.0 + warp * 6.0 + t * 1.1), 2.4);
  float weaveLow = pow(0.5 + 0.5 * sin((flowPos.y - lowerCurve1) * 140.0 + warp * 6.5 - t * 1.3), 2.4);

  // Fine silver-white (#F5F3EF) crest filaments.
  float silverFilaments =
    ribUp1.x  * (0.65 + 0.55 * maskUpper) +
    ribUp2.x  * 0.48 * maskUpper +
    ribLow1.x * 0.88 * maskLow1 +
    ribLow2.x * 0.62 * maskLow2 +
    ribLow3.x * 0.44 * maskLow3;

  // Translucent misty silk veil immediately flanking the bright crest.
  float silkVeil =
    ribUp1.y  * 0.34 * maskUpper * (0.45 + 0.55 * weaveUp) +
    ribLow1.y * 0.36 * maskLow1 * (0.45 + 0.55 * weaveLow) +
    ribLow2.y * 0.32 * maskLow2;

  // Deep emerald glow hugging the underside & lower-right curves.
  float emeraldGlow =
    (ribUp1.y * 0.45 * maskUpper + ribLow1.y * 0.72 + ribLow2.y * 0.78 + ribLow3.y * 0.40) *
    (0.75 + 0.25 * warp) * uEmeraldGlow;

  // Calm center-left text zone so white headings stay crisp and legible.
  float centerTextCalm = 1.0 - 0.42 * exp(-pow((vUv.x - 0.28) * 2.6, 2.0) - pow((vUv.y - 0.56) * 3.0, 2.0));

  vec3 color = deepEmerald * emeraldGlow * 0.62;
  color += midEmerald * emeraldGlow * 0.55;
  color += brightEm * (ribLow1.x * 0.26 + ribLow2.x * 0.24 + ribUp1.x * 0.18) * uEmeraldGlow;

  // Silver-white crests & soft silk sheen, soft-clamped so highlights never blow out.
  float silverAmt = (silverFilaments * 0.92 + silkVeil * 0.24 + specular * 0.26) * (0.65 + uReflectivity * 0.35);
  color += silverWhite * (silverAmt / (1.0 + silverAmt * 0.35));

  // Cursor interaction: subtle shimmering caustic ring + local ribbon brightening.
  float cursorShimmer = pow(max(ptrRipple, 0.0), 2.4) * 0.26 + ptrInfluence * 0.08;
  color += mix(brightEm, silverWhite, 0.78) * cursorShimmer;

  // Restrained crimson grazing glint on outer normals.
  color += crimson * fresnel * 0.04 * uReflectivity;

  color *= uOpacity * centerTextCalm;
  // Soft shoulder roll-off to preserve dark contrast behind UI.
  color = color / (1.0 + color * 0.28);

  gl_FragColor = vec4(color, 1.0);
}
`;
