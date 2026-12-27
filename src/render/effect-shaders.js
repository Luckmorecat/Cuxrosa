"use strict";

/* The programs for effects in the air. The rules at the top of shaders.js hold here, too. Each program draws one family of
   shapes with the same five attributes as everything else, so all copies of a shape take one call, see fx.js:

     strip    a band between two points that faces the camera: trails, bolts, beacons, tethers
     slash    a crescent around the hero
     dome     a shield
     sprite   a disc that faces the camera: flames, smoke, sparks, rings, enemy shots
     portal   the swirl in the gate of the boss. The only one that is solid, unless it hides the hero

   The style is that of a cartoon: flat colours with hard edges, a dark rim where something has to stand out against sand and
   sky. No soft smoke. Colours come out multiplied with their opacity. `light` (iGlow.a) says how much of it only adds light,
   without covering what is behind it. */
const AIR_ATTRIBUTES = ["aSpot", "", "", "", ...INSTANCE];
const AIR_VERTEX = `
attribute vec4 aSpot, iM0, iM1, iM2, iTint, iGlow;
uniform mat4 uVP;
uniform vec3 uEye;
uniform vec2 uFog;
varying vec4 vA, vB; // main colour and opacity, bright colour and light
float clearAir(float d) { return 1.0 - clamp((d - uFog.x) * uFog.y, 0.0, 1.0); }
`;
const AIR_FRAGMENT = GLSL.head + `
uniform HP float uTime;
uniform sampler2D uNoise; // r soft, g billowing, b fine, a streaks along x
varying vec4 vA, vB;
float sat(float x) { return clamp(x, 0.0, 1.0); }
// 1 inside of an edge, 0 outside of it
float inside(float x, float edge, float soft) { return 1.0 - smoothstep(edge - soft, edge + soft, x); }
`;

/* iM0 = place, half size. iM1 = kind (a quarter more: its calm form), age from 0 to 1, seed, turned by. iM2 = the way it is stretched in metres, and how close
   to the ground it fades out (0: it does not) */
