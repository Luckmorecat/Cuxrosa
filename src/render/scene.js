"use strict";

/* Draws one picture: what of the state G is where and in which colours. How it gets on the screen is in engine.js, the effects
   are in fx.js, the marks on the ground in marks.js, the 2D layer on top in overlay.js and minimap.js. */

// The only way to draw. Between two steps of the game, G holds the values for this very moment: see smooth.js.
function renderScene() { if (!engine.lost) withSmoothState(drawScene); }

const fxCanvas = document.getElementById("fx-canvas");
const fxCtx = fxCanvas.getContext("2d");
/* Is anything on the 2D layer? Whoever draws on it sets this, else it stays there for good. While the layer is empty nobody
   touches it: a canvas that has changed is work for the browser, even if it was only cleared. */
let fxUsed = false;

function resizeFx() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5); // in every graphics setting, so that text stays sharp
  fxCanvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
  fxCanvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
  fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/* Seconds that everything has moved that is only drawn: clouds, spinning things, pulses, the change of light. It stands still with
   the game. It starts over after ten minutes, because graphics cards cannot count small steps of large numbers. */
let fxTime = 0;
function passFxTime(dt) { fxTime = (fxTime + dt) % 600; }

// Chance for the picture. Not Math.random(): the rules use that, and drawing must never change what happens
let fxSeed = 1;
function fxRandom() {
  fxSeed = fxSeed * 16807 % 2147483647;
  return fxSeed / 2147483647;
}

// Where the camera is and which point it looks at, for this frame
const view = { x: 0, y: 0, z: 0, atX: 0, atY: 0, atZ: 0 };

function placeCamera() {
  if (appMode === "start") {
    // Around a place in front of the portal, first with a view of it: on a large map it would be lost in the fog from the middle
    const x = Math.sin(PORTAL_YAW), z = Math.cos(PORTAL_YAW), away = Math.min(44, Math.hypot(PORTAL_X - MAP.spawn.x, PORTAL_Z - MAP.spawn.z) * 0.85), a = PORTAL_YAW + menuTime * 0.16;
    view.atX = PORTAL_X + x * (away - 2); view.atY = 1; view.atZ = PORTAL_Z + z * (away - 2);
    view.x = PORTAL_X + x * away + Math.sin(a) * 34;
    view.z = PORTAL_Z + z * away + Math.cos(a) * 34;
    view.y = drawnHeight(view.x, view.z) + 16;
    return;
  }
  const p = G.player; // the line to him comes before the shaking, or what is like glass would flicker with it
  const sx = shakeAmt > 0 ? (fxRandom() - 0.5) * shakeAmt : 0;
  const sy = shakeAmt > 0 ? (fxRandom() - 0.5) * shakeAmt : 0;
  view.atX = p.x; view.atY = p.y + 1.9; view.atZ = p.z;
  const effDist = (G.mainBossSummoned && !G.mainBossDefeated) ? camDist + 3.2 : camDist;
  const horiz = Math.cos(camPitch) * effDist;
  view.x = p.x + Math.sin(camYaw) * horiz + sx;
  view.z = p.z + Math.cos(camYaw) * horiz;
  view.y = Math.max(drawnHeight(view.x, view.z) + 2.4, view.atY + Math.sin(camPitch) * effDist) + sy;
  aimSight(view.x - sx, view.y - sy, view.z, p.x, heightOfHero(p), p.z);
}

/* ---------- What things look like ----------
   tint: a factor for the colours. glow: light of its own, mostly along the edge. line: how much the outline takes of the glow */
const STATES = {
  elite: { tint: [1.08, 0.98, 0.82], glow: [1, 0.78, 0.1], line: 1 },
  // It is about to charge: its outline is light, then red, because for some players red is as dark as any other. Its body hardly
  // changes, or five golems would be a flash
  windupLight: { tint: [1.28, 0.86, 0.8], glow: [1, 0.72, 0.6], line: 1 },
  windup: { tint: [1.25, 0.82, 0.78], glow: [1, 0.16, 0.08], line: 0.8 },
  /* No more than that: a hundred foes that turn white together, or their outlines, would harm players with epilepsy. The line is grey
     blue and not white, because on Hard foes live longer, so more of them are hit again and again */
  hit: { glow: [0.56, 0.6, 0.74], line: 0.5, flash: 0.2 },
  slowed: { tint: [0.75, 0.95, 1.25], glow: [0.2, 0.7, 1], line: 0.4 },
  lastPhase: { tint: [1, 1, 1], glow: [1, 0.3, 0.05], line: 0.7 },
  usual: { tint: [1, 1, 1], glow: [0, 0, 0], line: 0 },
};
const CROWN_AT = 0.2, ABOVE_CROWN = 1.15, ABOVE_HEAD = 0.45; // metres above the head: the crown of an elite, health bars with and without it
const USED = [0.55, 0.55, 0.6];
const GOLDEN = { glow: [1, 0.75, 0.15], line: 0.5 };
/* What lies on the ground. size: of its model. flat: it swings to and fro in front of the camera, because one could not see it
   from the side; the others turn. */
