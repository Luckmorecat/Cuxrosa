"use strict";

/* Danger zones on the ground: shockwaves, charge lanes, meteors, burning patches and blasts. */

const WAVE_REACH = 1.35; // a shockwave hits that far inside and outside of its radius. It is drawn as wide, see marks.js

function updateHazards(dt) {
  const p = G.player;
  const pAbove = p.y - terrainHeight(p.x, p.z);
  // When the main boss dies in here (by fire, by thorns), its fight is over and all hazards with it: G.hazards is a new list
  const list = G.hazards;
  for (let i = list.length - 1; i >= 0 && G.hazards === list; i--) {
    const h = list[i];
    if (h.delay && h.delay > 0) { h.delay -= dt; continue; }
    h.life -= dt;
    if (h.kind === "shockwave") {
      h.r += h.speed * dt;
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      // Player can JUMP over shockwaves cleanly!
      if (!h.hit && Math.abs(d - h.r) < WAVE_REACH && pAbove < 1.5) {
        h.hit = true;
        hurtPlayer(h.dmg);
      }
      if (h.r >= h.maxR || h.life <= 0) list.splice(i, 1);
    } else if (h.kind === "meteor") {
      if (h.life <= 0) {
        spawnParticles(h.x, h.y + 0.5, h.z, [0.98, 0.38, 0.1], 12, 12, 0.45, 0.32);
        shakeAmt = Math.max(shakeAmt, 0.25);
        if (Math.hypot(p.x - h.x, p.z - h.z) < h.r && pAbove < 3.0) hurtPlayer(h.dmg);
        list.splice(i, 1);
      }
    } else if (h.kind === "firepatch") {
      h.tick -= dt;
      if (h.tick <= 0) {
        h.tick = 0.28;
        for (let j = 0; j < G.enemies.length; j++) {
          const e = G.enemies[j];
          if (!e.dead && Math.hypot(e.x - h.x, e.z - h.z) < h.r + e.radius) {
            damageEnemy(e, 14, 0, 0, 0, false);
          }
        }
      }
      if (h.life <= 0) list.splice(i, 1);
    } else {
      if (h.life <= 0) list.splice(i, 1);
    }
  }
}
