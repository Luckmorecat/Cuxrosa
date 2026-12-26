"use strict";

/* Turns the models of the content files (see defineModel) into meshes, and draws them: a model is a list of stiff parts that
   move against each other. One without parts is a single part. */

function buildAllModels(engine) {
  const M = {}, baked = []; // meshes of all parts
  let triangles = 0;
  for (const name in MODEL_BUILDERS) {
    const { model, def } = MODEL_BUILDERS[name];
    try { M[name] = buildModel(name, model, baked, def); } catch (err) {
      throw new Error(`The model "${name}" has an error${err.part ? ` in its part "${err.part}"` : ""}: ${err.message}`, { cause: err });
    }
  }
  const meshes = engine.loadModels(baked);
  for (const name in M) for (const part of M[name].parts) part.mesh = meshes[part.mesh];
  for (const b of baked) triangles += b.indices.length / 3;
  M.terrain = groundMesh();
  engine.loadTerrain(M.terrain);
  M._totalAssetTris = triangles + M.terrain.count / 3;
  return M;
}

/* Returns {
     name, def (the definition that brought it), parts: [{ name, mesh, on (index or -1), at, free, pose,
                                                           rows, drawn, hidden (all three from arrange()) }],
     pose, poses     the function of the model, and what it gets: name of a part -> its Pose, and `whole`
     tris, min, max  triangles and extent when it stands still
     middle, reach } for the ball around it that decides whether it is in sight */
function buildModel(name, model, baked, def = null) {
  const simple = typeof model === "function";
  const rig = {
    name, def, parts: [], pose: simple ? waddle : model.pose || null, poses: { whole: new Pose() },
    tris: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], middle: 0, reach: 0,
  };
  const meshOf = {}, corners = [];
  for (const [id, part] of Object.entries(simple ? { body: { build: model } } : model.parts)) {
    if (part.build) {
      const mb = new MeshBuilder();
      try {
        part.build(mb);
        if (!mb.triangles.length) throw new Error("it has no shapes");
      } catch (err) { if (!simple) err.part = id; throw err; }
      meshOf[id] = baked.length;
      baked.push(mb.bake());
    } else meshOf[id] = meshOf[part.same];
    const mesh = meshOf[id], rows = new Float32Array(12);
    const made = {
      name: id, mesh, on: part.on ? rig.parts.findIndex((p) => p.name === part.on) : -1, at: part.at || [0, 0, 0],
      free: Boolean(part.free), pose: rig.poses[id] = new Pose(), hidden: false,
      rows, drawn: part.turned ? new Float32Array(12) : rows, // half around is only the mesh, not what hangs on the part
    };
    rig.parts.push(made);
    rig.tris += baked[mesh].indices.length / 3;
  }
  // Its size, standing still
  place(0, 0, 0, 0, 0, 0, 1);
  arrange(rig);
  for (const { mesh, drawn: r } of rig.parts) {
    const { vertices, count } = baked[mesh], places = new Float32Array(vertices);
    for (let i = 0; i < count * 6; i += 6) {
      const p = [0, 4, 8].map((k) => r[k] * places[i] + r[k + 1] * places[i + 1] + r[k + 2] * places[i + 2] + r[k + 3]);
      corners.push(p);
      for (let k = 0; k < 3; k++) { rig.min[k] = Math.min(rig.min[k], p[k]); rig.max[k] = Math.max(rig.max[k], p[k]); }
    }
  }
  rig.middle = (rig.min[1] + rig.max[1]) / 2;
  for (const p of corners) rig.reach = Math.max(rig.reach, Math.hypot(p[0], p[1] - rig.middle, p[2]));
  rig.reach = rig.reach * 1.25 + 0.15; // moving parts and the outline
  return rig;
}

/* ---------- Poses ----------
   How a part, or the whole model, is moved away from where it is attached. Everything is back at 0 (sizes at 1) before each
   call of pose(). */