const PICKUPS = {
  xp: { mesh: "gem", size: 0.95 }, gold: { mesh: "coin", size: 0.95, flat: true }, heart: { mesh: "heart", size: 1.3, flat: true },
  pow_meat: { mesh: "meat", size: 1.25, flat: true }, pow_magnet: { mesh: "magnet", size: 1.35, flat: true },
  pow_overcharge: { mesh: "bolt", size: 1.35, flat: true }, pow_nuke: { mesh: "bomb", size: 1.25 },
};
const COLORS = {
  gold: [1, 0.84, 0.18], goldGlow: [0.6, 0.4, 0], dangerGlow: [1, 0.16, 0.08],
  zone: [0.12, 0.75, 0.45], zoneBright: [0.7, 1, 0.85], altar: [0.1, 0.55, 0.9], altarBright: [0.75, 0.96, 1],
  portal: [0.85, 0.12, 0.14], portalBright: [1, 0.72, 0.6], aura: [0.3, 0.62, 1], auraBright: [0.93, 0.98, 1],
  border: [1, 0.36, 0.06], borderBright: [1, 0.85, 0.4], nothing: [0, 0, 0],
};

function drawScene() {
  const s = G, isMenu = appMode === "start";
  sight.on = false; sight.front = -Infinity; // unless the camera follows the hero
  placeCamera();
  const fighting = s.mainBossSummoned && !s.mainBossDefeated;
  lighting.update(isMenu ? "day" : fighting ? "boss" : s.finalSwarm ? "swarm" : "day");
  engine.beginFrame(view);
  isLive = fxTime > lastPicture && fxTime - lastPicture < 0.5;
  lastPicture = fxTime;

  noteCrowd(s.hazards);
  putGroundMarks(s, isMenu);
  putPlaces(s);
  if (!isMenu) putHero(s);
  putFoes(s);
  putPickups(s.gems);
  putProjectiles(s, "foes");
  putEffects(s);
  putProjectiles(s, "hero"); // last: for what hurts him there is always room, see putDanger()
  engine.send();

  engine.drawTerrain();
  engine.drawMarks();
  engine.drawFoggyGround();
  engine.drawModels();
  engine.drawPortal();
  engine.drawSky();
  engine.drawGlass();
  engine.drawEffects();
  engine.drawWarnings();
  recorder.part("scene");

  // 2D Overlay & Minimap
  renderOverlay(isMenu);
  if (!isMenu) renderMinimap();
}

