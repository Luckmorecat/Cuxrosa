"use strict";

/* Builds the meshes of models out of simple shapes. +Y is up, +Z is the front, +X the left hand. (cx, cy, cz) is the middle of
   a shape, also of a pyramid or prism, so one of height h that stands on the ground has cy = h / 2. Colours are "#rrggbb" or
   [r, g, b] from 0 to 1. rx, ry, rz turn a shape around its middle, in radians: first rz, then rx, then ry.

     bodies    addBox  addBall  addTurned (vases, helmets, robes)  addPrism  addPyramid  addTube (limbs, horns, tails)
               addPlate (blades, coins, hearts)  addSheet (capes, hoods)  addStone  addOcta
     painted   addEye  addOval  addPatch: thin things that lie on a body and have no outline of their own
     at last   shade(from, to, amount) makes everything so far darker towards the ground

   What looks good from far away: a large head and large hands, two or three colours that differ from each other, nothing smaller
   than 0.08 metres, and weapons held away from the body. The shapes may run into each other, that gives lines for free. Most of
   them cost 20 to 80 triangles, and the model viewer of the sandbox shows the sum. The most are MODEL_LIMITS in game/definitions.js.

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
     closed shape together with solid(), the outline needs that. color: one, or a list with one for each corner. Normals are
     optional, one [x, y, z] per corner: the direction for the light. */
  addTri(a, b, c, color, na, nb, nc) {
    const { crease = CREASE, gloss, glow, line } = this.look, colors = Array.isArray(color) && !isNumber(color[0]) ? color.map(toRgb) : Array(3).fill(toRgb(color));
    for (const p of [a, b, c]) {
      if (!(Math.abs(p[0]) < LARGEST && Math.abs(p[1]) < LARGEST && Math.abs(p[2]) < LARGEST)) throw new Error(`a corner is at (${p.join(", ")}), but it needs three numbers below ${LARGEST}. Is an argument missing?`);
    }
    this.triangles.push({ corners: [a, b, c], normals: na ? [na, nb, nc] : null, colors, shape: this.shape, crease, gloss, glow, line });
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
  /* sx, sy, sz: whole width, height and depth. top: how much of its width and depth is left at the upper side, one number or
     [width, depth]. Below 1 it is a foot or a helmet, above 1 a strong chest */
  addBox(cx, cy, cz, sx, sy, sz, col, rx = 0, ry = 0, rz = 0, top = 1) {
    const shortest = Math.min(sx, sy, sz), { round = shortest < 0.13 ? 0 : 0.3, crease } = this.look; // on tiny boxes nobody sees it
    const cut = shortest * round * 0.5, half = [sx * 0.5, sy * 0.5, sz * 0.5], color = toRgb(col);
    const [topX, topZ] = Array.isArray(top) ? top : [top, top], slope = [(1 - topX) * half[0] / sy, 0, (1 - topZ) * half[2] / sy];
    const place = (p) => this.transformPt(p, cx, cy, cz, rx, ry, rz), turn = (n) => this.transformPt(n, 0, 0, 0, rx, ry, rz);
    /* Around every corner there are three points, one on each side of the box. The light sees the direction of that side, bent a
       little outwards. So the cut edges look round, and the sides like cushions. */
    const at = (signs, axis) => {
      const p = [0, 1, 2].map((i) => signs[i] * (i === axis ? half[i] : half[i] - cut)), up = p[1] / sy + 0.5;
      const n = signs.map((s, i) => i === axis ? s : s * (cut ? 0.18 : 0));
      return { p: [p[0] * lerp(1, topX, up), p[1], p[2] * lerp(1, topZ, up)], n: [n[0], n[1] + slope[axis], n[2]] };
    };
    const face = (points) => {
      const [a, b, c] = points.map((v) => v.p);
      const out = dot3(normal3(a, b, c), [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]) > 0;
      const list = out ? points : points.reverse(), corners = list.map((v) => place(v.p));
      const normals = crease === undefined ? list.map((v) => turn(v.n)) : []; // stone keeps its hard edges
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
  /* Any shape as from a potter's wheel: pots, helmets, robes. profile: its outline from bottom to top, a list of [radius, height]
     around the middle. [radius, height, colour] changes the colour from there on. An end with a radius above 0 is a hole: fine
     where another shape hides it, and it saves triangles. deep: how deep it is for its width, below 1 it is an oval */
  addTurned(cx, cy, cz, profile, sides, col, rx = 0, ry = 0, rz = 0, deep = 1) {
    let color = toRgb(col);
    const point = (k, i) => { const a = (i % sides) / sides * Math.PI * 2, [r, y] = profile[k]; return this.transformPt([Math.sin(a) * r, y, Math.cos(a) * r * deep], cx, cy, cz, rx, ry, rz); };
    this.solid(undefined, () => {
      for (let k = 0; k + 1 < profile.length; k++) {
        if (profile[k][2]) color = toRgb(profile[k][2]);
        for (let i = 0; i < sides; i++) {
          const a = point(k, i), b = point(k, i + 1), c = point(k + 1, i + 1), d = point(k + 1, i);
          if (profile[k][0] > 1e-4) this.addTri(a, b, c, color);
          if (profile[k + 1][0] > 1e-4) this.addTri(a, c, d, color);
        }
      }
    });
  }
  // A ball, or an egg: ax, ay, az are its radii. 8 x 5 is a small one, 12 x 8 a large one. square: 0.3 makes a pebble of it
  addBall(cx, cy, cz, ax, ay, az, col, sides = 9, rings = 6, rx = 0, ry = 0, rz = 0, square = 0) {
    const color = toRgb(col), soft = this.look.crease === undefined, out = (v) => Math.sign(v) * Math.abs(v) ** (1 - square);
    const at = (k, i) => {
      const up = (k / rings - 0.5) * Math.PI, a = (i % sides) / sides * Math.PI * 2, r = Math.cos(up);
      const p = [out(Math.sin(a)) * out(r) * ax, out(Math.sin(up)) * ay, out(Math.cos(a)) * out(r) * az], n = [Math.sin(a) * r / ax, Math.sin(up) / ay, Math.cos(a) * r / az];
      return [this.transformPt(p, cx, cy, cz, rx, ry, rz), soft ? this.transformPt(n, 0, 0, 0, rx, ry, rz) : undefined];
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

  /* A tube: arms, horns, tails, plumes. points: its middle line, [[x, y, z], ...] in one plane. radii: one for each point, 0 at the
     end makes a tip. Its other ends are open, so they belong inside of something, or `closed` puts lids on them. tip: the colour
     that it changes to on the way. flat: below 1 it is a leaf or an ear. */
  addTube(points, radii, sides, col, tip = col, flat = 1, closed = false) {
    const last = points.length - 1, from = toRgb(col), to = toRgb(tip);
    if (points.length < 2) throw new Error(`addTube() needs at least two points, but there ${points.length ? "is one" : "is none"}`);
    if (radii.length !== points.length) throw new Error(`addTube() needs one radius for each point, but there are ${points.length} points and ${radii.length} radii`);
    const ways = points.map((p, k) => { const a = points[Math.max(0, k - 1)], b = points[Math.min(last, k + 1)]; return unit3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); });
    // Across the plane that it is bent in. One that is straight takes any way across
    let side = cross3(ways[0], ways[last]);
    if (Math.hypot(...side) < 1e-3) side = Math.abs(ways[0][1]) < 0.9 ? cross3(ways[0], [0, 1, 0]) : [1, 0, 0];
    side = unit3(side);
    const point = (k, i) => {
      const a = (i % sides) / sides * Math.PI * 2, up = unit3(cross3(ways[k], side)), u = Math.cos(a) * flat * radii[k], v = Math.sin(a) * radii[k];
      return points[k].map((p, q) => p + side[q] * u + up[q] * v);
    };
    this.solid(100, () => {
      for (let k = 0; k < last; k++) {
        const [below, above] = [k, k + 1].map((q) => from.map((v, c) => lerp(v, to[c], q / last)));
        for (let i = 0; i < sides; i++) {
          const a = point(k, i), b = point(k, i + 1), c = point(k + 1, i + 1), d = point(k + 1, i);
          if (radii[k] > 1e-4) this.addTri(a, b, c, [below, below, above]);
          if (radii[k + 1] > 1e-4) this.addTri(a, c, d, [below, above, above]);
        }
      }
      if (closed) for (let i = 1; i < sides - 1; i++) {
        if (radii[0] > 1e-4) this.addTri(point(0, 0), point(0, i + 1), point(0, i), from);
        if (radii[last] > 1e-4) this.addTri(point(last, 0), point(last, i), point(last, i + 1), to);
      }
    });
  }
  /* Something flat and thick, the same in front (+Z) and behind: a blade, a coin, a heart. outline: [[x, y], ...] counter-clockwise,
     and every point can be seen from the middle. edge: how far it gets thinner towards its rim, in the colour `rim` */
  addPlate(cx, cy, cz, outline, depth, edge, col, rim = col, rx = 0, ry = 0, rz = 0) {
    const n = outline.length, color = toRgb(col), rimColor = toRgb(rim), place = (p) => this.transformPt(p, cx, cy, cz, rx, ry, rz);
    this.solid(undefined, () => {
      for (const side of [1, -1]) {
        const inner = outline.map(([x, y]) => { const k = Math.max(0, 1 - edge / Math.hypot(x, y)); return place([x * k, y * k, side * depth / 2]); });
        const outer = outline.map(([x, y]) => place([x, y, 0])), middle = place([0, 0, side * depth / 2]);
        for (let i = 0; i < n; i++) {
          const [a, b] = side > 0 ? [i, (i + 1) % n] : [(i + 1) % n, i];
          this.addTri(middle, inner[a], inner[b], color);
          this.addQuad(outer[a], outer[b], inner[b], inner[a], rimColor);
        }
      }
    });
  }
  // Thick cloth: capes, hoods. at(u, v) -> [x, y, z] with u and v from 0 to 1; its outside is where u goes right and v goes up
  addSheet(across, along, at, thick, outside, inside = outside) {
    const NEAR = 0.01;
    const corner = (i, j) => {
      const u = i / across, v = j / along, p = at(u, v), step = (a, b) => a.map((x, k) => b[k] - x);
      const n = unit3(cross3(step(at(Math.max(0, u - NEAR), v), at(Math.min(1, u + NEAR), v)), step(at(u, Math.max(0, v - NEAR)), at(u, Math.min(1, v + NEAR)))));
      return [p, p.map((x, k) => x - n[k] * thick)];
    };
    this.solid(undefined, () => {
      for (let i = 0; i < across; i++) {
        for (let j = 0; j < along; j++) {
          const [a, A] = corner(i, j), [b, B] = corner(i + 1, j), [c, C] = corner(i + 1, j + 1), [d, D] = corner(i, j + 1);
          this.addQuad(a, b, c, d, outside);
          this.addQuad(D, C, B, A, inside);
          if (j === 0) this.addQuad(A, B, b, a, outside);
          if (j === along - 1) this.addQuad(d, c, C, D, outside);
          if (i === 0) this.addQuad(D, A, a, d, outside);
          if (i === across - 1) this.addQuad(B, C, c, b, outside);
        }
      }
    });
  }
  // A rough stone with 20 hard sides. ax, ay, az: its radii, seed: any number, each gives another one. top: colour of its upper sides
  addStone(cx, cy, cz, ax, ay, az, col, seed = 1, top = col, rough = 0.15) {
    const chance = (i) => { const s = Math.sin(seed * 91.7 + i * 47.3) * 43758.5; return s - Math.floor(s); };
    const corners = STONE_CORNERS.map((v, i) => { const n = unit3(v), k = 1 + (chance(i) * 2 - 1) * rough; return [cx + n[0] * ax * k, cy + n[1] * ay * k, cz + n[2] * az * k]; });
    this.solid(0, () => {
      for (const side of STONE_SIDES) {
        const [a, b, c] = side.map((i) => corners[i]);
        this.addTri(a, b, c, unit3(normal3(a, b, c))[1] > 0.6 ? top : col);
      }
    });
  }

  /* ---------- Painted on ----------
     They face +Z until they are turned, and nobody sees them from behind. Put them a little in front of the body. */
  // outline: as for addPlate(). bulge: how far its middle stands out
  addPatch(cx, cy, cz, outline, col, rx = 0, ry = 0, rz = 0, bulge = 0) {
    const { look } = this, place = (x, y, z) => this.transformPt([x, y, z], cx, cy, cz, rx, ry, rz);
    this.look = { ...look, line: 0 };
    this.solid(undefined, () => outline.forEach(([x, y], i) => {
      const [x2, y2] = outline[(i + 1) % outline.length];
      this.addTri(place(0, 0, bulge), place(x, y, 0), place(x2, y2, 0), col);
    }));
    this.look = look;
  }
  // w, h: from its middle to the side and to the top
  addOval(cx, cy, cz, w, h, col, rx = 0, ry = 0, rz = 0, bulge = 0.02, sides = 8) {
    this.addPatch(cx, cy, cz, Array.from({ length: sides }, (_, i) => { const a = (i + 0.5) / sides * Math.PI * 2; return [Math.cos(a) * w, Math.sin(a) * h]; }), col, rx, ry, rz, bulge);
  }
  /* A cartoon eye with radius r: dark socket, eyeball, pupil and glint. Turn it with rx and ry until it lies on the face.
     options: see EYE_FORMAT */
  addEye(x, y, z, r, options = {}, rx = 0, ry = 0) {
    const { white, pupil, socket, tall, size, look: [toX, toY], glow } = checkOptions("addEye", { ...options }, EYE_FORMAT), { look } = this;
    const oval = (right, up, out, w, h, color, shine, bulge, sides) => { // seen from the middle of the eye, in radii
      const [dx, dy, dz] = this.transformPt([right * r, up * r, out * r], 0, 0, 0, rx, ry, 0);
      this.look = { ...look, glow: shine };
      this.addOval(x + dx, y + dy, z + dz, w * r, h * r, color, rx, ry, 0, bulge * r, sides);
    };
    if (socket) oval(0, 0, 0, 1.28, tall * 1.22, "#1d1433", 0, 0.12, 8);
    oval(0, 0, 0.14, 1, tall, white, glow, 0.14, 8);
    if (pupil) {
      oval(toX, toY, 0.3, size, size * tall * 1.15, pupil, 0, 0.08, 6);
      oval(toX + 0.16, toY + 0.24, 0.4, 0.17, 0.19, "#ffffff", 1, 0, 4);
    }
    this.look = look;
  }

  /* Makes everything that has been added so far darker towards the ground, as if less light got there: at height `from` by that
     amount (0.2 is a good one), from `to` upwards not at all. Things that shine stay as they are. */
  shade(from, to, amount) {
    for (const t of this.triangles) {
      if (t.glow) continue;
      t.colors = t.colors.map((rgb, i) => {
        const dark = amount * (1 - clamp((t.corners[i][1] - from) / (to - from), 0, 1));
        return [rgb[0] * (1 - dark), rgb[1] * (1 - dark), rgb[2] * (1 - dark * 0.65)]; // shade is bluish
      });
    }
  }

  /* ---------- Baking ----------
     Packs everything for the graphics card, VERTEX_BYTES per corner:
        0  place, 3 floats
       12  direction for the light and gloss, 4 signed bytes. Gloss is -1 in an outline, see outlineOf()
       16  way of the outline and its width, 4 signed bytes. It is the direction that moves all faces at this corner out by the
           same distance, so that outlines close at hard edges, too. Half of it, because it can be up to 2 long
       20  colour and glow, 4 bytes
     Returns { vertices: ArrayBuffer, count, indices: [], lined, min, max }. The triangles with an outline come first, `lined` is
     the number of their indices. */
  bake() {
    const at = new Map(); // place -> what meets there
    const list = [], drawnTwice = (t) => t.line > 0;
    for (const t of [...this.triangles.filter(drawnTwice), ...this.triangles.filter((x) => !drawnTwice(x))]) {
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
    return { vertices: corners.slice(0, count * VERTEX_BYTES), count, indices, lined: list.filter(drawnTwice).length * 3, min, max };
  }
}

/* The outline of a mesh from bake(), as { vertices, count, indices }: its triangles with an outline once more, inside out. The
   shader moves them outwards, so what one sees of them is the far side, around the body. */
function outlineOf({ vertices, indices, lined }) {
  const from = new Int32Array(vertices), to = [], known = new Map(), turned = [], words = VERTEX_BYTES / 4;
  for (let i = 0; i < lined; i += 3) for (const q of [0, 2, 1]) {
    const at = indices[i + q] * words, corner = [...from.subarray(at, at + words)];
    corner[3] = -127 << 24; // it has no light, so corners that differ only in that are the same
    const key = corner.join();
    let index = known.get(key);
    if (index === undefined) { known.set(key, index = known.size); to.push(...corner); }
    turned.push(index);
  }
  return { vertices: Int32Array.from(to).buffer, count: known.size, indices: turned };
}

const EYE_FORMAT = {
  white: [COLOR, "#fffbe0"], pupil: [COLOR], // without a pupil it is an evil light
  socket: [FLAG, true],      // a dark ring around it
  tall: [POSITIVE, 1.15],    // its height for a width of 1
  size: [SHARE, 0.5],        // of the pupil
  look: [typeOf("two numbers [right, up]", (v) => Array.isArray(v) && v.length === 2 && v.every(isNumber)), [0, 0]],      // where it looks: to the right and up, in radii. 0.2 is much
  glow: [SHARE, 0.75],
};
// The points of a star for addPlate() and addPatch(), inner: how deep the cuts between them are
const starOutline = (points, r, inner = 0.5) => Array.from({ length: points * 2 }, (_, i) => { const a = Math.PI * (0.5 + i / points), k = i & 1 ? r * inner : r; return [Math.cos(a) * k, Math.sin(a) * k]; });
const roundOutline = (points, r) => Array.from({ length: points }, (_, i) => { const a = i / points * 2 * Math.PI; return [Math.cos(a) * r, Math.sin(a) * r]; });

// The 12 corners and 20 sides of addStone()
const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;
const STONE_CORNERS = [[-1, 1, 0], [1, 1, 0], [-1, -1, 0], [1, -1, 0], [0, -1, 1], [0, 1, 1], [0, -1, -1], [0, 1, -1], [1, 0, -1], [1, 0, 1], [-1, 0, -1], [-1, 0, 1]]
  .map(([x, y, z]) => x && y ? [x, y * GOLDEN_RATIO, z] : y ? [x, y, z * GOLDEN_RATIO] : [x * GOLDEN_RATIO, y, z]);
const STONE_SIDES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

const VERTEX_BYTES = 24;
const LARGEST = 120; // metres, of the coordinates of a model

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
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
