"use strict";

/* The programs that run on the graphics card (GLSL, WebGL 1). engine.js compiles them.

   Rules for everything in here:
   - No `discard` and no testing of alpha: both switch off what saves phones the hidden pixels. Soft edges are blended.
   - Fragment shaders count in mediump. Places in the world, time and hashes need HP, 16 bits are too coarse for them.
   - A uniform that both stages use must have the same precision in both, else the program does not link.
   - Colours stay as they are written in the content files, without gamma: the bands were chosen by eye that way.

   Three switches (#define) make the difference between the graphics settings, see looks.js:
     FANCY   rim light, glints, blades of grass     GRADE   richer colours and darker corners     CLOUDS   clouds
   What warns of danger looks the same with and without them. */

/* What an instance is: one copy of a mesh, or one mark on the ground. Always these six attributes, so that a single stream
   of memory serves everything, see put() and send() in engine.js.
     iM0 iM1 iM2   the rows of its matrix      iTint   rgb = colour / 2, a = flash      iGlow   rgb = glow, a = glow of the outline
     iSolid        how solid it is as a whole, see sight.js */
const INSTANCE = ["iM0", "iM1", "iM2", "iTint", "iGlow", "iSolid"];

const HAZE = 0.02; // sine of the angle above the horizon at which the sky begins to get darker. Clouds are higher
const GLOW = 0.86; // cosine of the angle from the sun at which its glow ends
const FULL = 1.001; // for what goes up to 1 at the corners: between two that have a 1 there is not always a 1

const GLSL = {
  head: `
precision mediump float;
#ifdef GL_FRAGMENT_PRECISION_HIGH
#define HP highp
#else
#define HP mediump
#endif
`,

  /* Three flat bands of light (dark side, middle, sunny side) and a soft light from the sky and the ground. `soft`: how wide
     the change from one to the next is. */
  light: `
uniform vec3 uSun, uLight, uShade, uSkyLight, uGroundLight, uSky;
vec3 toon(vec3 base, vec3 n, float soft) {
  float h = dot(n, uSun) * 0.5 + 0.5;
  float b = smoothstep(0.46 - soft, 0.46 + soft, h) * 0.6 + smoothstep(0.78 - soft, 0.78 + soft, h) * 0.4;
  return base * (mix(uShade, uLight, b) + mix(uGroundLight, uSkyLight, n.y * 0.5 + 0.5));
}
`,

  // Colours and dark corners in every material: cheaper than drawing the finished picture once more
  grade: `
#ifdef GRADE
uniform vec4 uGrade; // saturation, contrast, darkness of the corners, 1 / height in pixels
uniform vec2 uHalf;  // half the size in pixels
vec3 grade(vec3 c) {
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, uGrade.x);
  c = (c - 0.5) * uGrade.y + 0.5;
  vec2 q = (gl_FragCoord.xy - uHalf) * uGrade.w;
  return c * (1.0 - uGrade.z * dot(q, q));
}
#else
#define grade(c) (c)
#endif
`,

  /* The height of the ground as it is drawn, out of a texture with one texel per corner of the grid. It splits the squares
     into the same triangles as groundMesh() in terrain.js, so a mark lies exactly on the ground. */
  height: `
#ifdef VTF
uniform highp sampler2D uHeight;
uniform vec3 uGrid;   // squares per side, their size, half the whole width
uniform vec2 uHeights; // lowest, highest - lowest
float hAt(vec2 c) {
  vec4 t = texture2D(uHeight, (c + 0.5) / (uGrid.x + 1.0));
  return (t.r * 65280.0 + t.g * 255.0) / 65535.0 * uHeights.y + uHeights.x;
}
float groundY(vec2 xz) {
  vec2 g = clamp((xz + uGrid.z) / uGrid.y, 0.0, uGrid.x - 0.001), c = floor(g), f = g - c;
  float a = hAt(c), d = hAt(c + 1.0);
  float b = f.y > f.x ? hAt(c + vec2(0.0, 1.0)) : hAt(c + vec2(1.0, 0.0));
  return f.y > f.x ? a + (b - a) * f.y + (d - b) * f.x : a + (b - a) * f.x + (d - b) * f.y;
}
#else
// No textures here (about 1 device in 2500): a mark is flat, but it leans like the ground, see putMark()
float groundY(vec2 xz) {
  float a = floor(iM2.z / 4096.0), b = iM2.z - a * 4096.0;
  return iM2.w + 0.09 + dot(xz - iM0.xy, vec2(a, b) / 1024.0 - 2.0);
}
#endif
`,
};

