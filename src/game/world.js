"use strict";

/* The active map: its numbers, its ground, and the things placed on it at the start of a run. */

let MAP = null; // the definition, set by useMap()
// Its numbers that are needed all over the game, every tick. Read them, never assign them.
let ARENA_RADIUS = 0, PORTAL_X = 0, PORTAL_Z = 0, PORTAL_YAW = 0, BOSS_ARENA_R = 0;

function useMap(map) {
  if (map === MAP) return;
  MAP = map;
  ARENA_RADIUS = map.radius;
  PORTAL_X = map.portal.x;
  PORTAL_Z = map.portal.z;
  PORTAL_YAW = Math.atan2(map.spawn.x - PORTAL_X, map.spawn.z - PORTAL_Z); // it faces the spawn point
  BOSS_ARENA_R = map.portal.arena;
  if (models) rebuildTerrain();
}

/* ---------- Ground ---------- */
function terrainHeight(x, z) {
  const h = MAP.height(x, z);
  // Not a number: whatever stands there would vanish without a word, and the whole picture with the hero
  if (!Number.isFinite(h) && Number.isFinite(x + z)) throw new Error(`map "${MAP.id}": height(${x.toFixed(1)}, ${z.toFixed(1)}) returned ${describe(h)} instead of a number`);
  return h;
}

function terrainNormal(x, z) {
  const e = 0.6;
  const hL = terrainHeight(x - e, z);
  const hR = terrainHeight(x + e, z);
  const hD = terrainHeight(x, z - e);
  const hU = terrainHeight(x, z + e);
  const nx = hL - hR, ny = 2 * e, nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

// Building blocks for a map's height(x, z). Both take the height so far and return the new one.
// Eases the ground to `level` within `radius` of a point `dist` away: for the portal and other flat places.
function flatten(h, dist, radius, level) {
  if (dist >= radius) return h;
  const t = Math.max(0, 1 - dist / radius);
  const s = t * t * (3 - 2 * t);
  return h * (1 - s) + level * s;
}
// The steep edge that closes the arena; r is the distance from the middle.
function rim(h, r, arenaRadius) {
  if (r <= arenaRadius) return h;
  const k = (r - arenaRadius) / 14;
  return h + k * k * 12;
}

/* ---------- Placing shrines, props, pots and chests ----------
   checkMap() in check-content.js relies on the limits below. */
function isClearOf(s, x, z, minPad) {
  if (Math.hypot(x - MAP.spawn.x, z - MAP.spawn.z) < 10 + minPad) return false;
  if (Math.hypot(x - PORTAL_X, z - PORTAL_Z) < 12 + minPad) return false;
  if (Math.hypot(x, z) > ARENA_RADIUS - 4) return false;
  for (let i = 0; i < s.props.length; i++) {
    const p = s.props[i];
    if (Math.hypot(x - p.x, z - p.z) < p.r + minPad) return false;
  }
  for (let i = 0; i < s.shrines.length; i++) {
    if (Math.hypot(x - s.shrines[i].x, z - s.shrines[i].z) < 6 + minPad) return false;
  }
  return true;
}

const randomIn = ([from, to]) => from + Math.random() * (to - from);

// Tries random places until rule.count of them were free. The format is SCATTER in definitions.js.
function scatter(s, rule, place) {
  const [from, to] = rule.dist;
  for (let tries = 0, placed = 0; placed < rule.count && tries < rule.tries; tries++) {
    const a = Math.random() * Math.PI * 2;
    const d = from + (rule.even ? Math.sqrt(Math.random()) : Math.random()) * (to - from);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!isClearOf(s, x, z, rule.clear)) continue;
    place(x, terrainHeight(x, z), z);
    placed++;
  }
}

function generateWorld(s) {
  for (const angle of MAP.shrines.angles) {
    const a = angle + (Math.random() - 0.5) * MAP.shrines.jitter;
    const d = randomIn(MAP.shrines.dist);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    s.shrines.push({ x, y: terrainHeight(x, z), z, progress: 0, used: false, r: 4.5 });
  }
  for (const rule of MAP.props) {
    scatter(s, rule, (x, y, z) => {
      const sc = randomIn(rule.scale);
      s.props.push({ kind: rule.prop, x, y, z, r: PROPS[rule.prop].radius(sc), sc, ry: Math.random() * 6.28 });
    });
  }
  scatter(s, MAP.pots, (x, y, z) => s.pots.push({ x, y, z, alive: true, r: 0.9 }));
  scatter(s, MAP.chests, (x, y, z) => s.chests.push({ x, y, z, free: false, opened: false, ry: Math.random() * 6.28, bob: Math.random() * 6.28 }));
}
