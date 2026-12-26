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

// A crescent, 3.25 from the hero to its edge. Its inside fades out, see render/fx.js
defineModel("swordSlash", (mb) => {
  const steps = 18, outside = 3.25;
  const band = (width, color, y) => {
    const point = (i, deep) => {
      const u = i / steps, a = (u - 0.5) * 2.5, r = outside - deep * width * Math.sin(u * Math.PI) ** 0.6;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    };
    for (let i = 0; i < steps; i++) mb.addQuad(point(i, 1), point(i + 1, 1), point(i + 1, 0), point(i, 0), color);
  };
  mb.style({ glow: (x, y, z) => (outside - Math.hypot(x, z)) / 1.9 });
  band(1.9, "#c7e6ff", 0);
  mb.style({ glow: 0 });
  band(0.5, "#ffffff", 0.03);
});