PROGRAMS.sprite = {
  attributes: AIR_ATTRIBUTES,
  vertex: AIR_VERTEX + GLSL.height + `
uniform vec3 uRight, uUp;
varying vec2 vC, vLit; // place on the disc from -1 to 1, the way to the light
varying vec4 vS;       // kind, age, seed, height above the ground
void main() {
  // A stretched one points where it flies, as the camera sees it
  vec2 way = vec2(dot(iM2.xyz, uRight), dot(iM2.xyz, uUp));
  float far = length(way);
  vec2 x = far > 0.001 ? way / far : vec2(cos(iM1.w), sin(iM1.w)), y = vec2(-x.y, x.x);
  vec2 q = x * aSpot.x * (iM0.w + far) + y * aSpot.y * iM0.w;
  vec3 w = iM0.xyz + uRight * q.x + uUp * q.y;
  float d = length(uEye - w), high = 1.0;
#ifdef VTF
  if (iM2.w > 0.0) high = (w.y - groundY(w.xz)) / iM2.w;
#endif
  gl_Position = uVP * vec4(w, 1.0);
  vC = aSpot.xy;
  vLit = vec2(dot(vec2(-0.45, 0.8), x), dot(vec2(-0.45, 0.8), y));
  vS = vec4(iM1.xyz, high);
  // Nothing may cover the whole picture right in front of the camera. What can hurt stays
  float near = iM1.x > 3.5 && iM1.x < 4.5 ? 1.0 : smoothstep(2.0, 8.0, d);
  vA = vec4(iTint.rgb * 2.0, iTint.a * near * clearAir(d));
  vB = iGlow;
}`,
  fragment: AIR_FRAGMENT + `
varying vec2 vC, vLit;
varying HP vec4 vS;
void main() {
  float k = vS.x, t = vS.y, r = length(vC), a = 0.0, calm = step(0.1, fract(k + 0.05) - 0.05), white = 1.0 - 0.6 * calm;
  vec3 c = vA.rgb;
  if (k < 0.5) {        // 0 glow: two flat discs of light
    a = inside(r, 0.96, 0.04) * 0.4 + inside(r, 0.64, 0.04) * 0.6;
  } else if (k < 1.5) { // 1 flame: a ball of fire that burns out from its middle
    float n = texture2D(uNoise, vC * 0.24 + vec2(vS.z, vS.z * 0.7 - uTime * 0.9)).g;
    float f = 1.0 - r + (n - 0.5) * 0.6 * smoothstep(0.1, 0.7, r) * inside(r, 0.92, 0.08), hole = smoothstep(0.55, 1.0, t) * 1.5 - 0.3;
    a = smoothstep(0.12, 0.16, f) * smoothstep(hole, hole + 0.06, r + (n - 0.5) * 0.6) * inside(t, 0.92, 0.08);
    c = mix(c * (0.38 + 0.3 * calm), c, smoothstep(0.23, 0.27, f));
    float amber = smoothstep(0.38, 0.42, f - t * 0.20); // between shell and core. As light as sand and grass, so the calm form has it too
    float fill = smoothstep(0.27, 0.31, f) * calm; // calm: only its shell is strong, inside it is as light as the ground
    c = mix(c, mix(vA.rgb, vec3(0.8), 0.45), fill);
    c = mix(c, vB.rgb * vec3(1.0, 0.70, 0.30), amber);
    c = mix(c, vB.rgb, smoothstep(0.54, 0.58, f - t * 0.40) * (1.0 - calm));
    a *= (1.0 - 0.15 * calm) * (1.0 - mix(0.6, 0.3, amber) * fill);
  } else if (k < 2.5) { // 2 star: a spark with four points
    vec2 q = abs(vC);
    float f = q.x * q.y * 9.0 + r * 0.9 + t * 0.2;
    a = inside(f, 0.78, 0.06);
    c = mix(c, vB.rgb, inside(f, 0.40, 0.05) * white);
  } else if (k < 3.5) { // 3 puff: a small cloud that wears away
    float n = texture2D(uNoise, vC * 0.34 + vS.zz).g, f = 1.0 - r - (1.0 - n) * (0.22 + t * 0.35) - t * t * 0.55;
    a = smoothstep(0.0, 0.04, f);
    c = mix(c * 0.62, c, smoothstep(0.07, 0.10, f));
    c = mix(c, vB.rgb, smoothstep(-0.03, 0.03, dot(vC, vLit) - 0.10 + n * 0.3) * smoothstep(0.07, 0.10, f) * white);
  } else if (k < 4.5) { // 4 enemy shot: dark rim, strong colour, white core. The same in every setting
    float pulse = 0.04 * sin(uTime * 16.0 + vS.z);
    a = inside(r, 0.95, 0.03);
    c = mix(vec3(0.16, 0.02, 0.08), c, inside(r, 0.76, 0.03));
    c = mix(c, vB.rgb, inside(r, 0.42 + pulse, 0.03));
  } else if (k < 5.5) { // 5 rays that spread and thin out
    float g = abs(fract(atan(vC.x, vC.y + 0.0001) * 1.5915 + vS.z) - 0.5) * 2.0, cut = 0.30 + r * 0.4 + t * 0.35;
    a = smoothstep(cut, cut + 0.10, g) * inside(r, 0.55 + 0.45 * t, 0.12) * smoothstep(0.10, 0.22, r) * (1.0 - t);
  } else if (k < 6.5) { // 6 ring that opens
    float R = 0.34 + 0.58 * t * (2.0 - t), w = 0.15 * (1.0 - t), d = abs(r - R);
    a = inside(d, w + 0.02, 0.02);
    c = mix(c, vB.rgb, inside(d, w * 0.5, 0.02) * white);
  } else if (k < 7.5) { // 7 chip: a splinter with two sides and a dark edge
    float f = abs(vC.x) + abs(vC.y) * 1.35;
    a = inside(f, 0.94, 0.04);
    c = mix(c * 0.34, mix(c * 0.85, vB.rgb, step(0.0, vC.x + vC.y * 0.4)), inside(f, 0.72, 0.04));
  } else {              // 8 plus: health
    vec2 q = abs(vC);
    float thin = min(q.x, q.y), far = max(q.x, q.y);
    a = inside(thin, 0.36, 0.05) * inside(far, 0.94, 0.05);
    c = mix(c, vB.rgb, inside(thin, 0.18, 0.05) * inside(far, 0.74, 0.05));
  }
  a *= vA.a * sat(vS.w);
  gl_FragColor = vec4(c * a, a * (1.0 - vB.a));
}`,
};

