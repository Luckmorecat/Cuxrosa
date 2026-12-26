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

// Jagged vertical lightning bolt
defineModel("bolt", (mb) => {
  mb.addBox( 0.0, 2.5, 0, 0.28, 3.0, 0.28, "#fef08a", 0, 0,  0.22);
  mb.addBox( 0.35, 5.2, 0, 0.30, 3.0, 0.30, "#bae6fd", 0, 0, -0.25);
  mb.addBox(-0.15, 8.2, 0, 0.34, 3.5, 0.34, "#ffffff", 0, 0,  0.18);
});
