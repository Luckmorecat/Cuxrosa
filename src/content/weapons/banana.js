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
      addShot({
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

{
  const OUT = 0.55; // seconds until it turns around

  defineShot({
    id: "banana", hurts: "foes", model: "banana", spin: (pr) => pr.spin, size: (pr) => pr.size, upTo: 1.1, // the ring shows how far it hits
    look: [
      { kind: "trail", size: [0.55, 0.1], long: 1.9, color: "#ffd21f", bright: "#fffbe0", opacity: 0.9 },
      { kind: "swirl", size: 1, color: "#fcd34d", bright: "#ffffff", spin: 15, opacity: 0.75, light: 0.2 },
    ],
    way(pr, to) { // away from the hero, then back to him
      if (pr.age < OUT) { to.x = pr.dirX * pr.speed; to.z = pr.dirZ * pr.speed; return; }
      to.x = G.player.x - pr.x; to.z = G.player.z - pr.z;
    },
    update(pr, dt) {
      const p = G.player;
      pr.age += dt;
      pr.spin += dt * 15;
      if (pr.age < OUT) {
        pr.x += pr.dirX * pr.speed * dt;
        pr.z += pr.dirZ * pr.speed * dt;
      } else {
        const bx = p.x - pr.x, bz = p.z - pr.z;
        const bd = Math.hypot(bx, bz) || 1;
        pr.x += (bx / bd) * pr.speed * 1.25 * dt;
        pr.z += (bz / bd) * pr.speed * 1.25 * dt;
        if (bd < 1.8) return true;
      }
      pr.y = terrainHeight(pr.x, pr.z) + 1.25;
      for (let j = 0; j < G.enemies.length; j++) {
        const e = G.enemies[j];
        if (!e.dead && !pr.hitSet.has(e) && Math.hypot(e.x - pr.x, e.z - pr.z) < e.radius + pr.size) {
          pr.hitSet.add(e);
          damageEnemy(e, pr.dmg, pr.dirX, pr.dirZ, 6, pr.airborne);
        }
      }
      return pr.age > pr.maxAge;
    },
  });
}

defineModel("banana", (mb) => { // a crescent that lies flat
  const points = Array.from({ length: 6 }, (_, i) => { const a = -1.15 + i / 5 * 2.3; return [Math.cos(a) * 0.72 - 0.42, 0, Math.sin(a) * 0.72]; });
  mb.style({ glow: 0.35, gloss: 0.5 });
  mb.addTube(points, [0.05, 0.13, 0.18, 0.18, 0.13, 0.05], 5, "#ffd92e");
  mb.style({ round: 0 });
  mb.addBox(points[0][0], 0, points[0][2] - 0.06, 0.11, 0.11, 0.18, "#7a4a22");
  mb.addBox(points[5][0], 0, points[5][2] + 0.04, 0.1, 0.1, 0.1, "#7a4a22");
});
