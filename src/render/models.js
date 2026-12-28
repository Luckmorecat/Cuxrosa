"use strict";

/* Turns the models of the content files (see defineModel) into meshes, and draws them: a model is a list of stiff parts that
   move against each other. One without parts is a single part. */

function buildAllModels(engine) {
  const M = {}, baked = []; // meshes of all parts
  let triangles = 0;
  for (const name in MODEL_BUILDERS) {
    const { model, def } = MODEL_BUILDERS[name];
    try { M[name] = buildModel(name, model, baked, def); } catch (err) {
      throw new Error(`The model "${name}" has an error${err.part ? ` in its part "${err.part}"` : ""}: ${err.message}${lineOf(err)}`, { cause: err });
    }
    const much = tooMuchOf(M[name]);
    if (much) console.warn(`${contentFiles.get(def)}: ${much}`); // it works, but not on every phone
  }
  const meshes = engine.loadModels(baked);
  for (const name in M) for (const part of M[name].parts) part.mesh = meshes[part.mesh];
  for (const b of baked) triangles += b.indices.length / 3;
  M.terrain = groundMesh();
  engine.loadTerrain(M.terrain);
  M._totalAssetTris = triangles + M.terrain.count / 3;
  M._propReach = Math.max(0, ...Object.values(PROP_MODELS).flat().map((name) => M[name].reach + Math.abs(M[name].middle))); // no tree or rock is further than that from its foot
  fitToModels(M);
  return M;
}
// Says what about a model is above MODEL_LIMITS, or nothing
function tooMuchOf({ name, def, tris, parts }) {
  const tables = { hero: HEROES, foe: FOE_DEFS, boss: BOSS_DEFS, prop: PROPS }, kind = Object.keys(tables).find((k) => tables[k][def.id] === def) || "other";
  const { triangles, parts: mostParts, shapes: mostShapes } = MODEL_LIMITS, most = triangles[name] || triangles[kind], shapes = new Set(parts.map((p) => p.mesh)).size;
  const much = [];
  if (tris > most) much.push(`${tris} triangles, but a ${kind} may have ${most}`);
  if (parts.length > mostParts) much.push(`${parts.length} parts, but ${mostParts} is the most`);
  if (shapes > mostShapes) much.push(`${shapes} different shapes of parts, but ${mostShapes} is the most`);
  return much.length ? `the model "${name}" has ${much.join(", and ")}` : "";
}
// What goes with the size of a body: the place of health bar, crown and damage numbers, and the dome of a boss
function fitToModels(M) {
  for (const def of [...Object.values(FOE_DEFS), ...Object.values(BOSS_DEFS)]) {
    if (!def.height) def.height = M[def.mesh].top;
    const h = def.height * def.scale, { min, max } = M[def.mesh], half = Math.max(-min[0], max[0], -min[2], max[2]) * def.scale;
    if (def.role && !def.shield) def.shield = { y: h * 0.43, r: Math.max(h * 0.65, half * 1.05), h: h * 0.7 };
  }
}

/* Returns {
     name, def (the definition that brought it), parts: [{ name, mesh, on (index or -1), at, free, loose, pose,
                                                           rows, drawn, hidden (all three from arrange()) }],
     pose, poses     the function of the model, and what it gets: name of a part -> its Pose, and `whole`
     tris, min, max  triangles, and extent of the parts as they are attached
     top             its height when it stands there in its pose
     high            { midX, midZ, halfX, halfZ }: middle and half the size of what is higher than a step: the gate without its base
     middle, reach } for the ball around it that decides whether it is in sight */