class Pose {
  constructor() { this.reset(); Object.seal(this); } // a misspelled field is a mistake then, and not just without effect
  reset() {
    this.x = this.y = this.z = this.rx = this.ry = this.rz = 0;
    this.sx = this.sy = this.sz = 1;
    this.hidden = false;
  }
  moved() { return this.x !== 0 || this.y !== 0 || this.z !== 0 || this.rx !== 0 || this.ry !== 0 || this.rz !== 0 || this.sx !== 1 || this.sy !== 1 || this.sz !== 1; }
  // Flat (below 1) or stretched (above 1), as if made of rubber
  squash(k) { this.sy = k; this.sx = this.sz = 1 / Math.sqrt(k); }
}

// What a model without parts does by itself: it sways from one foot to the other.
function waddle(p, s) { p.whole.rz = Math.sin(s.phase) * 0.09 * Math.min(1, s.speed); }

/* What a pose function gets as `s`, see MODEL in game/definitions.js. There is only one, filled in again for each. */
const poseState = {
  e: null, time: 0, phase: 0, speed: 0, windup: 0, charging: false, attack: 0,
  airborne: false, rising: false, sliding: false, stunned: false, shielded: false, slowed: false, hurt: 0,
  // For what a pose wants to remember, for example to get softly from one to the next. It never gets into the rules
  get memory() {
    let m = poseMemory.get(this.e);
    if (!m) poseMemory.set(this.e, m = {});
    return m;
  },
};
const poseMemory = new WeakMap();

/* 1 at the moment of an attack, then down to 0. The rules do not say when, but it shows: the time until the next attack goes
   up, or a foe is at the hero while he is hurt. He is safe for a moment then, and p.invuln goes up. */
const ATTACK_TIME = 0.3;
const lastAttacks = new WeakMap(); // foe -> { cooldown, safe, at }
function attackOf(e) {
  const p = G.player;
  let last = lastAttacks.get(e);
  if (!last) lastAttacks.set(e, last = { cooldown: e.atkCd, safe: p.invuln, at: -1 });
  if (e.atkCd > last.cooldown + 0.05 || (p.invuln > last.safe + 0.05 && touchesHero(e, p))) last.at = fxTime;
  last.cooldown = e.atkCd; last.safe = p.invuln;
  const since = fxTime - last.at;
  return last.at < 0 || since < 0 ? 0 : Math.max(0, 1 - since / ATTACK_TIME);
}

// A little further than in the rules: both have moved on since then
const touchesHero = (e, p) => Math.hypot(p.x - e.x, p.z - e.z) < e.radius + p.radius + 0.6 && Math.abs(p.y - e.y) < e.def.contactHeight;

function stateOfFoe(e, rig) {
  const s = poseState;
  s.e = e; s.time = fxTime; s.phase = e.bob;
  s.speed = Math.min(1.5, Math.sqrt(e.vx * e.vx + e.vz * e.vz) / Math.max(0.1, e.speed));
  s.windup = e.state === "windup" ? clamp(1 - e.stateTimer / e.windupTime, 0, 1) : 0;
  s.charging = e.state === "charge";
  s.attack = rig.pose === waddle ? 0 : attackOf(e);
  s.airborne = s.rising = s.sliding = false;
  s.stunned = e.state === "stunned"; s.shielded = Boolean(e.shielded); s.slowed = e.slowTimer > 0;
  s.hurt = Math.min(1, e.flash * 8);
  return s;
}
/* The rules let go of the ground at every little bump of a slope, some ten times per second. For the eye the hero runs on: it is
   only a jump when he goes up fast, or is well above the ground. */
const looksAirborne = (p) => !p.grounded && (p.vy > 2 || p.y - terrainHeight(p.x, p.z) > 0.35);
function stateOfHero(p) {
  const s = poseState;
  s.e = p; s.time = fxTime; s.phase = p.walkPhase;
  s.speed = Math.min(1.5, Math.sqrt(p.vx * p.vx + p.vz * p.vz) / Math.max(0.1, G.stats.moveSpeed));
  s.windup = 0; s.charging = false;
  s.attack = 0;
  for (let i = 0; i < G.slashes.length; i++) { const sl = G.slashes[i]; s.attack = Math.max(s.attack, sl.life / sl.maxLife); }
  s.airborne = looksAirborne(p); s.rising = p.vy > 0; s.sliding = p.sliding;
  s.stunned = s.shielded = s.slowed = false;
  s.hurt = Math.min(1, p.flash * 6);
  return s;
}