const PROGRAMS = {
  /* ---------- Models ----------
     The body, and right after it in the same call its outline: the same mesh, blown up a little and inside out, so that only
     its far side shows, see outlineOf(). aHull is the way along which a corner of it moves, made by MeshBuilder.bake(). */
  model: {
    attributes: ["aPos", "aNorm", "aHull", "aCol", ...INSTANCE],
    vertex: `
attribute vec3 aPos;
attribute vec4 aNorm, aHull, aCol; // w: gloss (-1: this is the outline), width of the line, glow of its own
attribute vec4 iM0, iM1, iM2, iTint, iGlow;
attribute float iSolid;
uniform mat4 uVP;
uniform vec3 uEye;
uniform vec4 uLine; // width in the world, least and most width in pixels, world units per pixel at distance 1
uniform vec2 uFog;  // where it starts, 1 / length
uniform vec3 uGlass; // foes near the camera: metres from which on they are solid, how fast that ends, how solid they are at least
uniform vec2 uInk;  // the same for dark outlines: they get thinner and lighter before they end, else they would pop up
uniform vec2 uSeeThrough; // 0: solid, 1: like glass, 2: and the outline is only there as far as the body is like glass. y: 1 for foes, the camera counts, too
varying vec3 vN, vV, vGlow;
varying vec4 vCol; // a: how solid
varying vec4 vMat; // gloss (-1: outline), glow of its own, fog, flash
void main() {
  vec4 p = vec4(aPos, 1.0);
  vec3 w = vec3(dot(iM0, p), dot(iM1, p), dot(iM2, p));
  vec4 clip = uVP * vec4(w, 1.0);
  float dist = length(uEye - w);
  vec3 base = aCol.rgb * iTint.rgb * 2.0;
  vV = (uEye - w) / dist;
  vN = vec3(dot(iM0.xyz, aNorm.xyz), dot(iM1.xyz, aNorm.xyz), dot(iM2.xyz, aNorm.xyz));
  vMat = vec4(aNorm.w, aCol.a, clamp((dist - uFog.x) * uFog.y, 0.0, ${FULL}), iTint.a);
  vGlow = iGlow.rgb;
  float solid = min(iSolid, clamp(1.0 - (uGlass.x - clip.w) * uGlass.y * uSeeThrough.y, uGlass.z, 1.0));
  vCol = vec4(base, uSeeThrough.x > 0.5 ? solid : 1.0);
  // The camera can be inside a pillar while he runs away behind it. Of scenery like glass nothing is left right in front of it
  float gone = (1.0 - uSeeThrough.y) * (1.0 - solid) / (1.0 - uGlass.z) * clamp(1.4 - clip.w * 0.4, 0.0, 1.0);
  if (aNorm.w < -0.5) {
    vec3 m = vec3(dot(iM0.xyz, aHull.xyz), dot(iM1.xyz, aHull.xyz), dot(iM2.xyz, aHull.xyz));
    float s = length(vec3(iM0.y, iM1.y, iM2.y)); // the size of the instance must not change the width
    float px = uLine.w * clip.w, far = clamp((dist - uInk.x) * uInk.y, 0.0, 1.0);
    float a = clamp(uLine.x, uLine.y * px, uLine.z * px) * aHull.w * (1.0 + 0.7 * iGlow.a) * (1.0 - far * (1.0 - iGlow.a));
    float says = step(0.01, iGlow.a); // such an outline must stay as it is
    float there = uSeeThrough.x > 1.5 ? max(1.0 - solid, says) : 1.0;
    a *= there; // one that is too faint to be seen must not hide anything either
    clip += uVP * vec4(m * (2.0 * a / s), 0.0);
    vec3 ink = mix(base * 0.16 + vec3(0.02, 0.02, 0.05), base * 0.6, far);
    vCol = vec4(mix(ink, iGlow.rgb, iGlow.a), max(says, mix(0.45, 1.0, vCol.a) * (uSeeThrough.y > 0.5 ? 1.0 : min(1.0, there * 1.4)))); // dark ones fade a little, too, or a crowd at the camera is a tangle of lines
  }
  vCol.a *= 1.0 - gone;
  gl_Position = clip;
}`,
    fragment: GLSL.head + GLSL.light + GLSL.grade + `
uniform vec3 uRim;
varying vec3 vN, vV, vGlow;
varying vec4 vCol, vMat;
void main() {
  vec3 c = vCol.rgb;
  if (vMat.x > -0.5) {
    vec3 n = normalize(vN);
    c = toon(vCol.rgb, n, 0.02);
#ifdef FANCY
    vec3 v = normalize(vV);
    float up = n.y * 0.5 + 0.5, f = 1.0 - max(dot(n, v), 0.0);
    c += uRim * smoothstep(0.60, 0.68, f) * up * up;
    c += vGlow * smoothstep(0.55, 0.85, f) * 0.45;
    c += uLight * vMat.x * smoothstep(0.955, 0.970, dot(n, normalize(v + uSun)));
#endif
    c = mix(c, vCol.rgb * 1.15, vMat.y);
    c += vGlow * (0.08 + 0.5 * vMat.y);
    c = mix(c, vec3(1.0), vMat.w); // a hit makes the body white, the dark line stays
  }
  c = mix(uSky, c, max(1.0 - vMat.z, 0.0)); // as on the ground
  float solid = min(vCol.a * ${FULL}, 1.0); // solid foes may be blended together with one like glass, see drawGlass()
  gl_FragColor = vec4(grade(c) * solid, solid);
}`,
  },

  /* ---------- The ground ---------- */
  terrain: {
    attributes: ["aPos", "aNorm", "", "aCol"], // the same slots as a model
    vertex: `
attribute vec3 aPos;
attribute vec4 aNorm, aCol; // w: how much rock, how much path
uniform mat4 uVP;
uniform vec3 uEye;
uniform vec2 uFog;
uniform mediump vec2 uGround; // strength of the patches, of the blades of grass
varying vec4 vN;     // w: how strong the patches
varying vec3 vCol;
varying vec4 vWhat;  // how much path, rock, fog, how strong the blades of grass
varying vec4 vWhere; // the place, and the same bent by slow waves
void main() {
  gl_Position = uVP * vec4(aPos, 1.0);
  float d = length(uEye - aPos);
  // A trodden path gets the light of flatter ground: the bluish shade of a slope looks like dirt on it
  vN.xyz = aNorm.xyz + vec3(0.0, min(aCol.a * 2.0, 1.0), 0.0); vCol = aCol.rgb;
  vN.w = 1.0 - 0.65 * smoothstep(20.0, 45.0, d); // from afar the patches would look like rows of ovals
  // Beyond 34 m a blade is less than a pixel and would flicker
  vWhat = vec4(aCol.a, aNorm.w, clamp((d - uFog.x) * uFog.y, 0.0, ${FULL}), uGround.y * (1.0 - smoothstep(20.0, 34.0, d)) * (1.0 - aCol.a) * (1.0 - aNorm.w));
  // Waves much longer than a square of the ground: here they cost nothing for the pixels
  vec2 p = aPos.xz;
  vWhere = vec4(p, p + vec2(sin(p.y * 0.31), sin(p.x * 0.27)) * 2.2 + vec2(sin(p.y * 0.083 + p.x * 0.041), sin(p.x * 0.097 - p.y * 0.033)) * 4.5);
}`,
    fragment: GLSL.head + GLSL.light + GLSL.grade + `
varying vec4 vN, vWhat;
varying vec3 vCol;
varying HP vec4 vWhere;
uniform vec3 uPath, uPathEdge, uRock;
uniform mediump vec2 uGround;
void main() {
  // Two waves that cross: soft patches as in a cartoon, without a texture
  float blot = sin(vWhere.z * 0.52) * sin(vWhere.w * 0.47) * uGround.x;
  vec3 c = vCol * (1.0 + (0.06 * smoothstep(0.52, 0.58, -blot) - 0.07 * smoothstep(0.10, 0.16, blot)) * vN.w);
#ifdef FANCY
  // One blade per square, each somewhere else in it. A third of them is missing
  HP vec2 g = vWhere.xy * 0.75, id = floor(g);
  HP vec3 h = fract(id.xyx * vec3(0.1031, 0.1030, 0.0973));
  h += dot(h, h.yzx + 33.33);
  h = fract((h.xxy + h.yzz) * h.zyx);
  vec2 t = g - id - 0.5 + (h.xy - 0.5) * vec2(0.7, 0.5);
  float blade = step(abs(t.x), 0.035 + 0.05 * t.y) * step(abs(t.y), 0.20) * step(0.35, h.z) * smoothstep(0.1, 0.4, blot);
  c *= 1.0 - vWhat.w * blade;
#endif
  float m = vWhat.x + blot * 0.10;
  c = mix(c, uPathEdge, smoothstep(0.41, 0.43, m));
  c = mix(c, uPath * (1.0 - 0.035 * smoothstep(0.1, 0.16, blot)), smoothstep(0.51, 0.53, m));
  c = mix(c, uRock, smoothstep(0.46, 0.52, vWhat.y + blot * 0.08));
  // Softer bands than on models: a hard edge would show the squares that the hills are made of
  c = toon(c, normalize(vN.xyz), 0.10);
  gl_FragColor = vec4(grade(mix(uSky, c, max(1.0 - vWhat.z, 0.0))), 1.0); // this way round, full fog is the colour of the sky to the last bit
}`,
  },

  /* ---------- The sky ----------
     One triangle over the whole picture, behind everything. Up to HAZE it has the colour of the fog and nothing else, see isLostInFog() */
  sky: {
    attributes: ["aPos"],
    vertex: `
attribute vec2 aPos;
uniform vec3 uRayX, uRayY, uRayZ;
varying vec3 vDir;
void main() { vDir = uRayZ + uRayX * aPos.x + uRayY * aPos.y; gl_Position = vec4(aPos, 1.0, 1.0); }`,
    fragment: GLSL.head + GLSL.grade + `
varying vec3 vDir;
uniform vec3 uSky, uSkyTop, uSunColor, uSun, uCloudColor;
uniform HP float uTime;
void main() {
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.0);
  vec3 c = mix(uSky, uSkyTop, smoothstep(${HAZE}, 0.62, y));
  float s = dot(d, uSun);
  c = mix(c, mix(c, uSunColor, 0.45), smoothstep(${GLOW}, 1.0, s));
  c = mix(c, uSunColor, smoothstep(0.9905, 0.9925, s));
#ifdef CLOUDS
  HP vec2 p = d.xz / (y + 0.16) * 1.6 + vec2(uTime * 0.012, 0.0);
  HP vec2 w = p + vec2(sin(p.y * 1.7), sin(p.x * 1.3)) * 0.55;
  float n = sin(w.x * 1.9) * sin(w.y * 1.5) + 0.42 * sin(w.x * 4.3 + 1.0) * sin(w.y * 3.9) + 0.2 * sin(w.x * 9.1) * sin(w.y * 8.3 + 2.0);
  float band = smoothstep(0.05, 0.13, d.y) * (1.0 - smoothstep(0.55, 0.85, d.y));
  c = mix(c, uCloudColor * vec3(0.90, 0.93, 0.98), smoothstep(0.50, 0.54, n) * band * 0.85);
  c = mix(c, uCloudColor, smoothstep(0.74, 0.78, n) * band);
#endif
  gl_FragColor = vec4(grade(c), 1.0);
}`,
  },
};

