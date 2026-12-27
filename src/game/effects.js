"use strict";

/* What fades by itself: damage numbers, slash arcs and lightning bolts. And the short stop at a big moment. Sparks, smoke and
   flames are in src/render/particles.js: playEffect() starts them, updateEffects() moves their time on. */

function addFloat(x, y, z, text, color, big = false) {
  if (G.floats.length > 48) G.floats.shift();
  G.floats.push({ x, y, z, text, color, big, life: big ? 0.88 : 0.62, maxLife: big ? 0.88 : 0.62 });
}

/* The game holds its breath for an instant when something big happens: no steps, so nothing in the rules changes. Dragging the
   camera, the shaking, sounds and screens go on. It has to stay rare, in a crowd it would feel like a slow device: what can
   happen often only counts when the last stop is some time ago. */
const SHORT_STOP = 0.04, LONG_STOP = 0.06; // seconds, but it takes whole steps: 3 are 50 ms, 4 are 67 ms
const STOPS_APART = 3; // seconds of play

function hitPause(seconds, always = false) {
  if (!always && G.elapsed < G.nextHitPause) return;
  hitstopTimer = Math.max(hitstopTimer, seconds);
  G.nextHitPause = G.elapsed + STOPS_APART;
}

function updateEffects(dt) {
  const s = G, p = s.player;
  for (let i = s.slashes.length - 1; i >= 0; i--) {
    s.slashes[i].life -= dt;
    s.slashes[i].x = p.x; s.slashes[i].y = p.y + 1.15; s.slashes[i].z = p.z;
    if (s.slashes[i].life <= 0) s.slashes.splice(i, 1);
  }
  for (let i = s.bolts.length - 1; i >= 0; i--) {
    s.bolts[i].life -= dt;
    if (s.bolts[i].life <= 0) s.bolts.splice(i, 1);
  }
  passEffects(dt);
  for (let i = s.floats.length - 1; i >= 0; i--) {
    s.floats[i].life -= dt;
    s.floats[i].y += dt * 2.5;
    if (s.floats[i].life <= 0) s.floats.splice(i, 1);
  }
}