/* ---------- Matrices ----------
   3 rows of 4 numbers. The order is the same everywhere: size, then rz, rx, ry, then the place. */
function setRows(o, x, y, z, rx, ry, rz, sx, sy, sz) {
  let a = 1, b = 0, c = 1, d = 0, e = 1, f = 0;
  if (rx) { a = Math.cos(rx); b = Math.sin(rx); }
  if (ry) { c = Math.cos(ry); d = Math.sin(ry); }
  if (rz) { e = Math.cos(rz); f = Math.sin(rz); }
  o[0] = (c * e + d * b * f) * sx; o[1] = (d * b * e - c * f) * sy; o[2] = d * a * sz; o[3] = x;
  o[4] = a * f * sx; o[5] = a * e * sy; o[6] = -b * sz; o[7] = y;
  o[8] = (c * b * f - d * e) * sx; o[9] = (d * f + c * b * e) * sy; o[10] = c * a * sz; o[11] = z;
}
function multiplyRows(o, a, b) {
  for (let r = 0; r < 12; r += 4) {
    const x = a[r], y = a[r + 1], z = a[r + 2];
    o[r] = x * b[0] + y * b[4] + z * b[8];
    o[r + 1] = x * b[1] + y * b[5] + z * b[9];
    o[r + 2] = x * b[2] + y * b[6] + z * b[10];
    o[r + 3] = x * b[3] + y * b[7] + z * b[11] + a[r + 3];
  }
}

/* ---------- Drawing ----------
   place(...), then drawModel(...). The first says where, the second what and how. */
const target = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
function place(x, y, z, rx, ry, rz, sx, sy = sx, sz = sx) {
  target.x = x; target.y = y; target.z = z;
  target.rx = rx; target.ry = ry; target.rz = rz;
  target.sx = sx; target.sy = sy; target.sz = sz;
}

// Is any of the model in sight at that place? Before anything is worked out: most things are behind the camera
function modelInSight(rig) {
  const t = target, size = Math.max(t.sx, t.sy, t.sz);
  if (t.rx || t.rz) return engine.inSight(t.x, t.y, t.z, (rig.reach + Math.abs(rig.middle)) * size);
  return engine.inSight(t.x, t.y + rig.middle * t.sy, t.z, rig.reach * size);
}

const rootRows = new Float32Array(12), ownRows = new Float32Array(12), wholeRows = new Float32Array(12);

// Puts the parts of a model where its poses say.
function arrange(rig) {
  const t = target, { whole } = rig.poses, { parts } = rig;
  let root = rootRows;
  setRows(rootRows, t.x, t.y, t.z, t.rx, t.ry, t.rz, t.sx, t.sy, t.sz);
  if (whole.moved()) {
    setRows(ownRows, whole.x, whole.y, whole.z, whole.rx, whole.ry, whole.rz, whole.sx, whole.sy, whole.sz);
    multiplyRows(wholeRows, rootRows, ownRows);
    root = wholeRows;
  }
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i], { pose: p, at, rows, drawn } = part, from = part.on < 0 ? root : parts[part.on].rows;
    part.hidden = p.hidden || (part.on >= 0 && parts[part.on].hidden);
    if (p.moved() || part.free) {
      setRows(ownRows, at[0] + p.x, at[1] + p.y, at[2] + p.z, p.rx, p.ry, p.rz, p.sx, p.sy, p.sz);
      multiplyRows(rows, from, ownRows);
      if (part.free) { // the place comes from what it hangs on, the direction does not
        const x = rows[3], y = rows[7], z = rows[11];
        ownRows[3] = ownRows[7] = ownRows[11] = 0;
        multiplyRows(rows, root, ownRows);
        rows[3] = x; rows[7] = y; rows[11] = z;
      }
    } else {
      const x = at[0], y = at[1], z = at[2];
      for (let r = 0; r < 12; r += 4) {
        const a = from[r], b = from[r + 1], c = from[r + 2];
        rows[r] = a; rows[r + 1] = b; rows[r + 2] = c;
        rows[r + 3] = a * x + b * y + c * z + from[r + 3];
      }
    }
    if (drawn !== rows) for (let r = 0; r < 12; r += 4) { drawn[r] = -rows[r]; drawn[r + 1] = rows[r + 1]; drawn[r + 2] = -rows[r + 2]; drawn[r + 3] = rows[r + 3]; }
  }
}

