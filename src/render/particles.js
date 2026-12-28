"use strict";

/* Short effects: playEffect("explosion", x, y, z) starts one, and it ends by itself. What it consists of is a list of rows, see
   defineEffect() in game/definitions.js and src/content/effects.js.

   Every spark, flame and puff takes a place in a pool that never grows: when it is full, a new one takes the place of the
   oldest. Nothing is created while the game runs. A spark flies on a curve that is known when it starts, so it is not moved
   from step to step: its age says where it is, at any moment between two steps, too.

   The rules only start effects. Nothing here ever changes G, and chance comes from fxRandom(), so how a run goes does not
   depend on the effects or on their level. */
const PARTICLES = [90, 160, 240]; // most at a time, for each level of the effects
const MOST_PARTICLES = PARTICLES[2];
const floats = () => new Float32Array(MOST_PARTICLES);
const particles = {
  row: new Array(MOST_PARTICLES).fill(null), // what it is, null: nobody has this place
  x: floats(), y: floats(), z: floats(),     // where it started. One that follows the hero: seen from him
  vx: floats(), vy: floats(), vz: floats(),  // how fast
  age: floats(), life: floats(),             // seconds. Below 0 it still waits
  size: floats(), seed: floats(), turn: floats(),
  calm: new Uint8Array(MOST_PARTICLES),      // 1: it must not flash, see mayFlash() in fx.js
  color: new Array(MOST_PARTICLES).fill(DARK), bright: new Array(MOST_PARTICLES).fill(DARK),
  next: 0,             // where to look for a free place first
  started: new Map(),  // effect -> how often in this step
};
// The shield of the main boss: seconds since it went up, light of the last hit from 1 to 0, and the way to its place
const shield = { age: 9, hit: 0, rest: 0, toX: 0, toZ: 1 }; // rest: seconds until the next hit may light it up

/* Options, all of them can be left out:
     size            everything about it is so many times larger, places and speeds as well. The rows of most effects are written
                     for a radius of 1 metre, so this is the radius
     color, bright   for the rows that have no colours of their own
     count           for the rows with `share`: how many sparks there are in all
     toX, toZ        the way that sparks fly, for the rows with a `spread`
     speed, life     factors for all rows */
const NO_OPTIONS = {}, EFFECT_OPTIONS = ["size", "color", "bright", "count", "toX", "toZ", "speed", "life"];
function playEffect(id, x, y, z, options = NO_OPTIONS) {
  let { size = 1, color = DARK, bright = color, count = 1, toX = 0, toZ = 0, speed = 1, life = 1 } = options;
  for (const k in options) if (!EFFECT_OPTIONS.includes(k)) throw new Error(`playEffect(): unknown option "${k}" (known: ${EFFECT_OPTIONS.join(", ")})`);
  const effect = findUsed("playEffect()", id, EFFECTS, "effect"), times = (particles.started.get(effect) || 0) + 1;
  if (times > effect.most) return; // a hundred hits at once are not a hundred times as pretty
  particles.started.set(effect, times);
  if (typeof color === "string") color = toRgb(color); // both ways to write one, as in a definition
  if (typeof bright === "string") bright = toRgb(bright);
  const way = Math.atan2(toX, toZ), level = engine.look.effects, calm = effect.flash && !mayFlash(effect.flash, size) ? 1 : 0;
  for (const row of effect.rows) {
    if (row.level > level) continue;
    const large = row.upTo ? Math.min(size, row.upTo) : size, n = row.share === undefined ? row.count : Math.max(1, Math.round(count * row.share)), start = fxRandom();
    for (let i = 0; i < n; i++) {
      // Evenly around, but not quite
      const a = way + ((i + start + (fxRandom() - 0.5) * 0.7) / n % 1 - 0.5) * row.spread, sin = Math.sin(a), cos = Math.cos(a);
      const out = between(row.speed) * large * speed, own = n > 1 ? 0.8 + fxRandom() * 0.4 : 1, p = particles, k = freePlace(level);
      p.row[k] = row;
      p.x[k] = x + sin * row.wide * large; p.y[k] = y + row.high * large; p.z[k] = z + cos * row.wide * large;
      if (row.follow) { p.x[k] -= G.player.x; p.y[k] -= G.player.y; p.z[k] -= G.player.z; }
      p.vx[k] = sin * out; p.vy[k] = between(row.up) * large * speed; p.vz[k] = cos * out;
      p.age[k] = -row.wait; p.life[k] = row.life * own * life;
      p.size[k] = own * large; p.seed[k] = fxRandom(); p.turn[k] = fxRandom() * 6.28; p.calm[k] = calm;
      p.color[k] = row.color || color; p.bright[k] = row.bright || (row.color ? row.color : bright);
    }
  }
}
const between = (range) => range[0] + (range[1] - range[0]) * fxRandom();
function freePlace(level) {
  const p = particles, room = PARTICLES[level];
  for (let i = 0; i < room; i++) {
    const k = (p.next + i) % room;
    if (!p.row[k]) { p.next = (k + 1) % room; return k; }
  }
  const k = p.next % room; // all are taken since a full round, so this is one of the oldest
  p.next = (k + 1) % room;
  return k;
}

// A simple burst of splinters in one colour
function spawnParticles(x, y, z, color, count, speed = 8, life = 0.45, scale = 0.25) {
  playEffect("burst", x, y, z, { color: toRgb(color), count, speed: speed / 8, life: life / 0.45, size: scale / 0.25 });
}

function raiseShield() { shield.age = shield.hit = shield.rest = 0; }
// Something bounced off, coming from (x, z). The dome is so large that each wave is a flash, see mayFlash() in fx.js
function hitShield(e, x, z) {
  if (shield.rest > 0) return;
  shield.hit = 1; shield.rest = FLASH_GAP; shield.toX = x - e.x; shield.toZ = z - e.z;
}

// Time goes on for all of them, by one step
function passEffects(dt) {
  const { row, age, life, started } = particles;
  for (let k = 0; k < MOST_PARTICLES; k++) if (row[k] && (age[k] += dt) >= life[k]) row[k] = null;
  started.clear();
  shield.age = Math.min(9, shield.age + dt);
  shield.hit = Math.max(0, shield.hit - dt / 0.4);
  shield.rest = Math.max(0, shield.rest - dt);
}
// For a new run
function clearEffects() {
  particles.row.fill(null);
  particles.next = 0;
  particles.started.clear();
  shield.age = 9; shield.hit = shield.rest = 0;
  clearFlashes();
  crowd.share = 0;
}
const countParticles = () => particles.row.reduce((n, row) => n + (row ? 1 : 0), 0);

/* Draws those of one layer. Between two steps the picture shows a moment before the end of the last one, see smooth.js. */
function putParticles(layer) {
  const p = particles, back = isBetweenSteps() ? ahead : 0, level = engine.look.effects, hero = G.player;
  for (let k = 0; k < MOST_PARTICLES; k++) {
    const row = p.row[k];
    if (!row || LAYERS[row.kind] !== layer || row.level > level || p.age[k] < 0) continue;
    const secs = Math.max(0, p.age[k] - back), { follow } = row;
    putRow(row, p.x[k] + (follow ? hero.x : 0), p.y[k] + (follow ? hero.y : 0), p.z[k] + (follow ? hero.z : 0), p.vx[k], p.vy[k], p.vz[k],
      secs, p.life[k], p.size[k], p.seed[k], p.turn[k], p.color[k], p.bright[k], p.calm[k]);
  }
}
