"use strict";

/* Numbers, angles, colours and 4x4 matrices. */
function hexToRgb(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`${describe(hex)} is not a colour like "#3f6212" or [r, g, b]`);
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
// Takes both ways to write a colour, "#rrggbb" and [r, g, b] with parts from 0 to 1.
function toRgb(color) {
  return Array.isArray(color) && color.length === 3 && Number.isFinite(color[0] + color[1] + color[2]) ? color : hexToRgb(color);
}
function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function angDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Column-major 4x4 matrix math (zero allocations in draw loop)
function mat4Perspective(out, fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy * 0.5);
  out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
  out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
  out[8] = 0; out[9] = 0; out[10] = (far + near) / (near - far); out[11] = -1;
  out[12] = 0; out[13] = 0; out[14] = (2 * far * near) / (near - far); out[15] = 0;
  return out;
}

function mat4LookAt(out, ex, ey, ez, tx, ty, tz) {
  let fx = ex - tx, fy = ey - ty, fz = ez - tz;
  let fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  let rx = fz, ry = 0, rz = -fx; // cross((0,1,0), f) = (fz, 0, -fx)
  let rl = Math.hypot(rx, ry, rz);
  if (rl < 0.0001) { rx = 1; ry = 0; rz = 0; rl = 1; }
  rx /= rl; rz /= rl;
  const ux = fy * rz - fz * ry;
  const uy = fz * rx - fx * rz;
  const uz = fx * ry - fy * rx;
  out[0] = rx; out[1] = ux; out[2] = fx; out[3] = 0;
  out[4] = ry; out[5] = uy; out[6] = fy; out[7] = 0;
  out[8] = rz; out[9] = uz; out[10] = fz; out[11] = 0;
  out[12] = -(rx * ex + ry * ey + rz * ez);
  out[13] = -(ux * ex + uy * ey + uz * ez);
  out[14] = -(fx * ex + fy * ey + fz * ez);
  out[15] = 1;
  return out;
}

function mat4Mul(out, a, b) {
  const a00=a[0],a01=a[1],a02=a[2],a03=a[3];
  const a10=a[4],a11=a[5],a12=a[6],a13=a[7];
  const a20=a[8],a21=a[9],a22=a[10],a23=a[11];
  const a30=a[12],a31=a[13],a32=a[14],a33=a[15];
  for (let c = 0; c < 4; c++) {
    const i = c * 4;
    const b0 = b[i], b1 = b[i+1], b2 = b[i+2], b3 = b[i+3];
    out[i]   = a00*b0 + a10*b1 + a20*b2 + a30*b3;
    out[i+1] = a01*b0 + a11*b1 + a21*b2 + a31*b3;
    out[i+2] = a02*b0 + a12*b1 + a22*b2 + a32*b3;
    out[i+3] = a03*b0 + a13*b1 + a23*b2 + a33*b3;
  }
  return out;
}

// Compute T * Ry * Rx * Rz * S
function mat4TRS(out, px, py, pz, rx, ry, rz, sx, sy, sz) {
  const cx = Math.cos(rx), sinx = Math.sin(rx);
  const cy = Math.cos(ry), siny = Math.sin(ry);
  const cz = Math.cos(rz), sinz = Math.sin(rz);
  // Ry * Rx
  const r00 = cy * cz + siny * sinx * sinz;
  const r01 = cx * sinz;
  const r02 = -siny * cz + cy * sinx * sinz;
  const r10 = -cy * sinz + siny * sinx * cz;
  const r11 = cx * cz;
  const r12 = siny * sinz + cy * sinx * cz;
  const r20 = siny * cx;
  const r21 = -sinx;
  const r22 = cy * cx;
  out[0] = r00 * sx; out[1] = r01 * sx; out[2] = r02 * sx; out[3] = 0;
  out[4] = r10 * sy; out[5] = r11 * sy; out[6] = r12 * sy; out[7] = 0;
  out[8] = r20 * sz; out[9] = r21 * sz; out[10] = r22 * sz; out[11] = 0;
  out[12] = px; out[13] = py; out[14] = pz; out[15] = 1;
  return out;
}

function projectToScreen(wx, wy, wz, vp, w, h) {
  const cx = vp[0]*wx + vp[4]*wy + vp[8]*wz + vp[12];
  const cy = vp[1]*wx + vp[5]*wy + vp[9]*wz + vp[13];
  const cw = vp[3]*wx + vp[7]*wy + vp[11]*wz + vp[15];
  if (cw <= 0.05) {
    return { x: w * 0.5 + (cx >= 0 ? -1 : 1) * w, y: h * 0.5 + (cy >= 0 ? 1 : -1) * h, visible: false, inFront: false, cx, cy };
  }
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const sx = (ndcX * 0.5 + 0.5) * w;
  const sy = (0.5 - ndcY * 0.5) * h;
  const visible = ndcX >= -1 && ndcX <= 1 && ndcY >= -1 && ndcY <= 1;
  return { x: sx, y: sy, visible, inFront: true, ndcX, ndcY };
}
