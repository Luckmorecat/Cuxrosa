"use strict";

/* Builds the meshes of models out of simple shapes. +Y is up, +Z is the front, +X the left hand. (cx, cy, cz) is the middle of
   a shape, also of a pyramid or prism, so one of height h that stands on the ground has cy = h / 2. Colours are "#rrggbb" or
   [r, g, b] from 0 to 1. rx, ry, rz turn a shape around its middle, in radians: first rz, then rx, then ry.

   Rounding, soft shading and the dark outline come by themselves. mb.style({ ... }) changes them for the shapes that follow;
   what it does not name is back to normal, so mb.style({}) ends it: */
const STYLE_FORMAT = {
  gloss: [SHARE, 0],  // glint of the sun: 1 for a blade or gem, 0.5 for armour
  // Shines by itself: eyes, lava. 1 is never in the shade. It can differ from corner to corner: glow: (x, y, z) => y / 2
  glow: [typeOf("a number from 0 to 1 or a function (x, y, z)", (v) => SHARE.ok(v) || typeof v === "function"), 0],
  line: [SHARE, 1],   // width of the outline. 0 for eyes and other small things that lie on a surface
  round: [SHARE],     // edges of boxes, as a share of the shortest side. 0 is sharp, normal is 0.3
  crease: [typeOf("an angle from 0 to 180", (v) => isNumber(v) && v >= 0 && v <= 180)], // edges sharper than that many degrees stay hard: 0 cuts every face like a gem, 20 is good for stone
};
const CREASE = 75; // of shapes that do not say otherwise: six sides look round

class MeshBuilder {
  constructor() {
    this.triangles = []; // { corners, normals or null, colors, shape, crease, gloss, glow, line }
    this.shape = 0;      // corners at the same place belong together within a shape. 0: what is put together by hand
    this.shapes = 0;
    this.style({});
  }
  style(options) {
    if (!isPlainObject(options)) throw new Error(`style() needs an object { ${Object.keys(STYLE_FORMAT).join(", ")} }, but it got ${describe(options)}`);
    this.look = checkOptions("style", { ...options }, STYLE_FORMAT);
  }

  /* ---------- By hand ----------
     Corners are [x, y, z], counter-clockwise when seen from outside: the back of a triangle is not drawn. Put everything of a
     closed shape together, the outline needs that. Normals are optional, one [x, y, z] per corner: the direction for the light. */
  addTri(a, b, c, color, na, nb, nc) {
    const { crease = CREASE, gloss, glow, line } = this.look, rgb = toRgb(color);
    for (const p of [a, b, c]) {
      if (!(Math.abs(p[0]) < LARGEST && Math.abs(p[1]) < LARGEST && Math.abs(p[2]) < LARGEST)) throw new Error(`a corner is at (${p.join(", ")}), but it needs three numbers below ${LARGEST}. Is an argument missing?`);
    }
    this.triangles.push({ corners: [a, b, c], normals: na ? [na, nb, nc] : null, colors: [rgb, rgb, rgb], shape: this.shape, crease, gloss, glow, line });
  }
  addQuad(a, b, c, d, color, na, nb, nc, nd) {
    this.addTri(a, b, c, color, na, nb, nc);
    this.addTri(a, c, d, color, na, nc, nd);
  }
  // Everything that work() adds is one shape. crease: its normal one
  solid(crease, work) {
    const { shape, look } = this;
    this.shape = ++this.shapes;
    if (look.crease === undefined && crease !== undefined) this.look = { ...look, crease };
    work();
    this.shape = shape; this.look = look;
  }
  transformPt(p, cx, cy, cz, rx, ry, rz) {
    let x = p[0], y = p[1], z = p[2];
    if (rz) { const c = Math.cos(rz), s = Math.sin(rz); const nx = x*c - y*s, ny = x*s + y*c; x = nx; y = ny; }
    if (rx) { const c = Math.cos(rx), s = Math.sin(rx); const ny = y*c - z*s, nz = y*s + z*c; y = ny; z = nz; }
    if (ry) { const c = Math.cos(ry), s = Math.sin(ry); const nx = x*c + z*s, nz = -x*s + z*c; x = nx; z = nz; }
    return [x + cx, y + cy, z + cz];
  }

