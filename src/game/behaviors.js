"use strict";

/* Building blocks for the update() of foes and bosses. `aim` is the way from the foe to the player, see
   definitions.js. Attacks announce themselves: a lane or a circle on the ground, or a wave that can be jumped.
   ..._OPTIONS list what a block takes, [TYPE, default] is optional. A wrong or missing option is reported on screen. */

/* ---------- Moving ---------- */
function face(e, aim) { e.yaw = Math.atan2(aim.nx, aim.nz); }

// Straight at the player. grip: how fast it changes direction; boost: factor on the speed.
function chase(e, dt, aim, grip, boost = 1) {
  e.vx = lerp(e.vx, aim.nx * aim.speed * boost, dt * grip);
  e.vz = lerp(e.vz, aim.nz * aim.speed * boost, dt * grip);
}

// Comes closer than `far`, backs off when nearer than `near` (at the share `back` of its speed), circles in between.
const KEEP_OPTIONS = { near: NUMBER, far: NUMBER, back: NUMBER, circle: NUMBER, grip: POSITIVE };
function keepDistance(e, dt, aim, options) {
  const { near, far, back, circle, grip } = checkOptions("keepDistance", options, KEEP_OPTIONS);
  const want = aim.dist > far ? 1 : aim.dist < near ? -back : 0;
  e.vx = lerp(e.vx, aim.nx * aim.speed * want + (want === 0 ? -aim.nz * circle : 0), dt * grip);
  e.vz = lerp(e.vz, aim.nz * aim.speed * want + (want === 0 ? aim.nx * circle : 0), dt * grip);
}

/* ---------- Charge ----------
   One object describes the attack and goes to both functions. */
const CHARGE_OPTIONS = {
  windup: POSITIVE,               // seconds of warning
  len: POSITIVE, width: POSITIVE, // of the red lane. len: at least speed * time. The lane is drawn longer if the way needs it
  drag: NUMBER,                   // slows it down while it winds up, 0.8 = 20% per tick
  speed: POSITIVE, time: POSITIVE,
  rest: NUMBER,                   // seconds until the next attack
};
// boost: factor on the speed of this one charge. runCharge() needs the same
function startCharge(e, aim, charge, windup = charge.windup, boost = 1) {
  checkOptions("startCharge", charge, CHARGE_OPTIONS);
  checkNumbers("startCharge", { windup, boost });
  const { len, width, drag, speed, time } = charge;
  if (len < speed * time - 1e-6) throw new Error(`startCharge(): "len" is ${len}, but it runs ${(speed * time).toFixed(1)} metres (speed * time). It would hurt where no lane has warned`);
  e.state = "windup"; e.stateTimer = e.windupTime = windup;
  e.chargeDx = aim.nx; e.chargeDz = aim.nz; e.chargeBoost = boost;
  // Its real way until the charge is over. It still slides while it winds up, and it runs for up to two ticks more than `time`
  let runs = speed * boost * (time + 2 * TICK), slides = Math.max(0, e.vx * aim.nx + e.vz * aim.nz);
  for (let t = windup; t > 0; t -= TICK) { runs += slides * TICK; slides *= drag; }
  addHazard({
    kind: "lane", x: e.x, y: terrainHeight(e.x, e.z) + 0.1, z: e.z, ang: Math.atan2(aim.nx, aim.nz),
    len, runs, width, life: windup, maxLife: windup,
  });
}

// Call it first in update(). Returns "busy" while the foe winds up or charges, "done" on the tick the charge ends, else "".
function runCharge(e, dt, charge, boost = 1) {
  if (e.state === "windup") {
    e.stateTimer -= dt;
    e.vx *= charge.drag; e.vz *= charge.drag;
    if (e.stateTimer <= 0) {
      if (boost > e.chargeBoost + 1e-6) throw new Error(`runCharge(): "boost" is ${boost}, but startCharge() got ${e.chargeBoost}. It would hurt where no lane has warned`);
      e.state = "charge"; e.stateTimer = charge.time;
      e.vx = e.chargeDx * charge.speed * boost; e.vz = e.chargeDz * charge.speed * boost;
    }
    return "busy";
  }
  if (e.state !== "charge") return "";
  e.stateTimer -= dt;
  if (e.stateTimer > 0) return "busy";
  e.state = "chase"; e.atkCd = charge.rest;
  return "done";
}

