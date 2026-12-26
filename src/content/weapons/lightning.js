"use strict";

defineWeapon({
  id: "lightning", name: "Lightning Rod", icon: "⚡",
  desc: "Calls jagged sky bolts onto enemies with AoE zap.",
  baseDmg: 34, cd: 1.85, range: 24, splash: 3.4,

  fire(w, { p, count, dmg, airborne }) {
    const candidates = [];
    const rng = this.range * G.stats.sizeMult;
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e.dead && Math.hypot(e.x - p.x, e.z - p.z) <= rng) candidates.push(e);
    }
    if (!candidates.length) return false;
    const splash = weaponSize(w, this.splash);
    for (let k = 0; k < count; k++) {
      const t = candidates[k % candidates.length];
      G.bolts.push({ x: t.x, y: t.y, z: t.z, life: 0.24, maxLife: 0.24 });
      spawnParticles(t.x, t.y + 0.8, t.z, [0.99, 0.92, 0.35], 6, 8, 0.3, 0.22);
      for (let i = 0; i < G.enemies.length; i++) {
        const e = G.enemies[i];
        if (!e.dead && Math.hypot(e.x - t.x, e.z - t.z) <= splash + e.radius) {
          damageEnemy(e, dmg, e.x - t.x, e.z - t.z, 5, airborne);
        }
      }
    }
    sfx.lightning();
  },
});

// Jagged, from the sky to the ground: a white core in a yellow glow
defineModel("bolt", (mb) => {
  const path = [[0, 0, 0], [0.45, 1.7, 0.1], [-0.35, 2.9, -0.1], [0.3, 5, 0.15], [-0.4, 6.3, 0], [0.15, 9, 0]];
  const line = (thick, color) => path.slice(1).forEach(([x, y, z], i) => {
    const [x0, y0, z0] = path[i], corners = (cx, cy, cz) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [cx + a * thick, cy, cz + b * thick]);
    const low = corners(x0, y0, z0), high = corners(x, y, z);
    for (let k = 0; k < 4; k++) mb.addQuad(low[(k + 1) % 4], low[k], high[k], high[(k + 1) % 4], color);
  });
  mb.style({ glow: 0.65 });
  line(0.3, "#fde047");
  mb.style({ glow: 0 });
  line(0.1, "#ffffff");
});
