"use strict";

defineWeapon({
  id: "firestaff", name: "Firestaff", icon: "🔥",
  desc: "Launches explosive fireballs at the nearest foe.",
  baseDmg: 28, cd: 1.45, range: 26, splash: 4.2, speed: 24,

  fire(w, { p, count, dmg, airborne }) {
    const target = findNearestEnemy(p.x, p.z, this.range * G.stats.sizeMult);
    if (!target) return false;
    const baseAng = Math.atan2(target.x - p.x, target.z - p.z);
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) * 0.5) * 0.22;
      const a = baseAng + spread;
      G.projectiles.push({
        kind: "fireball", fromPlayer: true,
        x: p.x, y: p.y + 1.5, z: p.z,
        vx: Math.sin(a) * this.speed, vy: 0, vz: Math.cos(a) * this.speed,
        dmg, splash: weaponSize(w, this.splash),
        life: 1.5, airborne,
      });
    }
    sfx.fireball();
  },
});
