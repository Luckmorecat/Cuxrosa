"use strict";

/* Places on the ground that hurt somebody: shockwaves, charge lanes, meteors, burning patches and blasts. What each of them does
   and how it is drawn is in src/content/hazards.js, see defineHazard() in definitions.js. */

const WAVE_REACH = 1.35; // a shockwave hits that far inside and outside of its radius. It is drawn as wide, see marks.js

function addHazard(h) {
  findUsed("addHazard()", h.kind, HAZARDS, "hazard");
  G.hazards.push(h);
}

function updateHazards(dt) {
  // When the main boss dies in here (by fire, by thorns), its fight is over and all hazards with it: G.hazards is a new list
  const list = G.hazards;
  for (let i = list.length - 1; i >= 0 && G.hazards === list; i--) {
    const h = list[i];
    if (h.delay && h.delay > 0) { h.delay -= dt; continue; }
    h.life -= dt;
    const hazard = HAZARDS[h.kind];
    let over = true;
    try { over = hazard.update(h, dt); } catch (err) { reportMistake("hazard", hazard, "update()", err); }
    if (over) list.splice(i, 1);
  }
}

// How far the hero is from the middle of a hazard, and how high above the ground
const heroFrom = (h) => Math.hypot(G.player.x - h.x, G.player.z - h.z);
const heroAbove = () => G.player.y - terrainHeight(G.player.x, G.player.z);
