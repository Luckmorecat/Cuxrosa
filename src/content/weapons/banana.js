"use strict";

defineWeapon({
  id: "banana", name: "Bananarang", icon: "🍌",
  desc: "Piercing golden boomerang that curves back to you.",
  baseDmg: 19, cd: 1.25, range: 20, speed: 22,

  fire(w, { p, count, dmg, airborne }) {
    const target = findNearestEnemy(p.x, p.z, this.range * 1.2);
    const baseAng = target ? Math.atan2(target.x - p.x, target.z - p.z) : p.yaw;
    for (let i = 0; i < count; i++) {
      const a = baseAng + (i - (count - 1) * 0.5) * 0.36;
      G.projectiles.push({
        kind: "banana", fromPlayer: true,
        x: p.x, y: p.y + 1.3, z: p.z,
        dirX: Math.sin(a), dirZ: Math.cos(a), speed: this.speed,
        dmg, age: 0, maxAge: 1.35, spin: 0,
        hitSet: new Set(), size: weaponSize(w, 1.2), airborne,
      });
    }
    sfx.slash();
  },
});

defineModel("banana", (mb) => {
  mb.addBox(0, 0, -0.45, 0.25, 0.12, 0.9, "#facc15", 0, 0.4, 0);
  mb.addBox(0.32, 0, 0.18, 0.25, 0.12, 0.9, "#fde047", 0, -0.5, 0);
});