function buildModel(name, model, baked, def = null) {
  const simple = typeof model === "function";
  const rig = {
    name, def, parts: [], pose: simple ? waddle : model.pose || null, poses: { whole: new Pose() },
    tris: 0, min: null, max: null, top: 0, high: null, middle: 0, reach: 0,
  };
  const meshOf = {};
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
      free: Boolean(part.free), loose: part.loose || 0, pose: rig.poses[id] = new Pose(), hidden: false,
      rows, drawn: part.turned ? new Float32Array(12) : rows, // half around is only the mesh, not what hangs on the part
    };
    rig.parts.push(made);
    rig.tris += baked[mesh].indices.length / 3;
  }
  const attached = measure(rig, baked);
  // In its pose. Without one, or if that fails without a real foe, it is as high as its parts
  let standing = attached;
  if (rig.pose) try { rig.pose(rig.poses, { ...STANDING, memory: {} }); standing = measure(rig, baked); } catch (err) { /* it will be reported in the game */ }
  if (!Number.isFinite(standing.max[1])) standing = attached;
  runPose(rig, null);
  Object.assign(rig, { min: attached.min, max: attached.max, top: standing.max[1], high: extentAbove(Math.min(STEP, attached.max[1] * 0.4), attached), middle: (attached.min[1] + attached.max[1]) / 2 });
  const reaches = ({ corners }) => { for (const p of corners) rig.reach = Math.max(rig.reach, Math.hypot(p[0], p[1] - rig.middle, p[2])); };
  reaches(attached); reaches(standing);
  // The poses that reach far. What needs a real foe for them is as large as when it stands
  if (rig.pose) for (const far of [{ soon: 1 }, { windup: 1 }, { attack: 1 }, { attack: 0.5 }, { open: 0.4 }, { fallen: 1 }]) try {
    for (const id in rig.poses) rig.poses[id].reset();
    rig.pose(rig.poses, { ...STANDING, memory: {}, ...far });
    reaches(measure(rig, baked));
  } catch (err) { /* the same */ }
  runPose(rig, null);
  rig.reach = rig.reach * 1.15 + 0.15; // other poses, and the outline
  return rig;
}
const STEP = 1; // metres
function extentAbove(height, { corners }) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, y, z] of corners) if (y >= height) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { midX: (x0 + x1) / 2, midZ: (z0 + z1) / 2, halfX: (x1 - x0) / 2, halfZ: (z1 - z0) / 2 };
}
// Its corners and extent as its parts are now
function measure(rig, baked) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], corners = [];
  place(0, 0, 0, 0, 0, 0, 1);
  arrange(rig);
  for (const { mesh, hidden, drawn: r } of rig.parts) {
    if (hidden) continue;
    const { vertices, count } = baked[mesh], places = new Float32Array(vertices);
    for (let i = 0; i < count * 6; i += 6) {
      const p = [0, 4, 8].map((k) => r[k] * places[i] + r[k + 1] * places[i + 1] + r[k + 2] * places[i + 2] + r[k + 3]);
      corners.push(p);
      for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
    }
  }
  return { min, max, corners };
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

/* For movements in a pose function: goes softly from key to key. keyed(k, [0, -1.5], [0.4, 1.3], [1, 0]) is -1.5 at k = 0, then
   1.3 at k = 0.4, and 0 at the end */
function keyed(k, ...keys) { return betweenKeys(k, keys); }
/* The same for whoever comes in crowds, because keyed() makes its lists anew in every picture. Once, above the definition:
   const ARM = keyframes([0, -1.5], [0.4, 1.3], [1, 0]), and in the pose function ARM(k) */
function keyframes(...keys) {
  betweenKeys(0, keys); // says at once if they are wrong
  return (k) => betweenKeys(k, keys);
}
function betweenKeys(k, keys) {
  let i = 1;
  while (i < keys.length - 1 && k > keys[i][0]) i++;
  const from = keys[i - 1], to = keys[i];
  if (!to || from.length !== 2 || to.length !== 2) throw new Error("keyed() and keyframes() need at least two keys, each with a time and a value: keyed(k, [0, 1.5], [1, 0])");
  const t = clamp((k - from[0]) / (to[0] - from[0]), 0, 1);
  return lerp(from[1], to[1], t * t * (3 - 2 * t));
}

// What a model without parts does by itself: it sways from one foot to the other.
function waddle(p, s) { p.whole.rz = Math.sin(s.phase) * 0.09 * Math.min(1, s.speed); }