/* ---------- Marks on the ground ----------
   Shadows, rings and danger zones: flat grids that the vertex shader lays over the ground. See marks.js for what the numbers
   of an instance mean here. What all of them share: */
const MARK_ATTRIBUTES = ["aSpot", "", "", "", ...INSTANCE];
const MARK_VERTEX = `
attribute vec4 aSpot; // x, z from -1 to 1. For a ring: its direction, 0 inside to 1 outside, 1
attribute vec4 iM0, iM1, iM2, iTint, iGlow;
uniform mat4 uVP;
uniform vec3 uEye;
uniform vec2 uFog;
uniform float uPixel; // world units per pixel at distance 1
varying vec4 vA, vB;  // the two colours, a: opacity
varying vec2 vL;      // place on the mark in metres
varying vec4 vP, vQ;  // half sizes, progress, life. Kind, size of a pixel, seed, strength
` + GLSL.height + `
void main() {
  vec2 l = aSpot.w > 0.5 ? aSpot.xy * mix(iM1.x, iM1.y, aSpot.z) : aSpot.xy * iM1.xy;
  float c = cos(iM0.z), s = sin(iM0.z);
  vec2 xz = iM0.xy + vec2(c * l.x + s * l.y, -s * l.x + c * l.y);
  vec3 w = vec3(xz.x, groundY(xz) + 0.03, xz.y), e = uEye - w;
  float d = length(e);
  // A little towards the eye, so that no edge of the ground pokes through. That changes the depth, not the place in the picture
  gl_Position = uVP * vec4(w + e * (min(0.35, d * 0.3) / d), 1.0);
  vL = aSpot.w > 0.5 ? xz - iM0.xy : l; // a ring may consist of pieces that are turned, but its pattern goes around as a whole
  vP = iM1; vQ = vec4(iM0.w, uPixel * d, iM2.x, iM2.y);
  float f = 1.0 - clamp((d - uFog.x) * uFog.y, 0.0, 1.0);
  vA = vec4(iTint.rgb * 2.0, iTint.a * f);
  vB = vec4(iGlow.rgb, f);
}`;