/* From A (t = 0) to B (t = 1). iM0 = A, half width there. iM1 = B, half width there. iM2 = kind (a quarter more: calm), age, seed, how far it jumps to
   the side in metres */
PROGRAMS.strip = {
  attributes: AIR_ATTRIBUTES,
  vertex: AIR_VERTEX + `
uniform float uPagePixel; // world units per pixel of the page at distance 1: the same width at every resolution
varying vec2 vC; // -1 to 1 across, 0 to 1 along
varying vec4 vS;
float jag(float i, float s) { return fract(sin(i * 12.9898 + s * 78.233) * 43758.5453) - 0.5; }
void main() {
  float t = aSpot.y;
  vec3 p = mix(iM0.xyz, iM1.xyz, t), dir = normalize(iM1.xyz - iM0.xyz + vec3(0.0, 0.0001, 0.0)), e = uEye - p;
  float d = length(e);
  vec3 side = normalize(cross(dir, e / d) + vec3(0.0001, 0.0, 0.0)), front = cross(side, dir);
  if (iM2.w > 0.0) { // both ends stay where they are, and the middle, where a branch may start
    float i = floor(t * 12.0 + 0.5), far = iM2.w * abs(sin(6.28318 * t));
    p += side * jag(i, iM2.z) * far + front * jag(i + 17.0, iM2.z) * far;
  }
  float wide = mix(iM0.w, iM1.w, t);
  if (iM2.x > 0.5 && iM2.x < 1.5) wide = max(wide, 4.0 * uPagePixel * d); // however far away it is, the core of a bolt takes some pixels
  p += side * aSpot.x * wide;
  gl_Position = uVP * vec4(p, 1.0);
  vC = aSpot.xy; vS = iM2;
  vA = vec4(iTint.rgb * 2.0, iTint.a * clearAir(d) * (iM2.x > 1.5 && iM2.x < 2.5 ? smoothstep(4.0, 13.0, d) : smoothstep(2.0, 8.0, d))); // a beacon is large
  vB = iGlow;
}`,
  fragment: AIR_FRAGMENT + `
varying vec2 vC;
varying vec4 vS;
void main() {
  float k = vS.x, x = abs(vC.x), t = vC.y, a = 0.0;
  vec3 c = vA.rgb;
  if (k < 0.5) {        // 0 trail: tongues that get thin towards the end
    float n = texture2D(uNoise, vec2(vC.x * 0.20 + vS.z, t * 0.5 - uTime * 1.7)).g;
    float f = (1.0 - x) * (1.0 - t * t) * 0.9 + (n - 0.6) * 0.7 * (0.2 + t);
    a = smoothstep(0.08, 0.12, f);
    c = mix(c, vB.rgb, smoothstep(0.40, 0.45, f) * 0.75);
  } else if (k < 1.5) { // 1 bolt: white core in a strong colour. Calm: thinner, and without white
    float calm = step(1.1, k), thin = (1.0 - vS.y * 0.6) * (1.0 - 0.45 * calm);
    a = inside(x, 0.94 * thin, 0.05) * (1.0 - 0.2 * calm);
    c = mix(c, mix(vB.rgb, mix(c, vB.rgb, 0.4), calm), inside(x, 0.46 * thin, 0.06));
  } else if (k < 2.5) { // 2 beacon: a column with streaks that rise
    float n = texture2D(uNoise, vec2(vC.x * 0.22 + vS.z, t * 1.5 - uTime * 0.32)).b;
    float core = inside(x, 0.34, 0.04), up = 1.0 - t;
    a = (0.34 * inside(x, 0.94, 0.05) + 0.30 * core + 0.36 * smoothstep(0.52, 0.56, n) * inside(x, 0.80, 0.05)) * up * (0.4 + 0.6 * up);
    c = mix(c, vB.rgb, core * 0.6);
  } else {              // 3 tether: a wave of energy
    float bend = 1.0 - vC.x * vC.x, d = abs(vC.x - sin(t * 34.0 - uTime * 9.0 + vS.z) * 0.5 * bend);
    a = max(inside(d, 0.22, 0.05), inside(x, 0.8, 0.1) * 0.25);
    c = mix(c, vB.rgb, inside(d, 0.10, 0.04));
  }
  a *= vA.a;
  gl_FragColor = vec4(c * a, a * (1.0 - vB.a));
}`,
};