  /* ---------- Shapes ---------- */
  // sx, sy, sz: whole width, height and depth
  addBox(cx, cy, cz, sx, sy, sz, col, rx = 0, ry = 0, rz = 0) {
    const shortest = Math.min(sx, sy, sz), { round = shortest < 0.13 ? 0 : 0.3 } = this.look; // on tiny boxes nobody sees it
    const cut = shortest * round * 0.5, half = [sx * 0.5, sy * 0.5, sz * 0.5], color = toRgb(col);
    const place = (p) => this.transformPt(p, cx, cy, cz, rx, ry, rz), turn = (n) => this.transformPt(n, 0, 0, 0, rx, ry, rz);
    /* Around every corner there are three points, one on each side of the box. The light sees the direction of that side, bent a
       little outwards. So the cut edges look round, and the sides like cushions. */
    const at = (signs, axis) => {
      const p = [0, 1, 2].map((i) => signs[i] * (i === axis ? half[i] : half[i] - cut));
      return { p, n: signs.map((s, i) => i === axis ? s : s * (cut ? 0.18 : 0)) };
    };
    const face = (points) => {
      const [a, b, c] = points.map((v) => v.p);
      const out = dot3(normal3(a, b, c), [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]) > 0;
      const list = out ? points : points.reverse(), corners = list.map((v) => place(v.p)), normals = list.map((v) => turn(v.n));
      if (list.length === 4) this.addQuad(...corners, color, ...normals); else this.addTri(...corners, color, ...normals);
    };
    this.solid(undefined, () => {
      for (let axis = 0; axis < 3; axis++) {
        const u = (axis + 1) % 3, v = (axis + 2) % 3;
        const corner = (s, t, w) => { const signs = []; signs[axis] = s; signs[u] = t; signs[v] = w; return signs; };
        for (const s of [-1, 1]) {
          face([corner(s, -1, -1), corner(s, 1, -1), corner(s, 1, 1), corner(s, -1, 1)].map((c) => at(c, axis)));
          if (!cut) continue;
          // The edge along `v` between the sides `axis` and `u`
          for (const t of [-1, 1]) face([at(corner(s, t, -1), axis), at(corner(s, t, 1), axis), at(corner(s, t, 1), u), at(corner(s, t, -1), u)]);
        }
      }
      if (cut) for (let i = 0; i < 8; i++) { const c = [i & 1, i & 2, i & 4].map((bit) => bit ? 1 : -1); face([at(c, 0), at(c, 1), at(c, 2)]); }
    });
  }
  // A cylinder, or a cone stump: rBot and rTop are the radii below and above, `sides` makes it round (5 to 12)
  addPrism(cx, cy, cz, rBot, rTop, h, sides, col, rx = 0, ry = 0, rz = 0) {
    this.addTurned(cx, cy, cz, [[0, -h / 2], [rBot, -h / 2], [rTop, h / 2], [0, h / 2]], sides, col, rx, ry, rz);
  }
  // A cone that points up, r: radius of its base
  addPyramid(cx, cy, cz, r, h, sides, col, rx = 0, ry = 0, rz = 0) {
    this.addTurned(cx, cy, cz, [[0, -h / 2], [r, -h / 2], [0, h / 2]], sides, col, rx, ry, rz);
  }
  /* Any shape as from a potter's wheel: pots, helmets, bottles. profile: its outline from bottom to top, a list of [radius,
     height] around the middle. It starts and ends with radius 0, otherwise it has a hole. */
  addTurned(cx, cy, cz, profile, sides, col, rx = 0, ry = 0, rz = 0) {
    const color = toRgb(col);
    const point = (k, i) => { const a = (i % sides) / sides * Math.PI * 2, [r, y] = profile[k]; return this.transformPt([Math.sin(a) * r, y, Math.cos(a) * r], cx, cy, cz, rx, ry, rz); };
    this.solid(undefined, () => {
      for (let k = 0; k + 1 < profile.length; k++) {
        for (let i = 0; i < sides; i++) {
          const a = point(k, i), b = point(k, i + 1), c = point(k + 1, i + 1), d = point(k + 1, i);
          if (profile[k][0] > 1e-4) this.addTri(a, b, c, color);
          if (profile[k + 1][0] > 1e-4) this.addTri(a, c, d, color);
        }
      }
    });
  }
  // A ball, or an egg: ax, ay, az are its radii. 8 x 5 is a small one, 12 x 8 a large one
  addBall(cx, cy, cz, ax, ay, az, col, sides = 9, rings = 6, rx = 0, ry = 0, rz = 0) {
    const color = toRgb(col);
    const at = (k, i) => {
      const up = (k / rings - 0.5) * Math.PI, a = (i % sides) / sides * Math.PI * 2, r = Math.cos(up);
      const n = [Math.sin(a) * r, Math.sin(up), Math.cos(a) * r];
      return [this.transformPt([n[0] * ax, n[1] * ay, n[2] * az], cx, cy, cz, rx, ry, rz), this.transformPt([n[0] / ax, n[1] / ay, n[2] / az], 0, 0, 0, rx, ry, rz)];
    };
    this.solid(undefined, () => {
      for (let k = 0; k < rings; k++) {
        for (let i = 0; i < sides; i++) {
          const [a, b, c, d] = [at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i)];
          if (k > 0) this.addTri(a[0], b[0], c[0], color, a[1], b[1], c[1]);
          if (k < rings - 1) this.addTri(a[0], c[0], d[0], color, a[1], c[1], d[1]);
        }
      }
    });
  }
  // A diamond with hard edges. rx, ry, rz are its RADII here, it cannot be turned
  addOcta(cx, cy, cz, rx, ry, rz, col) {
    const color = toRgb(col);
    const top = [cx, cy + ry, cz], low = [cx, cy - ry, cz];
    const around = [[cx, cy, cz + rz], [cx + rx, cy, cz], [cx, cy, cz - rz], [cx - rx, cy, cz]];
    this.solid(0, () => {
      for (let i = 0; i < 4; i++) {
        const a = around[i], b = around[(i + 1) % 4];
        this.addTri(a, b, top, color);
        this.addTri(b, a, low, color);
      }
    });
  }

  /* ---------- Baking ----------
     Packs everything for the graphics card, VERTEX_BYTES per corner:
        0  place, 3 floats
       12  direction for the light and gloss, 4 signed bytes
       16  way of the outline and its width, 4 signed bytes. It is the direction that moves all faces at this corner out by the
           same distance, so that outlines close at hard edges, too. Half of it, because it can be up to 2 long
       20  colour and glow, 4 bytes
     Returns { vertices: ArrayBuffer, count, indices: [], min, max } */
  bake() {
    const at = new Map(); // place -> what meets there
    const list = [];
    for (const t of this.triangles) {
      const [a, b, c] = t.corners, n = normal3(a, b, c), area = Math.hypot(n[0], n[1], n[2]);
      if (area < 1e-9) continue; // a line
      const face = { ...t, area, n: [n[0] / area, n[1] / area, n[2] / area], meet: null, limit: Math.cos(t.crease * Math.PI / 180) - 1e-6 };
      face.meet = t.corners.map((p) => {
        const key = placeKey(p, t.shape);
        let faces = at.get(key);
        if (!faces) at.set(key, faces = []);
        faces.push(face);
        return faces;
      });
      list.push(face);
    }

    const corners = new ArrayBuffer(list.length * 3 * VERTEX_BYTES), floats = new Float32Array(corners), words = new Int32Array(corners);
    const signed = new Int8Array(corners), bytes = new Uint8Array(corners);
    const known = new Map(), indices = [], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const setSigned = (i, x, y, z, w) => { [x, y, z, w].forEach((v, k) => { signed[i + k] = Math.round(clamp(v, -1, 1) * 127); }); };
    let count = 0;
    for (const face of list) {
      const miters = face.meet.map(miterOf);
      for (let q = 0; q < 3; q++) {
        const p = face.corners[q], n = face.normals ? unit3(face.normals[q]) : softNormal(face, face.meet[q]), m = miters[q], rgb = face.colors[q];
        const i = count * VERTEX_BYTES, f = count * 6;
        for (let k = 0; k < 3; k++) {
          floats[f + k] = p[k];
          min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]);
          bytes[i + 20 + k] = Math.round(clamp(rgb[k], 0, 1) * 255);
        }
        setSigned(i + 12, n[0], n[1], n[2], face.gloss);
        setSigned(i + 16, m[0] / 2, m[1] / 2, m[2] / 2, face.line);
        bytes[i + 23] = Math.round(clamp(typeof face.glow === "function" ? face.glow(p[0], p[1], p[2]) : face.glow, 0, 1) * 255);
        // The same corner again?
        const key = `${words[f]},${words[f + 1]},${words[f + 2]},${words[f + 3]},${words[f + 4]},${words[f + 5]}`;
        let index = known.get(key);
        if (index === undefined) known.set(key, index = count++);
        indices.push(index);
      }
    }
    return { vertices: corners.slice(0, count * VERTEX_BYTES), count, indices, min, max };
  }
}