const brokenPoses = new Set();
function runPose(rig, state) {
  const { poses, parts } = rig;
  poses.whole.reset();
  for (let i = 0; i < parts.length; i++) parts[i].pose.reset();
  if (!state || !rig.pose || brokenPoses.has(rig.name)) return;
  try {
    rig.pose(poses, state);
    checkPose("whole", poses.whole);
    for (let i = 0; i < parts.length; i++) checkPose(parts[i].name, parts[i].pose);
  } catch (err) { // it stands still from now on, but the game goes on
    brokenPoses.add(rig.name);
    reportMistake("model", rig.def, "pose()", new Error(`${err.message} (its parts: ${parts.map((p) => p.name).join(", ")})`, { cause: err }));
    runPose(rig, null);
  }
}
function checkPose(name, p) {
  const numbers = Number.isFinite(p.x + p.y + p.z + p.rx + p.ry + p.rz + p.sx + p.sy + p.sz);
  if (numbers && p.sx > 0 && p.sy > 0 && p.sz > 0) return;
  if (numbers) {
    const field = ["sx", "sy", "sz"].find((k) => !(p[k] > 0));
    throw new Error(`${name}.${field} is ${p[field]}, but a size must be above 0 (to mirror a part give it "same" and "turned", to leave it out set "hidden")`);
  }
  const field = ["x", "y", "z", "rx", "ry", "rz", "sx", "sy", "sz"].find((k) => !Number.isFinite(p[k]));
  throw new Error(`${name}.${field} is ${describe(p[field])}`);
}

const AS_IT_IS = [1, 1, 1], DARK = [0, 0, 0];
/* rig: entry of `models`. lines: up to this distance it gets an outline.
   tint: 0 to 2 per colour, 1 = as it is. flash: how white it is. glow: light of its own, lineGlow: how much the outline takes of
   it. state: from stateOfFoe() or stateOfHero(), without it the model stands still. */
function drawModel(rig, lines, tint = AS_IT_IS, flash = 0, glow = DARK, lineGlow = 0, state = null) {
  if (!modelInSight(rig)) return;
  const { parts } = rig, pass = engine.distanceTo(target.x, target.y + rig.middle, target.z) < lines ? LINED : PLAIN;
  const color = packBytes(tint[0] / 2, tint[1] / 2, tint[2] / 2, flash), shine = packBytes(glow[0], glow[1], glow[2], lineGlow);
  runPose(rig, state);
  arrange(rig);
  for (let i = 0; i < parts.length; i++) if (!parts[i].hidden) engine.put(parts[i].mesh, pass, parts[i].drawn, color, shine);
}
// See-through, drawn after everything solid. adds: how much it only adds light. dense: 1 at its edge, 0 in the middle, 0.5 everywhere
function drawGlow(rig, tint, opacity, adds, dense) {
  if (!modelInSight(rig)) return;
  const { parts } = rig, color = packBytes(tint[0] / 2, tint[1] / 2, tint[2] / 2, opacity), mode = packBytes(adds, dense, 0, 0);
  arrange(rig);
  for (let i = 0; i < parts.length; i++) engine.put(parts[i].mesh, GLOWING, parts[i].drawn, color, mode);
}
