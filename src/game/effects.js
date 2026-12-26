"use strict";

/* Short-lived visuals: particles, damage numbers, slash arcs and lightning bolts. */

function spawnParticles(x, y, z, color, count, speed = 8, life = 0.45, scale = 0.25) {
  const col = toRgb(color);
  const cap = engine.quality === "high" ? 130 : 60;
  for (let i = 0; i < count; i++) {
    if (G.particles.length >= cap) G.particles.shift();
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.4 + Math.random() * 0.8);
    G.particles.push({
      x, y, z,
      vx: Math.cos(a) * sp,
      vy: 3 + Math.random() * speed * 0.8,
      vz: Math.sin(a) * sp,
      col,
      life, maxLife: life,
      sc: scale * (0.7 + Math.random() * 0.6),
      rx: Math.random() * 3, ry: Math.random() * 3,
    });
  }
}

function addFloat(x, y, z, text, color, big = false) {
  if (G.floats.length > 48) G.floats.shift();
  G.floats.push({ x, y, z, text, color, big, life: big ? 0.88 : 0.62, maxLife: big ? 0.88 : 0.62 });
}

function updateEffects(dt) {
  const s = G, p = s.player;
  for (let i = s.slashes.length - 1; i >= 0; i--) {
    s.slashes[i].life -= dt;
    s.slashes[i].x = p.x; s.slashes[i].y = p.y + 1.15; s.slashes[i].z = p.z;
    if (s.slashes[i].life <= 0) s.slashes.splice(i, 1);
  }
  for (let i = s.bolts.length - 1; i >= 0; i--) {
    s.bolts[i].life -= dt;
    if (s.bolts[i].life <= 0) s.bolts.splice(i, 1);
  }
  for (let i = s.particles.length - 1; i >= 0; i--) {
    const pt = s.particles[i];
    pt.life -= dt;
    pt.vy -= 22 * dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.rx += dt * 6; pt.ry += dt * 5;
    if (pt.life <= 0) s.particles.splice(i, 1);
  }
  for (let i = s.floats.length - 1; i >= 0; i--) {
    s.floats[i].life -= dt;
    s.floats[i].y += dt * 2.5;
    if (s.floats[i].life <= 0) s.floats.splice(i, 1);
  }
}

