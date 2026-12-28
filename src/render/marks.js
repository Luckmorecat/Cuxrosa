"use strict";

/* Everything that lies on the ground: shadows, rings, danger zones. The graphics card lays the marks over the hills, see
   MARK_VERTEX in shaders.js; here it only gets their place and size.

   Warnings look the same in every graphics setting, and each has exactly the size of what it warns of. Red, orange and yellow
   on the ground mean danger. What helps the hero is blue, white, violet or green, and lies below everything that can hurt him.

   What the numbers of an instance mean here:
     x, z, yaw, kind     half width (ring: inner radius), half length (outer radius), progress, life
     seed, strength (fire: how much larger than its circle it is. blast: 1 if it must not flash), lean, height (the last two only for devices that cannot bend marks: how the ground lies there)
     tint: main colour, flash: opacity, glow: colour of the bright lines */
const MARK = { zone: 1, aura: 2, shockwave: 3, meteor: 4, fire: 5, blast: 6, lane: 7, border: 8 };
const markNumbers = new Float32Array(12);

// Skips what is out of sight. `reach`: radius in which it lies, around the middle or around (atX, atZ)
function putMark(mesh, kind, x, z, yaw, a, b, reach, progress, life, seed, strength, color, opacity, bright, atX = x, atZ = z) {
  const y = groundAt(atX, atZ), m = markNumbers;
  if (!engine.inSight(atX, y, atZ, reach + 1.5)) return;
  m[0] = x; m[1] = z; m[2] = yaw; m[3] = kind;
  m[4] = a; m[5] = b; m[6] = progress; m[7] = life;
  m[8] = seed; m[9] = strength; m[10] = m[11] = 0;
  if (!engine.canBend) lean(m, atX, y, atZ, reach / 2);
  engine.put(mesh, PLAIN, m, packBytes(color[0] / 2, color[1] / 2, color[2] / 2, opacity), packBytes(bright[0], bright[1], bright[2], 0));
}

/* The flat mark in `m` gets the lean and height that fit the ground best, measured `d` metres around the middle. Both slopes go
   into one number: 12 bits each, from -2 to 2. */
function lean(m, x, y, z, d) {
  const e = groundAt(x + d, z), w = groundAt(x - d, z), s = groundAt(x, z + d), n = groundAt(x, z - d);
  const bits = (slope) => Math.round(clamp(slope + 2, 0, 3.99) * 1024), a = bits((e - w) / (2 * d)), b = bits((s - n) / (2 * d));
  m[10] = a * 4096 + b;
  m[11] = y * 0.5 + (e + w + s + n) * 0.125 - (x - m[0]) * (a / 1024 - 2) - (z - m[1]) * (b / 1024 - 2); // below the point that it turns around
}

const SHADOW = [0.1, 0.1, 0.26];
function putShadow(x, z, radius, opacity = 0.42) {
  putMark(engine.marks.shadow, 0, x, z, 0, radius, radius, radius, 0, 0, 0, 0, SHADOW, opacity, DARK);
}

// Round marks. Large ones are drawn as a ring, so that their empty middle costs nothing
function putRound(kind, x, z, r, progress, life, seed, strength, color, opacity, bright) {
  putMark(engine.marks.patch, kind, x, z, 0, r, r, r, progress, life, seed, strength, color, opacity, bright);
}
function putRing(kind, x, z, inside, outside, color, opacity, bright) {
  const { ring, arc } = engine.marks, from = Math.max(0, inside);
  if (engine.canBend) { putMark(ring, kind, x, z, 0, from, outside, outside, 0, 1, 0, 0, color, opacity, bright); return; }
  // Too large to be flat as a whole: short pieces, each as the ground lies there
  const middle = (from + outside) / 2, reach = outside * ARC + outside - from;
  for (let i = 0; i < ARCS; i++) {
    const yaw = i * ARC;
    putMark(arc, kind, x, z, yaw, from, outside, reach, 0, 1, 0, 0, color, opacity, bright, x + Math.sin(yaw) * middle, z + Math.cos(yaw) * middle);
  }
}

// It opens fast and slows down. At the end it is as large as `r`
function putBlast(x, z, r, left, calm, color, opacity, bright) {
  putRound(MARK.blast, x, z, r, 1 - left, left, 0, calm, color, opacity, bright);
}

/* Usual colours of what hurts the hero, and of the fire that he makes himself. Pure red harms people with epilepsy soonest, so the
   filling is a red with less than 80% red light in it, however many marks lie over each other. It is dark, because a light one with so
   little red is pink and looks harmless. More blue than green, because sand in the evening is orange. The line is golden and not pale:
   as easy to see, but less light that comes and goes */
const DANGER = { fill: [0.86, 0.28, 0.38], bright: [1, 0.72, 0.16] };
const MAGIC_FIRE = { fill: [0.55, 0.24, 1], bright: [1, 0.97, 0.86] };

const FLAMES = 1.25; // the longest flames leave the circle of a burning patch by that much, others stay inside

/* Marks of hazards, by name. (h, left, color, bright): the hazard, and how much of its time is left, from 1 to 0. Which hazard
   has which mark is in its definition, see defineHazard() in game/definitions.js. */
const HAZARD_MARKS = {
  shockwave: (h, left, color, bright) => putRing(MARK.shockwave, h.x, h.z, h.r - WAVE_REACH, h.r + WAVE_REACH, color, 1, bright),
  lane(h, left, color, bright) {
    const half = Math.max(h.len, h.runs || 0) / 2; // runs: how far the foe really comes, see startCharge()
    putMark(engine.marks.lane, MARK.lane, h.x + Math.sin(h.ang) * half, h.z + Math.cos(h.ang) * half, h.ang, h.width / 2, half, half + h.width, 1 - left, left, 0, 0, color, 1, bright);
  },
  meteor: (h, left, color, bright) => putRound(MARK.meteor, h.x, h.z, h.r, 1 - left, left, 0, 0, color, 1, bright),
  blast: (h, left, color, bright) => putBlast(h.x, h.z, h.r - Math.min(h.r * 0.2, 0.9) * left * left, left, calmOf(h, h.r), color, 1, bright),
  fire(h, left, color, bright) {
    const r = h.r * FLAMES;
    putMark(engine.marks.patch, MARK.fire, h.x, h.z, 0, r, r, r, 1 - left, left, (h.x * 0.37 + h.z * 0.71) % 1, FLAMES, color, 1, bright);
  },
};

function putHazards(list, hurts) {
  for (let i = 0; i < list.length; i++) {
    const h = list[i], def = HAZARDS[h.kind];
    if (def.hurts !== hurts || h.delay > 0) continue;
    HAZARD_MARKS[def.mark](h, h.maxLife ? clamp(h.life / h.maxLife, 0, 1) : 1, def.color, def.bright);
  }
}