function putGroundMarks(s, isMenu) {
  const { shadows } = engine.look, C = COLORS;
  // Shadows. That of the hero gets smaller the higher he jumps
  if (!isMenu) {
    const p = s.player, k = clamp(1.15 - (p.y - terrainHeight(p.x, p.z)) * 0.06, 0.45, 1.15);
    putShadow(p.x, p.z, k, 0.46 * Math.min(1, k));
  }
  for (let i = 0; i < s.enemies.length; i++) { const e = s.enemies[i]; if (!e.dead) putShadow(e.x, e.z, e.radius * 1.15); }
  for (let i = 0; i < s.projectiles.length; i++) { const pr = s.projectiles[i]; putShadow(pr.x, pr.z, 0.45, 0.3); }
  if (shadows.thing) {
    for (let i = 0; i < s.props.length; i++) { const pr = s.props[i]; if (castsShadow(pr)) putShadow(pr.x, pr.z, pr.r * 1.5, 0.34); }
    for (let i = 0; i < s.pots.length; i++) { const pot = s.pots[i]; if (pot.alive && castsShadow(pot)) putShadow(pot.x, pot.z, 0.85, 0.34); }
    for (let i = 0; i < s.chests.length; i++) { const c = s.chests[i]; if (!c.opened && castsShadow(c)) putShadow(c.x, c.z, 1.25, 0.36); }
    for (let i = 0; i < s.gems.length; i++) { const g = s.gems[i]; if (castsShadow(g)) putShadow(g.x, g.z, 0.38, 0.28); }
  }

  // Zones to stand in
  for (let i = 0; i < s.shrines.length; i++) { const sh = s.shrines[i]; if (!sh.used) putRound(MARK.zone, sh.x, sh.z, sh.r, sh.progress, 1, 0, 0, C.zone, 1, C.zoneBright); }
  for (let i = 0; i < s.altars.length; i++) { const a = s.altars[i]; if (!a.done) putRound(MARK.zone, a.x, a.z, a.r, a.progress, 1, 0, 0, C.altar, 1, C.altarBright); }
  if (!s.mainBossSummoned) putRound(MARK.zone, PORTAL_X, PORTAL_Z, PORTAL_REACH, s.portalProgress, 1, 0, 0, C.portal, 1, C.portalBright);
  else if (!s.mainBossDefeated) putRing(MARK.border, PORTAL_X, PORTAL_Z, BOSS_ARENA_R - 0.4, BOSS_ARENA_R + 1.84, C.border, 0.85, C.borderBright);
  if (!isMenu && s.weapons.aura) {
    const { x, z } = s.player, r = weaponSize(s.weapons.aura, WEAPONS.aura.range);
    putMark(engine.marks.halo, MARK.aura, x, z, 0, r, r, r, 0, 1, 0, s.auraPulse, C.aura, 0.9, C.auraBright);
  }

  // What helps the hero, then what hurts him: nothing may cover that
  putHazards(s.hazards, "foes");
  putParticles(LAYERS.blast);
  putHazards(s.hazards, "hero");
}
const castsShadow = (o) => engine.distanceTo(o.x, o.y, o.z) < engine.look.shadows.thing;

// Everything that stands around
function putPlaces(s) {
  const lines = engine.look.lines.thing, C = COLORS;
  for (let i = 0; i < s.props.length; i++) {
    const pr = s.props[i];
    if (!engine.inSight(pr.x, pr.y, pr.z, models._propReach * pr.sc)) continue; // most of them. It takes longer to find out what model it has
    const kinds = PROP_MODELS[pr.kind];
    place(pr.x, pr.y, pr.z, 0, pr.ry, 0, pr.sc);
    drawThing(models[kinds[Math.floor(chance(pr.x * 0.37 + pr.z) * kinds.length)]], lines, stateOfThing());
  }
  for (let i = 0; i < s.pots.length; i++) {
    const pot = s.pots[i];
    if (!pot.alive) continue;
    const dx = pot.x - s.player.x, dz = pot.z - s.player.z, near = Math.max(0, 1 - Math.sqrt(dx * dx + dz * dz) / 3.5); // it shakes when the hero comes
    place(pot.x, pot.y, pot.z, 0, i * 0.7, near && Math.sin(fxTime * 26) * 0.14 * near, 1.1);
    drawThing(models.clayPot, lines, null);
  }
  for (let i = 0; i < s.shrines.length; i++) {
    const sh = s.shrines[i];
    place(sh.x, sh.y, sh.z, 0, i, 0, 1);
    if (sh.used) drawThing(models.shrine, lines, stateOfThing(0, true), DARK, 0, USED);
    else drawThing(models.shrine, lines, stateOfThing(), C.zone);
  }
  for (let i = 0; i < s.chests.length; i++) {
    const c = s.chests[i];
    const open = opening(c);
    if (open === 1) continue;
    const hop = c.free && !open ? Math.abs(Math.sin(c.bob)) : 0;
    place(c.x, c.y, c.z, 0, c.ry, 0, c.free ? 1.2 : 1);
    lift(hop * 0.35);
    if (c.free) drawThing(models.goldenChest, lines, stateOfThing(open), GOLDEN.glow, GOLDEN.line); else drawThing(models.chest, lines, stateOfThing(open));
  }
  for (let i = 0; i < s.altars.length; i++) {
    const a = s.altars[i];
    place(a.x, a.y, a.z, 0, i, 0, 1);
    if (a.done) drawThing(models.altar, lines, stateOfThing(0, true), DARK, 0, USED); else drawThing(models.altar, lines, stateOfThing(), C.altar, 0.3);
  }
  const portalY = terrainHeight(PORTAL_X, PORTAL_Z);
  place(PORTAL_X, portalY, PORTAL_Z, 0, PORTAL_YAW, 0, 1);
  // In the final swarm it is the way out, so its red outline shows from everywhere
  drawThing(models.bossPortal, s.finalSwarm ? Infinity : lines, null, C.portal, s.finalSwarm ? 0.6 : 0);
  putPortalSwirl(s, PORTAL_X, portalY, PORTAL_Z, solidity(models.bossPortal));
}
// Things do not walk, so models without a pose of their own, like trees, need none. That saves time, there are hundreds of them
const drawThing = (rig, lines, state, glow = DARK, lineGlow = 0, tint = AS_IT_IS) => drawModel(rig, lines, tint, 0, glow, lineGlow, rig.pose === waddle ? null : state, SCENERY);

