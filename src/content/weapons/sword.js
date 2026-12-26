"use strict";

defineWeapon({
  id: "sword", name: "Bonk Sword", icon: "⚔️",
  desc: "Wide sweeping blade cleave with chunky knockback.",
  baseDmg: 24, cd: 0.95, range: 6.2, knock: 10,

  fire(w, { p, count, dmg, airborne }) {
    const range = weaponSize(w, this.range);
    const target = findNearestEnemy(p.x, p.z, range + 6);
    const baseYaw = target ? Math.atan2(target.x - p.x, target.z - p.z) : p.yaw;
    for (let s = 0; s < count; s++) {
      const yaw = baseYaw + (s === 0 ? 0 : (s % 2 === 1 ? Math.PI : Math.PI * 0.5 * s));
      G.slashes.push({ x: p.x, y: p.y + 1.15, z: p.z, yaw, range, life: 0.20, maxLife: 0.20 });
      for (let i = 0; i < G.enemies.length; i++) {
        const e = G.enemies[i];
        if (e.dead) continue;
        const dx = e.x - p.x, dz = e.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > range + e.radius) continue;
        const dy = Math.abs(e.y - p.y);
        if (dy > 4.5) continue;
        const ea = Math.atan2(dx, dz);
        if (Math.abs(angDiff(yaw, ea)) < 1.35 || d < 2.2) {
          damageEnemy(e, dmg, dx, dz, this.knock, airborne);
        }
      }
      // Break nearby pots with sword
      for (let i = 0; i < G.pots.length; i++) {
        const pot = G.pots[i];
        if (pot.alive && Math.hypot(pot.x - p.x, pot.z - p.z) < range + 0.8) breakPot(pot);
      }
    }
    sfx.slash();
  },
});

defineModel("swordSlash", (mb) => {
  mb.addRing(0, 0, 0, 1.15, 3.1, 10, "#fef3c7", -1.15, 2.3);
  mb.addRing(0, 0.04, 0, 2.1, 3.25, 10, "#fde047", -1.05, 2.1);
});