/* What a pose function gets as `s`, see MODEL in game/definitions.js. There is only one, filled in again for each. */
const STANDING = {
  e: null, time: 0, phase: 0, speed: 0, turn: 0, windup: 0, charging: false, soon: 0, attack: 0, touch: false, aim: 0, distance: 99,
  airborne: false, rising: false, flip: 0, landed: 0, sliding: false, stunned: false, shielded: false, slowed: false, hurt: 0,
  fallen: 0, open: 0, used: false,
};
// The same for what is no hero and no foe: chests, shrines, altars, and foes that are gone
const thingState = { ...STANDING, memory: {} };
function stateOfThing(open = 0, used = false, hurt = 0) {
  thingState.time = fxTime; thingState.open = open; thingState.used = used; thingState.hurt = hurt;
  return thingState;
}
const poseState = {
  ...STANDING,
  // For what a pose wants to remember, for example since when it does something. It never gets into the rules
  get memory() {
    let m = poseMemory.get(this.e);
    if (!m) poseMemory.set(this.e, m = {});
    return m;
  },
};
const poseMemory = new WeakMap();
// From 1 down to 0 in so many seconds, `at` is when it began
const fading = (at, seconds) => fxTime < at || at < 0 ? 0 : Math.max(0, 1 - (fxTime - at) / seconds);

/* 1 at the moment of an attack, then down to 0. The rules do not say when, but it shows: the time until the next attack goes
   up. A foe that reaches the hero strikes, too, again and again as long as it can touch him. It begins a little earlier than
   it hurts, so that the blow lands in time, also when a harmless touch is about to hurt. A boss does not shortly before an attack,
   or one would not see him announce it. */
const ATTACK_TIME = 0.4, STRIKE_EVERY = 0.55, SOON = 0.55, EARLIER = 0.2;
const lastAttacks = new WeakMap(); // foe -> { cooldown, at, touch }
function strike(s, e) {
  const p = G.player;
  let last = lastAttacks.get(e);
  if (!last) lastAttacks.set(e, last = { cooldown: e.atkCd, at: -1, touch: false });
  const inReach = e.harmless < EARLIER && p.hp > 0 && s.distance < e.radius + p.radius + 1.1 && Math.abs(p.y - e.y) < e.def.contactHeight;
  const strikes = inReach && !(e.def.role && e.atkCd < SOON + ATTACK_TIME) && (last.at < 0 || fxTime < last.at || fxTime - last.at > STRIKE_EVERY);
  const attacks = e.atkCd > last.cooldown + 0.05;
  if (attacks || strikes) { last.at = fxTime; last.touch = !attacks; }
  last.cooldown = e.atkCd;
  s.attack = fading(last.at, ATTACK_TIME);
  s.touch = s.attack > 0 && last.touch;
}

function stateOfFoe(e, rig) {
  const s = poseState, p = G.player;
  s.e = e; s.time = fxTime; s.phase = e.bob;
  s.speed = Math.min(1.5, Math.sqrt(e.vx * e.vx + e.vz * e.vz) / Math.max(0.1, e.speed));
  s.distance = Math.hypot(p.x - e.x, p.z - e.z);
  s.windup = e.state === "windup" ? clamp(1 - e.stateTimer / e.windupTime, 0, 1) : 0;
  s.charging = e.state === "charge";
  s.soon = e.state === "chase" ? clamp(1 - e.atkCd / SOON, 0, 1) : 0;
  strike(s, e);
  s.aim = s.turn = s.flip = s.landed = 0;
  s.airborne = s.rising = s.sliding = false;
  s.stunned = e.state === "stunned"; s.shielded = Boolean(e.shielded); s.slowed = e.slowTimer > 0;
  s.hurt = Math.min(1, e.flash * 8) * (s.windup || s.charging ? 0.2 : 1); // a blow must not hide what it is about to do
  return s;
}

/* The rules let go of the ground at every little bump of a slope, some ten times per second. For the eye the hero runs on: it is
   only a jump when he goes up fast, or is well above the ground. */