PROGRAMS.shadow = {
  attributes: MARK_ATTRIBUTES,
  vertex: MARK_VERTEX,
  fragment: GLSL.head + `
varying vec2 vL;
varying vec4 vP, vA;
void main() {
  float a = (1.0 - smoothstep(0.70, 1.0, length(vL / vP.xy))) * vA.a;
  gl_FragColor = vec4(vA.rgb * a, a);
}`,
};

/* Every kind mixes three things: `a` the filling, `hot` the bright lines in the second colour, `ink` the dark edge. Dark and
   bright side by side can be seen on every ground and in every light.

   Ten lanes and three waves at once, seen by a camera that turns, must not flash. So the edge of what warns is a thin bright line
   between two dark ones: they stand out, but together they are about as light as the ground. Wide bright lines alone made most of
   the flashes in the fight with the king. The filling is dense, so that it changes less where marks lie over each other, but the
   part that a clock has filled must stand out from the rest: it says when. For eyes that cannot tell red from green its colour is
   that of the grass around the king. So thin lines are drawn on it (`hatch`), again a dark one beside a bright one, which together
   are as light as the filling. On a lane they are few and point where it goes: a dense pattern there flashes when the camera turns.
   Far away such a line is thinner than two pixels and would fade, so there the whole edge grows inwards (`w`). Only there: near
   the camera a wide edge flashes, a dark one, too. */
