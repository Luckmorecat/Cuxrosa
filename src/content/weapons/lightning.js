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
      playEffect("zap", t.x, t.y, t.z, { size: splash });
      hurtFoesAround(t.x, t.z, splash, dmg, 5, airborne);
    }
    sfx.lightning();
  },
});