/* iM0 = the middle, direction. iM1 = radius (that is how far it hits), age from 0 to 1, half its angle, how much it leans.
   iM2 = 1 or -1: which way it sweeps, 1 if it is calm, 1 if only its outer edge is there */
PROGRAMS.slash = {
  attributes: AIR_ATTRIBUTES,
  vertex: AIR_VERTEX + GLSL.height + `
varying vec2 vC; // 0 to 1 along the way of the blade, 0 inside to 1 outside
varying vec3 vAge; // its age, 1 if it is calm, 1 if only its edge is there
void main() {
  float at = aSpot.x - 0.5, ang = iM0.w + at * 2.0 * iM1.z * iM2.x;
  float r = iM1.x - min(0.46 * iM1.x, 2.2) * sin(3.14159 * aSpot.x) * (1.0 - aSpot.y); // a sheet of 5 m would hide what is below it
  vec3 w = iM0.xyz + vec3(sin(ang) * r, r * iM1.w * at * iM2.x, cos(ang) * r);
#ifdef VTF
  if (iM2.y < 0.5 || iM1.x < 9.0) w.y = max(w.y, groundY(w.xz) + 0.6); // it goes over a slope and not into it. Large calm ones do not: too much light
#endif
  gl_Position = uVP * vec4(w, 1.0);
  vC = aSpot.xy; vAge = vec3(iM1.y, iM2.y, iM2.z);
  vA = vec4(iTint.rgb * 2.0, iTint.a * clearAir(length(uEye - w)));
  vB = iGlow;
}`,
  fragment: AIR_FRAGMENT + `
varying vec2 vC;
varying vec3 vAge;
void main() {
  float t = vC.x, s = vC.y, age = vAge.x, head = min(age * 2.6, 1.0) * 1.04;
  float n = texture2D(uNoise, vec2(t * 0.55 - age * 0.6, s * 0.42)).a; // streaks along the way
  float behind = smoothstep(head - 1.15, head - 0.05, t) * inside(t, head - 0.01, 0.01);
  float f = behind * 1.45 + s * 0.55 - 0.90 + (n - 0.5) * 0.45 - max(age - 0.45, 0.0) * 1.7;
  float a = smoothstep(0.0, 0.04, f), lip = smoothstep(0.86, 0.89, s);
  vec3 c = mix(vA.rgb, vB.rgb, smoothstep(0.46, 0.50, f) * (1.0 - 0.8 * vAge.y));
  c = mix(c, vA.rgb * vec3(0.30, 0.38, 0.62), lip * (1.0 - vAge.z * step(s, 0.94))); // dark outside, else it would be lost on sand
  // Only the outer third covers what is behind it: the edge of a warning below the blade can be seen
  a *= vA.a * (0.40 + 0.60 * max(lip, smoothstep(0.58, 0.62, s) * smoothstep(0.16, 0.20, f))) * (1.0 - 0.5 * vAge.y * (1.0 - lip)) * (1.0 - vAge.z * (1.0 - smoothstep(0.70, 0.76, s)));
  gl_FragColor = vec4(c * a, a * (1.0 - vB.a));
}`,
};

/* iM0 = the middle, radius along x. iM1 = radius upwards, radius along z, hit from 1 to 0, how much of it is there. iM2 = the way
   to the place where it was hit, height of the ground (only for devices that cannot look it up) */
