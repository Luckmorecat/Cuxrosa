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
      addShot({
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

// White-yellow and amber inside, violet outside, like its explosion and the burning trail: the fire of the hero
defineShot({
  id: "fireball", hurts: "foes",
  look: [
    { kind: "trail", size: [0.85, 0.3], long: 3, color: "#7c3aed", bright: "#ffbe55" },
    { kind: "glow", level: 1, size: 1.35, color: "#a855f7", opacity: 0.34, light: 0.4 },
    { kind: "flame", size: 0.85, color: "#8b3dff", bright: "#fff6c9" },
    { kind: "star", level: 2, count: 4, life: 0.36, size: [0.2, 0.05], speed: [0.4, 1.6], up: [0.5, 2], fall: 5, color: "#a78bfa", bright: "#fff6c9" },
  ],
  update(pr, dt) {
    const over = flyOn(pr, dt, 1.3);
    if (!touchesFoe(pr, 0.9) && !over) return false;
    playEffect("explosion", pr.x, pr.y, pr.z, { size: pr.splash });
    addHazard({ kind: "blast", x: pr.x, y: terrainHeight(pr.x, pr.z) + 0.2, z: pr.z, r: pr.splash, life: 0.22, maxLife: 0.22 });
    hurtFoesAround(pr.x, pr.z, pr.splash, pr.dmg, 8, pr.airborne);
    return true;
  },
});
