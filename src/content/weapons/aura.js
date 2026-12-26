"use strict";

defineWeapon({
  id: "aura", name: "Bonk Aura", icon: "💫",
  desc: "Pulsing damage & slow field around {hero}.",
  baseDmg: 11, cd: 0.48, range: 5.8,

  fire(w, { p, dmg, airborne }) {
    G.auraPulse = 1.0;
    const r = weaponSize(w, this.range);
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e.dead && Math.hypot(e.x - p.x, e.z - p.z) <= r + e.radius) {
        damageEnemy(e, dmg, e.x - p.x, e.z - p.z, 2, airborne);
        e.slowTimer = 0.6;
      }
    }
  },
});
