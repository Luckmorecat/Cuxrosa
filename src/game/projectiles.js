"use strict";

/* What flies: fireballs and bananas of the player, arrows and embers of the foes. */

function updateProjectiles(dt) {
  const p = G.player;
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const pr = G.projectiles[i];
    if (pr.kind === "fireball") {
      pr.life -= dt;
      pr.x += pr.vx * dt; pr.z += pr.vz * dt;
      const gy = terrainHeight(pr.x, pr.z);
      pr.y = lerp(pr.y, gy + 1.3, dt * 6);
      let hit = pr.life <= 0;
      for (let j = 0; j < G.enemies.length; j++) {
        const e = G.enemies[j];
        if (!e.dead && Math.hypot(e.x - pr.x, e.z - pr.z) < e.radius + 0.9) { hit = true; break; }
      }
      if (hit) {
        spawnParticles(pr.x, pr.y, pr.z, [0.98, 0.52, 0.12], 9, 10, 0.35, 0.28);
        G.hazards.push({ kind: "blast", x: pr.x, y: gy + 0.2, z: pr.z, r: pr.splash, life: 0.22, maxLife: 0.22 });
        for (let j = 0; j < G.enemies.length; j++) {
          const e = G.enemies[j];
          if (!e.dead && Math.hypot(e.x - pr.x, e.z - pr.z) <= pr.splash + e.radius) {
            damageEnemy(e, pr.dmg, e.x - pr.x, e.z - pr.z, 8, pr.airborne);
          }
        }
        G.projectiles.splice(i, 1);
      }
    } else if (pr.kind === "banana") {
      pr.age += dt;
      pr.spin += dt * 15;
      const out = pr.age < 0.55;
      if (out) {
        pr.x += pr.dirX * pr.speed * dt;
        pr.z += pr.dirZ * pr.speed * dt;
      } else {
        const bx = p.x - pr.x, bz = p.z - pr.z;
        const bd = Math.hypot(bx, bz) || 1;
        pr.x += (bx / bd) * pr.speed * 1.25 * dt;
        pr.z += (bz / bd) * pr.speed * 1.25 * dt;
        if (bd < 1.8) { G.projectiles.splice(i, 1); continue; }
      }
      pr.y = terrainHeight(pr.x, pr.z) + 1.25;
      for (let j = 0; j < G.enemies.length; j++) {
        const e = G.enemies[j];
        if (!e.dead && !pr.hitSet.has(e) && Math.hypot(e.x - pr.x, e.z - pr.z) < e.radius + pr.size) {
          pr.hitSet.add(e);
          damageEnemy(e, pr.dmg, pr.dirX, pr.dirZ, 6, pr.airborne);
        }
      }
      if (pr.age > pr.maxAge) G.projectiles.splice(i, 1);
    } else {
      // Enemy projectiles (arrow, ember)
      pr.life -= dt;
      pr.x += pr.vx * dt; pr.z += pr.vz * dt;
      pr.y = terrainHeight(pr.x, pr.z) + (pr.kind === "ember" ? 1.5 : 1.2);
      if (Math.hypot(p.x - pr.x, p.z - pr.z) < (pr.r || 0.6) + p.radius && p.y - terrainHeight(p.x, p.z) < 2.2) {
        hurtPlayer(pr.dmg);
        G.projectiles.splice(i, 1);
        continue;
      }
      if (pr.life <= 0) G.projectiles.splice(i, 1);
    }
  }
}