const looksAirborne = (p) => !p.grounded && (p.vy > 2 || p.y - terrainHeight(p.x, p.z) > 0.35);
const FLIP_TIME = 0.34, LANDING_TIME = 0.28, FALLING_TIME = 0.7;
const lastSteps = new WeakMap(); // hero -> what he did in the picture before, and since when
function stateOfHero(p) {
  const s = poseState;
  let last = lastSteps.get(p);
  if (!last) lastSteps.set(p, last = { time: fxTime, yaw: p.yaw, turn: 0, jumps: p.jumpsLeft, up: -1, flip: -1, landed: -1, fell: -1 });
  s.e = p; s.time = fxTime; s.phase = p.walkPhase;
  s.speed = Math.min(1.5, Math.sqrt(p.vx * p.vx + p.vz * p.vz) / Math.max(0.1, G.stats.moveSpeed));
  s.windup = s.soon = 0; s.charging = false; s.distance = 0;
  s.attack = s.aim = 0; s.touch = false;
  for (let i = 0; i < G.slashes.length; i++) {
    const sl = G.slashes[i], left = sl.life / sl.maxLife;
    if (left > s.attack) { s.attack = left; s.aim = angDiff(p.yaw, sl.yaw); }
  }
  s.airborne = looksAirborne(p); s.rising = p.vy > 0; s.sliding = p.sliding;
  if (s.airborne) {
    if (last.up < 0) last.up = fxTime;
    if (p.jumpsLeft < last.jumps && fxTime - last.up > 0.05) last.flip = fxTime; // once more, in the air
  } else {
    if (last.up >= 0 && fxTime - last.up > 0.25) last.landed = fxTime;
    last.up = last.flip = -1;
  }
  const passed = fxTime - last.time;
  if (passed > 0) last.turn = clamp(angDiff(last.yaw, p.yaw) / passed / 8, -1, 1);
  last.time = fxTime; last.yaw = p.yaw; last.jumps = p.jumpsLeft;
  s.turn = last.turn;
  s.flip = fading(last.flip, FLIP_TIME); s.landed = fading(last.landed, LANDING_TIME);
  s.stunned = s.shielded = s.slowed = false;
  if (!hasLost(p)) last.fell = -1; else if (last.fell < 0) last.fell = fxTime;
  s.fallen = fallenShare(p);
  s.hurt = hasLost(p) ? 0 : Math.min(1, p.flash * 6);
  return s;
}
const hasLost = (p) => p.hp <= 0 && !G.mainBossDefeated;
// 0 to 1: how far he has fallen over, since the first picture in which he has lost
function fallenShare(p) { const last = lastSteps.get(p); return last && last.fell >= 0 && hasLost(p) ? 1 - fading(last.fell, FALLING_TIME) : 0; }

/* A pose function may go from one pose to the next at once: here each foe gets there softly, within about a tenth of a second.
   Parts that hang loosely take longer, so ears and capes come after the body. */
