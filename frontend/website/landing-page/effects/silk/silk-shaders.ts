/**
 * GLSL for the interactive silk fabric.
 *
 * A single analytic height field drives both the vertex displacement and the
 * fragment normal (computed by finite differences), so the folds and the light
 * response stay perfectly in sync. The cursor pulls the fabric toward itself;
 * the pull strength is eased in JS, which gives the elastic recovery.
 */

const silkCommon = /* glsl */ `
uniform float uTime;
uniform vec2 uPointer;
uniform float uAspect;
uniform float uPointerStrength;

float silkHeight(vec2 uv) {
  float t = uTime;

  // Layered travelling waves — the flowing body of the fabric.
  float h = 0.0;
  h += sin(uv.x * 6.2831 * 1.10 + t * 0.42) * 0.055;
  h += sin(uv.y * 6.2831 * 1.45 - t * 0.33 + sin(uv.x * 6.2831 * 0.70 + t * 0.21) * 0.9) * 0.045;
  h += sin((uv.x + uv.y) * 6.2831 * 1.90 + t * 0.55) * 0.022;
  h += cos((uv.x - uv.y) * 6.2831 * 2.30 - t * 0.47) * 0.018;

  // Cursor interaction: a raised fold at the pointer plus a soft trailing swell.
  vec2 d = (uv - uPointer) * vec2(uAspect, 1.0);
  float dist = length(d);
  float pull = exp(-dist * dist * 5.5);
  float swell = exp(-pow(dist - 0.32, 2.0) * 16.0);
  h += (pull * 0.30 + swell * 0.05) * uPointerStrength;

  return h;
}
`;

export const silkVertexShader = /* glsl */ `
varying vec2 vUv;
varying float vHeight;

${silkCommon}

void main() {
  vUv = uv;
  float h = silkHeight(uv);
  vHeight = h;

  vec3 transformed = position;
  transformed.z += h;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
}
`;

export const silkFragmentShader = /* glsl */ `
varying vec2 vUv;
varying float vHeight;

${silkCommon}

void main() {
  // Reconstruct the surface normal from the height field.
  float e = 1.0 / 200.0;
  float h = silkHeight(vUv);
  float hx = silkHeight(vUv + vec2(e, 0.0));
  float hy = silkHeight(vUv + vec2(0.0, e));
  vec3 normal = normalize(vec3((h - hx) / e, (h - hy) / e, 1.0) * vec3(0.30, 0.30, 1.0));

  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 lightDir = normalize(vec3(0.30, 0.50, 0.80));
  vec3 halfDir = normalize(lightDir + viewDir);

  float diffuse = clamp(dot(normal, lightDir) * 0.5 + 0.5, 0.0, 1.0);
  float specular = pow(max(dot(normal, halfDir), 0.0), 48.0);
  float sheen = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 3.0);

  // Forest-green satin: deep-green shadows rising to a cool green highlight.
  vec3 baseHighlight = vec3(0.11, 0.26, 0.17);
  vec3 baseShadow = vec3(0.02, 0.06, 0.04);
  vec3 base = mix(baseShadow, baseHighlight, diffuse);

  vec3 color = base + specular * 0.26;
  color += sheen * 0.24 * vec3(0.64, 0.11, 0.11);

  // Melt the fabric into the dark page at its edges.
  float vertical = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
  vec3 pageDeep = vec3(0.090, 0.090, 0.090); /* #171717 charcoal black */
  color = mix(pageDeep, color, 0.38 + 0.62 * vertical);

  gl_FragColor = vec4(color, 1.0);
}
`;