PROGRAMS.mark = {
  attributes: MARK_ATTRIBUTES,
  vertex: MARK_VERTEX,
  fragment: GLSL.head + `
uniform HP float uTime;
uniform sampler2D uNoise;
varying HP vec2 vL;
varying vec4 vA, vB, vP, vQ;
float sat(float x) { return clamp(x, 0.0, 1.0); }
// A line of half width w at distance d, as sharp as the pixels allow
float line(float d, float w, float px) { return 1.0 - smoothstep(w - px, w + px, abs(d)); }
// Pairs of a dark line (x) and a bright one (y), a pair for each whole t. every: metres from one pair to the next
vec2 hatch(float t, float every, float px) {
  float d = (fract(t) - 0.5) * every;
  return vec2(line(d + 0.06, 0.06, px) * 0.55, line(d - 0.06, 0.06, px) * 0.3);
}
void main() {
  float k = vQ.x, px = max(vQ.y, 0.012), r = length(vL), a = 0.0, hot = 0.0, ink = 0.0;
  vec3 col = vA.rgb;
  if (k < 1.5) {        // 1 zone to stand in, with its progress around the edge
    float ang = atan(vL.x, vL.y), d = r - vP.y + 0.30;
    float dash = smoothstep(0.42, 0.46, abs(fract(ang * 2.5465 + uTime * 0.25) - 0.5));
    float done = step(ang * 0.15915 + 0.5, vP.z);
    ink = line(d, 0.26, px) * 0.55;
    hot = max(line(d, 0.10, px), line(d, 0.20, px) * done);
    a = max(line(d + 0.55, 0.07, px) * (1.0 - dash) * 0.8, sat(1.0 + d * 0.45) * step(d, 0.0) * 0.30);
  } else if (k < 2.5) { // 2 aura around the hero, strength: its pulse from 1 to 0. Nothing in its middle: that half is not drawn
    float u = r / vP.y, w = 1.0 - vQ.w;
    float n = texture2D(uNoise, vL * 0.11 + vec2(uTime * 0.05, -uTime * 0.03)).r;
    a = smoothstep(0.50, 1.0, u) * smoothstep(0.35, 0.62, n + u * 0.25) * 0.34;
    a += line(r - vP.y * mix(0.58, 0.96, w), min(0.06 * vP.y, 0.35) * vQ.w + 0.08, px + 0.15) * vQ.w * 0.6;
    a = max(a, line(r - vP.y + 0.10, 0.10, px) * 0.75); // dark outside, light inside: one of them shows on every ground
    hot = line(r - vP.y + 0.27, 0.08 + 0.08 * vQ.w, px) * 0.9;
    a *= step(u, 1.0);
  } else if (k < 3.5) { // 3 shockwave: the ring is exactly where it hits
    float u = (r - vP.x) / (vP.y - vP.x); // 0 inside to 1 in front
    float n = texture2D(uNoise, vec2(atan(vL.x, vL.y) * 0.95493, r * 0.10 - uTime * 0.9)).g;
    float e = max(px / (vP.y - vP.x), 0.008);
    a = max(0.60 * smoothstep(0.0, 0.06, u), smoothstep(0.10, 0.70, u + (n - 0.5) * 0.7) * 0.80);
    hot = line(u - 0.905, 0.025, e);
    ink = smoothstep(0.83 - e, 0.83 + e, u);
  } else if (k < 4.5) { // 4 where a meteor lands: full when it does
    float R = vP.y - 0.10, d = r - R;
    float stripes = smoothstep(0.44, 0.50, abs(fract((vL.x + vL.y) * 0.55 + uTime * 0.25) - 0.5));
    a = (0.64 + 0.08 * stripes) * step(d, 0.0) + step(r, R * vP.z) * 0.28;
    float w = max(1.0, px / 0.055), at = 0.13 * w - 0.10; // it ends where the meteor hits, however wide
    hot = max(line(d + at, 0.055 * w, px), 0.35 * line(r - R * vP.z, 0.07, px)); // its clock is pale: many marks that slide through the picture would flicker
    vec2 lines = hatch((vL.x + vL.y) * 0.8, 0.88, px) * step(r, R * vP.z) * step(d, -0.2);
    hot = max(hot, lines.y);
    ink = max(line(d + at, 0.13 * w, px) * 0.9, lines.x);
  } else if (k < 5.5) { // 5 burning ground: flames of any shape, but as large as the circle in which it hurts
    float n = texture2D(uNoise, vL * 0.16 + vec2(vQ.z, -uTime * 0.55)).g * 0.6 + texture2D(uNoise, vL * 0.31 + vec2(uTime * 0.2, vQ.z)).r * 0.4;
    float f = (1.0 - r / vP.x * vQ.w) * 1.5 + n - 0.45 - (1.0 - sat(vP.w * 7.0)) * 0.8;
    a = smoothstep(0.02, 0.08, f) * 0.92;
    hot = smoothstep(0.80, 0.86, f + (n - 0.5) * 1.6) * 0.95;
    col = mix(mix(col * 0.62, col, smoothstep(0.18, 0.24, f)), mix(col, vB.rgb, 0.45), smoothstep(0.55, 0.61, f + (n - 0.5) * 1.2));
  } else if (k < 6.5) { // 6 blast, life from 1 to 0. Calm: a line and hardly any filling
    float t = 1.0 - vP.w, R = vP.y, left = sat(vP.w * 2.5), calm = vQ.w, w = min(0.05 * R, mix(0.2, 0.12, calm)) * (0.4 + vP.w);
    float rim = line(r - R + 1.6 * w, 1.6 * w, px) * mix(1.0, 0.6, calm); // a dark rim outside and a bright line in it, for sand and grass
    a = smoothstep(R * (t * 1.35 - 0.45), R * (t * 1.35), r) * mix(0.34, 0.05, calm) * vP.w;
    col = mix(mix(col, vec3(1.0), 0.32), col, rim * (1.0 - calm)); // the filling is as light as the ground, and a calm rim, too
    a = max(a, rim) * step(r, R) * left;
    hot = line(r - R + 2.4 * w, 0.8 * w, px) * left * mix(1.0, 0.15, calm);
  } else if (k < 7.5) { // 7 lane of a charge, forwards is +y
    vec2 q = vP.xy - abs(vL);
    float d = min(q.x, q.y), v = (vL.y + vP.y) / (2.0 * vP.y);
    float arrows = smoothstep(0.40, 0.46, abs(fract((vL.y + abs(vL.x) * 0.9) * 0.36 - uTime * 0.6) - 0.5)); // they point where it goes. Slow, or five lanes would flicker
    a = 0.66 + 0.12 * arrows * step(0.35, d) + 0.22 * step(v, vP.z);
    float w = max(1.0, px / 0.06);
    vec2 lines = hatch((vL.y + abs(vL.x) * 0.9) * 0.4, 1.86, px) * step(v, vP.z) * step(0.3, d);
    hot = max(line(d - 0.13 * w, 0.06 * w, px), lines.y);
    ink = max(1.0 - smoothstep(0.26 * w - px, 0.26 * w + px, d), lines.x);
  } else {              // 8 fire around the arena of the boss
    float u = (r - vP.x) / (vP.y - vP.x) * 0.8; // no flame is longer than that
    float n = texture2D(uNoise, vec2(atan(vL.x, vL.y) * 7.6394, u * 0.35 - uTime * 0.35)).g;
    a = smoothstep(0.35, 0.60, n + 0.55 - u) * step(0.12, u) * 0.75;
    hot = 1.0 - smoothstep(0.10, 0.14, abs(u - 0.14));
  }
  a = max(max(a, hot), ink) * vA.a;
  col = mix(mix(col, vec3(0.10, 0.03, 0.06), sat(ink - hot)), vB.rgb, hot);
  gl_FragColor = vec4(col * a, a);
}`,
};