const USUAL_PACE = 20, QUICK_PACE = 45, LOOSE_PACE = 5; // the higher, the faster
let drawnPoses = new WeakMap(); // foe or hero -> { rig, time, values }
// From now on everybody is at once in the pose that fits. For the sandbox and for tests, where the clock may stand still
function forgetPoses() { drawnPoses = new WeakMap(); }
function soften(rig, s) {
  const { parts, poses } = rig;
  let last = drawnPoses.get(s.e);
  const known = last && last.rig === rig, since = known ? s.time - last.time : -1, goesOn = since >= 0 && since < 0.3;
  if (!known) drawnPoses.set(s.e, last = { rig, time: 0, values: new Float32Array((parts.length + 1) * 9) });
  last.time = s.time;
  const v = last.values, pace = s.attack || s.hurt || s.landed ? QUICK_PACE : USUAL_PACE, stiff = goesOn ? 1 - Math.exp(-since * pace) : 1;
  for (let i = -1, at = 0; i < parts.length; i++, at += 9) {
    const p = i < 0 ? poses.whole : parts[i].pose, loose = i < 0 ? 0 : parts[i].loose;
    const share = goesOn && loose ? 1 - Math.exp(-since * lerp(pace, LOOSE_PACE, loose)) : stiff;
    p.x = v[at] += (p.x - v[at]) * share;
    p.y = v[at + 1] += (p.y - v[at + 1]) * share;
    p.z = v[at + 2] += (p.z - v[at + 2]) * share;
    p.sx = v[at + 3] += (p.sx - v[at + 3]) * share;
    p.sy = v[at + 4] += (p.sy - v[at + 4]) * share;
    p.sz = v[at + 5] += (p.sz - v[at + 5]) * share;
    // The short way around, so that a somersault does not turn back at its end. angDiff() is slow and hardly ever needed
    let x = p.rx - v[at + 6], y = p.ry - v[at + 7], z = p.rz - v[at + 8];
    if (x > Math.PI || x < -Math.PI) x = angDiff(v[at + 6], p.rx);
    if (y > Math.PI || y < -Math.PI) y = angDiff(v[at + 7], p.ry);
    if (z > Math.PI || z < -Math.PI) z = angDiff(v[at + 8], p.rz);
    p.rx = v[at + 6] += x * share;
    p.ry = v[at + 7] += y * share;
    p.rz = v[at + 8] += z * share;
  }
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
   place(...), then drawModel(...). The first says where, the second what and how. lift() between them is for what hops all the
   time. That is only drawn: whether it hides the hero goes by restY, or it would be more and less like glass with every hop. */
const target = { x: 0, y: 0, restY: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, spin: 0 };
// spin: turns it around its own upright axis, however it leans
function place(x, y, z, rx, ry, rz, sx, sy = sx, sz = sx, spin = 0) {
  target.x = x; target.y = target.restY = y; target.z = z;
  target.rx = rx; target.ry = ry; target.rz = rz;
  target.sx = sx; target.sy = sy; target.sz = sz; target.spin = spin;
}
function lift(by) { target.y += by; }

// Can one see any of the model at that place? Before anything is worked out: most things are behind the camera, or lost in the fog
function modelInSight(rig) {
  const t = target, size = Math.max(t.sx, t.sy, t.sz), leans = t.rx || t.rz;
  const y = leans ? t.y : t.y + rig.middle * t.sy, reach = (leans ? rig.reach + Math.abs(rig.middle) : rig.reach) * size;
  return engine.canBeSeen(t.x, y, t.z, reach);
}

const rootRows = new Float32Array(12), ownRows = new Float32Array(12), wholeRows = new Float32Array(12);

// Puts the parts of a model where its poses say.
function arrange(rig) {
  const t = target, { whole } = rig.poses, { parts } = rig;
  let root = rootRows;
  setRows(rootRows, t.x, t.y, t.z, t.rx, t.ry, t.rz, t.sx, t.sy, t.sz);
  if (t.spin) {
    setRows(ownRows, 0, 0, 0, 0, t.spin, 0, 1, 1, 1);
    multiplyRows(wholeRows, rootRows, ownRows);
    rootRows.set(wholeRows);
  }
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
  if (!state || !rig.pose || (rig.pose === waddle && !state.e) || brokenPoses.has(rig.name)) return; // trees do not walk
  try {
    rig.pose(poses, state);
    checkPose("whole", poses.whole);
    for (let i = 0; i < parts.length; i++) checkPose(parts[i].name, parts[i].pose);
    if (state.e) soften(rig, state);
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
   it. state: from stateOfFoe() or stateOfHero(), without it the model stands still. glass: SCENERY is like glass where it hides
   the hero, see sight.js, a FOE also near the camera. It is drawn that way a little before it is no longer solid anywhere, so
   nothing jumps. */
const SCENERY = 1, FOE = 2;
function drawModel(rig, lines, tint = AS_IT_IS, flash = 0, glow = DARK, lineGlow = 0, state = null, glass = 0) {
  if (!modelInSight(rig)) return;
  const { x, sx, sy, sz, z } = target, y = target.y + rig.middle * sy, solid = glass ? solidity(rig, glass === FOE) : 1;
  const like = solid < 1 || (glass === FOE && engine.isNear(x, y, z, rig.reach * Math.max(sx, sy, sz)));
  const lined = engine.distanceTo(x, y, z) < lines, pass = like ? (glass === FOE ? GLASSY : HIDING) : lined ? LINED : PLAIN;
  if (pass === HIDING) {
    noteHiding(x, z);
    if (!lined) lineGlow = 0; // else an outline that nobody has seen before would be there at once, see the shader
  }
  putParts(rig, pass, tint, flash, glow, lineGlow, state, solid);
}
// The same for what can hit the hero: an outline at any distance, and no effect covers it
function drawWarning(rig, tint, glow, lineGlow) { if (modelInSight(rig)) putParts(rig, WARNING, tint, 0, glow, lineGlow, null, 1); }
function putParts(rig, pass, tint, flash, glow, lineGlow, state, solid) {
  const { parts } = rig;
  const color = packBytes(tint[0] / 2, tint[1] / 2, tint[2] / 2, flash), shine = packBytes(glow[0], glow[1], glow[2], lineGlow);
  runPose(rig, state);
  arrange(rig);
  for (let i = 0; i < parts.length; i++) if (!parts[i].hidden) engine.put(parts[i].mesh, pass, parts[i].drawn, color, shine, solid);
}