PROGRAMS.dome = {
  attributes: AIR_ATTRIBUTES,
  vertex: AIR_VERTEX + GLSL.height + `
varying vec3 vN, vE;
varying vec4 vD; // place on the ball, 1 towards the hit
varying vec3 vG; // height above the ground, hit, how much is there
void main() {
  vec3 size = vec3(iM0.w, iM1.x, iM1.y), w = iM0.xyz + aSpot.xyz * size, e = uEye - w;
  float d = length(e);
#ifdef VTF
  float ground = groundY(w.xz);
#else
  float ground = iM2.w;
#endif
  vN = aSpot.xyz / size;
  vE = e / d;
  vD = vec4(aSpot.xyz, dot(aSpot.xyz, normalize(iM2.xyz + vec3(0.0, 0.0001, 0.0))));
  vG = vec3(w.y - ground, iM1.zw);
  gl_Position = uVP * vec4(w, 1.0);
  vA = vec4(iTint.rgb * 2.0, iTint.a * clearAir(d));
  vB = iGlow;
}`,
  fragment: AIR_FRAGMENT + `
varying vec3 vN, vE, vG;
varying HP vec4 vD;
float edgeOfHexagon(HP vec2 p) { // 0 in its middle, 0.5 at its border
  HP vec2 size = vec2(1.0, 1.7320508);
  HP vec4 h = floor(vec4(p, p - vec2(0.5, 1.0)) / size.xyxy) + 0.5;
  HP vec4 q = vec4(p - h.xy * size, p - (h.zw + 0.5) * size);
  vec2 g = abs(dot(q.xy, q.xy) < dot(q.zw, q.zw) ? q.xy : q.zw);
  return max(dot(g, vec2(0.5, 0.8660254)), g.x);
}
void main() {
  float f = 1.0 - sat(dot(normalize(vN), normalize(vE)));
  HP vec2 p = vD.xz / (1.0 + abs(vD.y)) * 5.5; // so that hexagons stay regular
  float e = smoothstep(0.42, 0.45, edgeOfHexagon(p + vec2(uTime * 0.05, 0.0)));
  float band = smoothstep(0.80, 0.90, sin(vD.y * 5.0 - uTime * 2.2));
  float gone = 1.0 - vG.y, wave = vG.y * inside(abs(vD.w - 1.0 + 1.7 * gone), 0.16, 0.05); // runs over it from the place of the hit
  float rim = smoothstep(0.50, 0.56, f) * 0.5 + smoothstep(0.78, 0.82, f) * 0.5, foot = inside(abs(vG.x), 0.22, 0.05);
  float a = 0.10 + 0.34 * rim + e * (0.20 + 0.25 * band + 0.25 * rim) + wave * (0.30 + 0.5 * e) + foot * 0.6;
  float top = vG.z * 2.3 - 1.15; // it grows upwards, with a bright edge
  a = max(a, inside(abs(vD.y - top), 0.05, 0.02)) * vA.a * step(-0.05, vG.x) * step(vD.y, top + 0.05);
  a = sat(a);
  vec3 c = mix(vA.rgb, vB.rgb, sat(rim * 0.4 + e * 0.4 + wave + foot * 0.6));
  gl_FragColor = vec4(c * a, a * (1.0 - vB.a));
}`,
};

/* iM0 = the middle, half width. iM1 = half height, direction, how far it has opened */
PROGRAMS.portal = {
  attributes: AIR_ATTRIBUTES,
  vertex: AIR_VERTEX + `
attribute float iSolid;
varying vec2 vC;
varying vec3 vS; // how far it has opened, how clear the air is, how solid
void main() {
  vec3 w = iM0.xyz + vec3(cos(iM1.y) * aSpot.x * iM0.w, aSpot.y * iM1.x, -sin(iM1.y) * aSpot.x * iM0.w);
  gl_Position = uVP * vec4(w, 1.0);
  vC = aSpot.xy;
  vS = vec3(iM1.z, clearAir(length(uEye - w)), iSolid);
  vA = vec4(iTint.rgb * 2.0, 1.0);
  vB = iGlow;
}`,
  fragment: AIR_FRAGMENT + GLSL.grade + `
uniform vec3 uSky, uGlass;
varying vec2 vC;
varying vec3 vS;
void main() {
  float r = length(vC), g = atan(vC.y, vC.x + 0.0001) * 0.15915;
  float n = texture2D(uNoise, vec2(g * 2.0 + r * 0.9 - uTime * 0.10, r * 0.55 - uTime * 0.28)).g;
  float f = n * 0.75 + (1.0 - r) * 0.55 + vS.x * 0.18;
  vec3 c = mix(vec3(0.13, 0.02, 0.09), vA.rgb * 0.60, smoothstep(0.42, 0.45, f));
  c = mix(c, vA.rgb, smoothstep(0.60, 0.63, f));
  c = mix(c, vB.rgb, smoothstep(0.86, 0.89, f));
  float solid = vS.z * (1.0 - (1.0 - vS.z) / (1.0 - uGlass.z) * clamp(1.4 - 0.4 / gl_FragCoord.w, 0.0, 1.0)); // as in the shader of models
  gl_FragColor = vec4(grade(mix(uSky, c, vS.y)) * solid, solid);
}`,
};