/* Chests open, foes grow when they come, and jump up and vanish when they die. Only the picture knows: for the rules all of that
   happens at once. While the clock stands still, as in many tests, there is nothing of it. */
let lastPicture = 0, isLive = false; // the time of the picture before, and is the clock running?
const since = (at, seconds) => at < 0 || fxTime < at ? 1 : Math.min(1, (fxTime - at) / seconds); // 0 to 1

const OPENING_TIME = 0.75, opened = new WeakMap(); // chest -> since when it is open, -1: too long
function opening(c) {
  if (!c.opened) return 0;
  if (!opened.has(c)) opened.set(c, isLive ? fxTime : -1);
  return Math.max(0.01, since(opened.get(c), OPENING_TIME));
}

// When he has lost, the rules stand still. So he comes down to the ground here
function heightOfHero(p) {
  const fallen = fallenShare(p);
  return fallen ? lerp(p.y, terrainHeight(p.x, p.z), Math.min(1, fallen * 2) ** 2) : p.y;
}
function putHero(s) {
  const p = s.player, tall = 1 + (p.squashY - 1) * 0.4, wide = 1 / Math.sqrt(tall); // his pose does the rest
  const state = stateOfHero(p), { fallen } = state; // when he falls, he stops being white
  const blink = p.invuln > 0 ? 0.35 * Math.abs(Math.sin(p.invuln * 14)) : 0, white = Math.max(p.flash * 5, blink) * Math.max(0, 1 - fallen * 4);
  place(p.x, heightOfHero(p), p.z, 0, p.yaw, 0, wide, tall, wide);
  const lines = engine.look.lines.character ? Infinity : 0;
  drawModel(models[s.hero.mesh], lines, AS_IT_IS, Math.min(0.85, white), DARK, 0, state);
}

// Starts light, so that it can be seen at once, and ends red. A long one goes there and back, but at most twice per second: half
// a dozen golems do that side by side, and not at the same time. More than 3 flashes in a second could be harmful
function windupLook(e) {
  const share = clamp(1 - e.stateTimer / e.windupTime, 0, 0.999), times = Math.max(1, Math.floor(e.windupTime * 2));
  return Math.floor(share * times * 2) % 2 ? STATES.windup : STATES.windupLight;
}
const GROWING_TIME = 0.35, RISING_TIME = 1.1, LEAVING_TIME = 0.26, MOST_LEAVING = 24;
const came = new WeakMap(), leaving = []; // foe -> since when it is there, -1: long enough; [{ foe, at }]
let lastFoes = [], foesNow = []; // of the picture before, and of this one
const isBoss = (e) => e.isMiniBoss || e.isMainBoss;
function growth(e) {
  if (!came.has(e)) came.set(e, isLive ? fxTime : -1);
  const k = isBoss(e) ? 1 : since(came.get(e), GROWING_TIME);
  return k < 1 ? keyed(k, [0, 0.2], [0.7, 1.1], [1, 1]) : 1;
}
// Bosses rise out of the ground in full size: how far above it their feet are, in metres
function rising(e) {
  const k = isBoss(e) ? since(came.get(e), RISING_TIME) : 1;
  return k < 1 ? (e.hTop + 0.4) * keyed(k, [0, -1], [0.25, -0.7], [0.8, 0.03], [1, 0]) : 0;
}
function putLeaving(lines) {
  for (const e of lastFoes) if (e.dead && isLive && leaving.length < MOST_LEAVING) leaving.push({ foe: e, at: fxTime });
  for (let i = leaving.length - 1; i >= 0; i--) {
    const { foe: e, at } = leaving[i], k = since(at, LEAVING_TIME);
    if (k === 1) { leaving.splice(i, 1); continue; }
    const size = e.scale * keyed(k, [0, 1], [0.35, 1.05], [1, 0.05]), tall = 1 + 0.25 * (1 - k), wide = size / Math.sqrt(tall);
    place(e.x, e.y + 0.9 * k * (2 - k), e.z, 0, e.yaw + 2.5 * k, 0, wide, size * tall, wide);
    const { hit } = STATES, lit = k < 0.4; // for 0.1 s the last blow shows like any other
    drawModel(models[e.mesh], lines, AS_IT_IS, hit.flash * (1 - k), lit ? hit.glow : DARK, lit ? hit.line : 0, stateOfThing(0, false, 1), FOE);
  }
}

