"use strict";

/* Builds flat-shaded meshes out of simple shapes. +Y is up, +Z is the front. (cx, cy, cz) is the middle of a shape, also
   of a pyramid or prism, so one of height h that stands on the ground has cy = h / 2. Colours are "#rrggbb" or
   [r, g, b] from 0 to 1. rx, ry, rz turn a shape around its middle, in radians: first rz, then rx, then ry. */
class MeshBuilder {
  constructor() {
    this.pos = [];
    this.norm = [];
    this.col = [];
  }
  // Corners are [x, y, z]
  addTri(a, b, c, color) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const rgb = toRgb(color);
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.col.push(rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2]);
  }
  addQuad(a, b, c, d, color) {
    this.addTri(a, b, c, color);
    this.addTri(a, c, d, color);
  }
  transformPt(p, cx, cy, cz, rx, ry, rz) {
    let x = p[0], y = p[1], z = p[2];
    if (rz) { const c = Math.cos(rz), s = Math.sin(rz); const nx = x*c - y*s, ny = x*s + y*c; x = nx; y = ny; }
    if (rx) { const c = Math.cos(rx), s = Math.sin(rx); const ny = y*c - z*s, nz = y*s + z*c; y = ny; z = nz; }
    if (ry) { const c = Math.cos(ry), s = Math.sin(ry); const nx = x*c + z*s, nz = -x*s + z*c; x = nx; z = nz; }
    return [x + cx, y + cy, z + cz];
  }
  // sx, sy, sz: whole width, height and depth
  addBox(cx, cy, cz, sx, sy, sz, col, rx = 0, ry = 0, rz = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const pts = [
      [-hx,-hy,-hz],[hx,-hy,-hz],[hx,hy,-hz],[-hx,hy,-hz],
      [-hx,-hy, hz],[hx,-hy, hz],[hx,hy, hz],[-hx,hy, hz],
    ].map(p => this.transformPt(p, cx, cy, cz, rx, ry, rz));
    const rgb = toRgb(col);
    this.addQuad(pts[4], pts[5], pts[6], pts[7], rgb); // front
    this.addQuad(pts[1], pts[0], pts[3], pts[2], rgb); // back
    this.addQuad(pts[3], pts[7], pts[6], pts[2], rgb); // top
    this.addQuad(pts[0], pts[1], pts[5], pts[4], rgb); // bottom
    this.addQuad(pts[5], pts[1], pts[2], pts[6], rgb); // right
    this.addQuad(pts[0], pts[4], pts[7], pts[3], rgb); // left
  }
  // A cylinder, or a cone stump: rBot and rTop are the radii below and above, `sides` makes it round (4 to 10)
  addPrism(cx, cy, cz, rBot, rTop, h, sides, col, rx = 0, ry = 0, rz = 0) {
    const rgb = toRgb(col);
    const hy = h * 0.5;
    const bot = [], top = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      bot.push(this.transformPt([ca * rBot, -hy, sa * rBot], cx, cy, cz, rx, ry, rz));
      top.push(this.transformPt([ca * rTop,  hy, sa * rTop], cx, cy, cz, rx, ry, rz));
    }
    const cBot = this.transformPt([0, -hy, 0], cx, cy, cz, rx, ry, rz);
    const cTop = this.transformPt([0,  hy, 0], cx, cy, cz, rx, ry, rz);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.addQuad(bot[i], bot[j], top[j], top[i], rgb);
      if (rBot > 0.001) this.addTri(cBot, bot[j], bot[i], rgb);
      if (rTop > 0.001) this.addTri(cTop, top[i], top[j], rgb);
    }
  }
  // A cone that points up, r: radius of its base
  addPyramid(cx, cy, cz, r, h, sides, col, rx = 0, ry = 0, rz = 0) {
    const rgb = toRgb(col);
    const hy = h * 0.5;
    const apex = this.transformPt([0, hy, 0], cx, cy, cz, rx, ry, rz);
    const cBot = this.transformPt([0, -hy, 0], cx, cy, cz, rx, ry, rz);
    const ring = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      ring.push(this.transformPt([Math.cos(a) * r, -hy, Math.sin(a) * r], cx, cy, cz, rx, ry, rz));
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.addTri(ring[i], ring[j], apex, rgb);
      this.addTri(cBot, ring[j], ring[i], rgb);
    }
  }
  // A diamond. rx, ry, rz are its RADII here, it cannot be turned
  addOcta(cx, cy, cz, rx, ry, rz, col) {
    const rgb = toRgb(col);
    const t = [cx, cy + ry, cz], b = [cx, cy - ry, cz];
    const p = [
      [cx + rx, cy, cz], [cx, cy, cz + rz],
      [cx - rx, cy, cz], [cx, cy, cz - rz],
    ];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.addTri(p[i], p[j], t, rgb);
      this.addTri(p[j], p[i], b, rgb);
    }
  }
  // Flat and level, seen from above: a ring, or a part of one from startAng over `sweep` radians
  addRing(cx, cy, cz, rIn, rOut, segs, col, startAng = 0, sweep = Math.PI * 2) {
    const rgb = toRgb(col);
    for (let i = 0; i < segs; i++) {
      const a0 = startAng + (i / segs) * sweep;
      const a1 = startAng + ((i + 1) / segs) * sweep;
      const p0 = [cx + Math.cos(a0) * rIn, cy, cz + Math.sin(a0) * rIn];
      const p1 = [cx + Math.cos(a0) * rOut, cy, cz + Math.sin(a0) * rOut];
      const p2 = [cx + Math.cos(a1) * rOut, cy, cz + Math.sin(a1) * rOut];
      const p3 = [cx + Math.cos(a1) * rIn, cy, cz + Math.sin(a1) * rIn];
      this.addQuad(p0, p1, p2, p3, rgb);
    }
  }
  // Flat and level
  addDisc(cx, cy, cz, r, segs, col) {
    const rgb = toRgb(col);
    const c = [cx, cy, cz];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      this.addTri(c, [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r], [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r], rgb);
    }
  }
  build(engine) {
    return engine.uploadMesh(this.pos, this.norm, this.col);
  }
}