/* ---------- Attacks ---------- */
// A ring that runs outwards from the foe, to jump over. r: where it starts, delay: seconds until it starts.
const WAVE_OPTIONS = { r: [POSITIVE, 2], maxR: POSITIVE, speed: POSITIVE, dmg: NUMBER, life: POSITIVE, delay: [NUMBER, 0] };
function shockwave(e, options) {
  const { r, maxR, speed, dmg, life, delay } = checkOptions("shockwave", options, WAVE_OPTIONS);
  addHazard({ kind: "shockwave", x: e.x, y: terrainHeight(e.x, e.z) + 0.15, z: e.z, r, maxR, speed, dmg, hit: false, life, delay });
}

// Rocks that hit the marked circles after `life` seconds. The first `direct` aim at the player, the others up to spread / 2 beside.
const METEOR_OPTIONS = { spread: NUMBER, direct: [NUMBER, 0], r: POSITIVE, life: POSITIVE, dmg: NUMBER };
function meteors(count, options) {
  checkNumbers("meteors", { count });
  const { spread, direct, r, life, dmg } = checkOptions("meteors", options, METEOR_OPTIONS);
  for (let i = 0; i < count; i++) {
    const x = G.player.x + (i < direct ? 0 : (Math.random() - 0.5) * spread);
    const z = G.player.z + (i < direct ? 0 : (Math.random() - 0.5) * spread);
    addHazard({ kind: "meteor", x, y: terrainHeight(x, z) + 0.12, z, r, life, maxLife: life, dmg });
  }
}

// One projectile along (dirX, dirZ). from: height above the feet, life: seconds, r: size. color: if not the usual one
const isFoeShot = (v) => Boolean(SHOTS[v]) && SHOTS[v].hurts === "hero";
const FOE_SHOT = { // the shots are only known once everything is loaded
  get name() { return oneOf(...Object.keys(SHOTS).filter(isFoeShot)).name; },
  check(v, path, say) { if (!isFoeShot(v)) say(`"${path}" must be ${this.name}, but it is ${describe(v)}`); },
};
const SHOT_OPTIONS = { kind: FOE_SHOT, color: [COLOR], from: NUMBER, speed: POSITIVE, dmg: NUMBER, life: POSITIVE, r: POSITIVE };
function shoot(e, dirX, dirZ, shot) {
  checkNumbers("shoot", { dirX, dirZ });
  checkOptions("shoot", shot, SHOT_OPTIONS);
  addShot({
    kind: shot.kind, color: shot.color, fromPlayer: false,
    x: e.x, y: e.y + shot.from, z: e.z,
    vx: dirX * shot.speed, vy: 0, vz: dirZ * shot.speed,
    dmg: shot.dmg, life: shot.life, r: shot.r,
  });
}
// `count` shots around the direction to the player, `gap` radians apart.
function shootFan(e, aim, count, gap, shot) {
  checkNumbers("shootFan", { count, gap });
  const middle = Math.atan2(aim.nx, aim.nz);
  for (let i = 0; i < count; i++) {
    const a = middle + (i - (count - 1) * 0.5) * gap;
    shoot(e, Math.sin(a), Math.cos(a), shot);
  }
}
// `count` shots in all directions, starting at an angle.
function shootRing(e, start, count, shot) {
  checkNumbers("shootRing", { start, count });
  for (let i = 0; i < count; i++) {
    const a = start + (i / count) * Math.PI * 2;
    shoot(e, Math.sin(a), Math.cos(a), shot);
  }
}

// `count` foes within spread / 2 of this one. Fewer or none if the field is full, see MOST_FOES.
function summonFoes(e, id, count, spread) {
  checkNumbers("summonFoes", { count, spread });
  for (let i = 0; i < count && regularFoes() < MOST_FOES.finalSwarm; i++) spawnFoe(id, e.x + (Math.random() - 0.5) * spread, e.z + (Math.random() - 0.5) * spread);
}