function putFoes(s) {
  const { character } = engine.look.lines;
  putLeaving(character);
  foesNow.length = 0;
  for (let i = 0; i < s.enemies.length; i++) {
    const e = s.enemies[i];
    if (e.dead) continue;
    const lastPhase = e.isMainBoss && e.phase > 1 && e.phase > e.def.phases.length;
    // A foe that is about to charge matters more than that it is an elite; the crown still says it
    const look = e.state === "windup" ? windupLook(e) : e.elite ? STATES.elite : lastPhase ? STATES.lastPhase : e.slowTimer > 0 ? STATES.slowed : STATES.usual;
    const lines = look.line ? Infinity : character; // an outline that says something is there at any distance
    const rig = models[e.mesh], hop = Math.abs(Math.sin(e.bob)) * e.def.waddle;
    foesNow.push(e);
    const size = e.scale * growth(e); // before rising(), it notes when the foe came
    place(e.x, e.y + rising(e), e.z, 0, e.yaw, 0, size);
    lift(hop);
    // Every hit shows at the outline, only a foe that is about to charge keeps its own. Elites and the king show it not at full strength: many elites
    // near the camera would flash four times in a second. And not at all while it is like glass, because then one sees the lines
    // of all its parts. It gets a hit all the time there, right in front of the hero
    const { hit } = STATES, light = hitLight(e), lit = light > 0.4 && e.state !== "windup" && solidity(rig, true) > 0.7;
    drawModel(rig, lines, look.tint, hit.flash * bodyLight(e, light), lit ? hit.glow : look.glow, lit ? Math.max(hit.line, look.line * 0.65) : look.line, stateOfFoe(e, rig), FOE);
    if (!e.elite) continue;
    place(e.x, e.y + e.hTop + CROWN_AT + Math.sin(e.bob) * 0.06, e.z, 0, fxTime * 2, 0, 1);
    drawModel(models.crown, lines, AS_IT_IS, 0, COLORS.goldGlow, 0, null, FOE);
  }
  [lastFoes, foesNow] = [foesNow, lastFoes];
}

function putPickups(gems) {
  const lines = engine.look.lines.character;
  for (let i = 0; i < gems.length; i++) {
    const g = gems[i], { mesh, size, flat } = PICKUPS[g.kind];
    if (flat) place(g.x, g.y + (size - 0.9) * 0.6, g.z, -0.25, camYaw + 0.8 * Math.sin(g.bob * 0.6), 0, size);
    else place(g.x, g.y + (size - 0.9) * 0.6, g.z, 0, g.bob * 0.6, 0, size);
    drawModel(models[mesh], lines);
  }
}

// The solid part of what flies, fx.js has the rest. What can hurt the hero has a red outline at any distance and lies over all effects
function putProjectiles(s, hurts) {
  const lines = engine.look.lines.character;
  for (let i = 0; i < s.projectiles.length; i++) {
    const pr = s.projectiles[i], shot = SHOTS[pr.kind];
    if (!shot.model || shot.hurts !== hurts) continue;
    const size = modelSize(pr, shot);
    // What spins leans towards the camera, so that its shape shows
    if (shot.spin) place(pr.x, pr.y, pr.z, 0.55, camYaw, 0, size, size, size, shot.spin(pr));
    else place(pr.x, pr.y, pr.z, 0, Math.atan2(pr.vx, pr.vz), 0, size);
    if (hurts === "hero") drawWarning(models[shot.model], AS_IT_IS, COLORS.dangerGlow, 0.8); else drawModel(models[shot.model], lines);
  }
}