const VERTEX_BYTES = 24;
const LARGEST = 120; // metres, of the coordinates of a model

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
// Of the triangle a, b, c. As long as twice its area
function normal3(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}
// The same text for corners at the same place (to 1/512 m) of the same shape
const placeKey = (p, shape) => {
  const [x, y, z] = p.map((v) => Math.round(v * 512) + 65536);
  return `${shape}:${(x * 131072 + y) * 131072 + z}`;
};

// Average of the faces that meet at a corner and are no harder than the crease
function softNormal(face, meet) {
  const sum = [0, 0, 0];
  for (const f of meet) {
    if (dot3(f.n, face.n) < face.limit) continue;
    for (let k = 0; k < 3; k++) sum[k] += f.n[k] * f.area;
  }
  return unit3(sum);
}
// The way that takes every face at this corner outwards by 1. At most 2 long, for sharp tips
function miterOf(meet) {
  if (meet.miter) return meet.miter;
  const different = [];
  for (const f of meet) if (!different.some((n) => dot3(n, f.n) > 0.99)) different.push(f.n);
  const sum = [0, 0, 0];
  for (const n of different) for (let k = 0; k < 3; k++) sum[k] += n[k];
  let m = Math.hypot(sum[0], sum[1], sum[2]) > 1e-3 ? unit3(sum) : meet[0].n;
  // Many faces on one side pull it over to them. Lean back to the face that gains the least
  for (let i = 0; i < 12; i++) {
    const least = different.reduce((a, b) => dot3(b, m) < dot3(a, m) ? b : a), lean = 0.6 / (i + 2);
    m = unit3([m[0] + least[0] * lean, m[1] + least[1] * lean, m[2] + least[2] * lean]);
  }
  const length = 1 / Math.max(0.5, Math.min(...different.map((n) => dot3(n, m))));
  return meet.miter = [m[0] * length, m[1] * length, m[2] * length];
}
