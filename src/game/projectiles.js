"use strict";

/* What flies. How each kind of shot moves and whom it hits is in its definition, see defineShot() in definitions.js: fireballs
   and bananas are in the files of their weapons, arrows and embers in src/content/shots.js. Here is what they have in common. */

function addShot(pr) {
  findUsed("addShot()", pr.kind, SHOTS, "shot");
  G.projectiles.push(pr);
}

function updateProjectiles(dt) {
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const pr = G.projectiles[i], shot = SHOTS[pr.kind];
    let gone = true;
    try { gone = shot.update(pr, dt); } catch (err) { reportMistake("shot", shot, "update()", err); }
    if (gone) G.projectiles.splice(i, 1);
  }
}

/* ---------- Building blocks for update(pr, dt) ---------- */
// Moves it along vx, vz, softly up and down with the ground at that height. Returns true when its life is over.
function flyOn(pr, dt, height) {
  pr.life -= dt;
  pr.x += pr.vx * dt; pr.z += pr.vz * dt;
  pr.y = lerp(pr.y, terrainHeight(pr.x, pr.z) + height, dt * 6);
  return pr.life <= 0;
}
// Is a foe closer than `reach` to it?
function touchesFoe(pr, reach) {
  for (let j = 0; j < G.enemies.length; j++) {
    const e = G.enemies[j];
    if (!e.dead && Math.hypot(e.x - pr.x, e.z - pr.z) < e.radius + reach) return true;
  }
  return false;
}
// Damages every foe in the circle and pushes it away from the middle
function hurtFoesAround(x, z, r, dmg, knock, airborne) {
  for (let j = 0; j < G.enemies.length; j++) {
    const e = G.enemies[j];
    if (!e.dead && Math.hypot(e.x - x, e.z - z) <= r + e.radius) damageEnemy(e, dmg, e.x - x, e.z - z, knock, airborne);
  }
}

// What the shots of foes do: straight on at that height, until they meet the hero. He can jump over them
const flyAtHero = (height) => (pr, dt) => {
  const p = G.player;
  pr.life -= dt;
  pr.x += pr.vx * dt; pr.z += pr.vz * dt;
  pr.y = terrainHeight(pr.x, pr.z) + height;
  if (Math.hypot(p.x - pr.x, p.z - pr.z) < (pr.r || 0.6) + p.radius && p.y - terrainHeight(p.x, p.z) < 2.2) {
    hurtPlayer(pr.dmg);
    return true;
  }
  return pr.life <= 0;
};
