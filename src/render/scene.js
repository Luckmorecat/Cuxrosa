"use strict";

/* Draws one picture: what of the state G is where and in which colours. How it gets on the screen is in engine.js, the effects
   are in fx.js, the marks on the ground in marks.js, the 2D layer on top in overlay.js and minimap.js. */

// The only way to draw. Between two steps of the game, G holds the values for this very moment: see smooth.js.
function renderScene() { if (!engine.lost) withSmoothState(drawScene); }

const fxCanvas = document.getElementById("fx-canvas");
const fxCtx = fxCanvas.getContext("2d");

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
    const a = menuTime * 0.16;
    view.x = Math.sin(a) * 34;
    view.z = Math.cos(a) * 34 - 8;
    view.y = drawnHeight(view.x, view.z) + 16;
    view.atX = 0; view.atY = 3; view.atZ = -10;
    return;
  }
  const p = G.player;
  const sx = shakeAmt > 0 ? (fxRandom() - 0.5) * shakeAmt : 0;
  const sy = shakeAmt > 0 ? (fxRandom() - 0.5) * shakeAmt : 0;
  view.atX = p.x; view.atY = p.y + 1.9; view.atZ = p.z;
  const effDist = (G.mainBossSummoned && !G.mainBossDefeated) ? camDist + 3.2 : camDist;
  const horiz = Math.cos(camPitch) * effDist;
  view.x = p.x + Math.sin(camYaw) * horiz + sx;
  view.z = p.z + Math.cos(camYaw) * horiz;
  view.y = Math.max(drawnHeight(view.x, view.z) + 2.4, view.atY + Math.sin(camPitch) * effDist) + sy;
}

/* ---------- What things look like ----------
   tint: a factor for the colours. glow: light of its own, mostly along the edge. line: how much the outline takes of the glow */
const STATES = {
  elite: { tint: [1.08, 0.98, 0.82], glow: [1, 0.78, 0.1], line: 1 },
  // It is about to charge: its outline is light and red in turns, because for some players red is as dark as any other. Its body
  // hardly changes, or five golems would be a flash
  windupLight: { tint: [1.28, 0.86, 0.8], glow: [1, 0.72, 0.6], line: 1 },
  windup: { tint: [1.25, 0.82, 0.78], glow: [1, 0.16, 0.08], line: 0.8 },
  hit: { glow: [0.75, 1, 1], line: 0.5, flash: 0.2 }, // no more: a hundred foes that turn white together would harm players with epilepsy
  slowed: { tint: [0.75, 0.95, 1.25], glow: [0.2, 0.7, 1], line: 0.4 },
  lastPhase: { tint: [1, 1, 1], glow: [1, 0.3, 0.05], line: 0.7 },
  usual: { tint: [1, 1, 1], glow: [0, 0, 0], line: 0 },
};
const CROWN_AT = 0.2, ABOVE_CROWN = 1.15, ABOVE_HEAD = 0.45; // metres above the head: the crown of an elite, health bars with and without it
const USED = [0.55, 0.55, 0.6];
const GOLDEN = { tint: [1.2, 1.1, 0.72], glow: [1, 0.75, 0.15], line: 0.5 };
const COLORS = {
  gem: [0.22, 0.95, 0.5], gemGlow: [0.05, 0.5, 0.2], gold: [1, 0.84, 0.18], goldGlow: [0.6, 0.4, 0],
  heartGlow: [0.6, 0.05, 0.1], powerGlow: [0.1, 0.45, 0.7], dangerGlow: [1, 0.16, 0.08],
  zone: [0.12, 0.75, 0.45], zoneBright: [0.7, 1, 0.85], altar: [0.1, 0.55, 0.9], altarBright: [0.75, 0.96, 1],
  portal: [0.85, 0.12, 0.14], portalBright: [1, 0.72, 0.6], aura: [0.3, 0.62, 1], auraBright: [0.93, 0.98, 1],
  border: [1, 0.36, 0.06], borderBright: [1, 0.85, 0.4], nothing: [0, 0, 0],
};

function drawScene() {
  const s = G, isMenu = appMode === "start";
  placeCamera();
  const fighting = s.mainBossSummoned && !s.mainBossDefeated;
  lighting.update(isMenu ? "day" : fighting ? "boss" : s.finalSwarm ? "swarm" : "day");
  engine.beginFrame(view);

  putGroundMarks(s, isMenu);
  putPlaces(s);
  if (!isMenu) putHero(s);
  putFoes(s);
  putPickups(s.gems);
  putProjectiles(s, "foes");
  putEffects(s);
  putProjectiles(s, "hero"); // last: for what hurts him there is always room, see putEffects()
  engine.send();

  engine.drawTerrain();
  engine.drawMarks();
  engine.drawModels();
  engine.drawPortal();
  engine.drawSky();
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
  const lines = engine.look.lines.thing, fogEnd = MAP.fog[1] + 6, C = COLORS;
  const hidden = (o) => engine.use.culling && engine.distanceTo(o.x, o.y, o.z) > fogEnd; // nothing but fog is left of it
  for (let i = 0; i < s.props.length; i++) {
    const pr = s.props[i];
    if (hidden(pr)) continue;
    place(pr.x, pr.y, pr.z, 0, pr.ry, 0, pr.sc);
    drawModel(models[PROPS[pr.kind].mesh], lines);
  }
  for (let i = 0; i < s.pots.length; i++) {
    const pot = s.pots[i];
    if (!pot.alive || hidden(pot)) continue;
    place(pot.x, pot.y, pot.z, 0, i * 0.7, 0, 1);
    drawModel(models.clayPot, lines);
  }
  for (let i = 0; i < s.shrines.length; i++) {
    const sh = s.shrines[i];
    if (hidden(sh)) continue;
    place(sh.x, sh.y, sh.z, 0, sh.used ? 0 : fxTime * 0.25, 0, 1);
    if (sh.used) drawModel(models.shrine, lines, USED); else drawModel(models.shrine, lines, AS_IT_IS, 0, C.zone, 0);
  }
  for (let i = 0; i < s.chests.length; i++) {
    const c = s.chests[i];
    if (c.opened || hidden(c)) continue;
    place(c.x, c.y + (c.free ? Math.abs(Math.sin(c.bob)) * 0.35 : 0), c.z, 0, c.ry, 0, c.free ? 1.2 : 1);
    if (c.free) drawModel(models.chest, lines, GOLDEN.tint, 0, GOLDEN.glow, GOLDEN.line); else drawModel(models.chest, lines);
  }
  for (let i = 0; i < s.altars.length; i++) {
    const a = s.altars[i];
    place(a.x, a.y, a.z, 0, a.done ? 0 : fxTime * 0.6, 0, 1);
    if (a.done) drawModel(models.altar, lines, USED); else drawModel(models.altar, lines, AS_IT_IS, 0, C.altar, 0.3);
  }
  const portalY = terrainHeight(PORTAL_X, PORTAL_Z);
  place(PORTAL_X, portalY, PORTAL_Z, 0, PORTAL_YAW, 0, 1);
  // In the final swarm it is the way out, so its red outline shows from everywhere
  drawModel(models.bossPortal, s.finalSwarm ? Infinity : lines, AS_IT_IS, 0, C.portal, s.finalSwarm ? 0.6 : 0);
  putPortalSwirl(s, PORTAL_X, portalY, PORTAL_Z);
}

function putHero(s) {
  const p = s.player, wide = 1 / Math.sqrt(Math.max(0.5, p.squashY));
  const hop = !looksAirborne(p) && !p.sliding ? Math.abs(Math.sin(p.walkPhase)) * 0.16 : 0;
  const blink = p.invuln > 0 && (Math.floor(p.invuln * 18) & 1) ? 0.45 : 0;
  place(p.x, p.y + hop, p.z, p.sliding ? -0.35 : 0, p.yaw, 0, wide, p.squashY, wide);
  const lines = engine.look.lines.character ? Infinity : 0;
  drawModel(models[s.hero.mesh], lines, AS_IT_IS, Math.min(0.85, Math.max(p.flash * 5, blink)), DARK, 0, stateOfHero(p));
}

// Starts light, so that it can be seen at once, and changes there and back at most 3 times per second: more could be harmful
function windupLook(e) {
  const share = clamp(1 - e.stateTimer / e.windupTime, 0, 0.999), times = Math.max(1, Math.floor(e.windupTime * 3));
  return Math.floor(share * times * 2) % 2 ? STATES.windup : STATES.windupLight;
}
function putFoes(s) {
  const { character } = engine.look.lines;
  for (let i = 0; i < s.enemies.length; i++) {
    const e = s.enemies[i];
    if (e.dead) continue;
    const lastPhase = e.isMainBoss && e.phase > 1 && e.phase > e.def.phases.length;
    // A foe that is about to charge matters more than that it is an elite; the crown still says it
    const look = e.state === "windup" ? windupLook(e) : e.elite ? STATES.elite : lastPhase ? STATES.lastPhase : e.slowTimer > 0 ? STATES.slowed : STATES.usual;
    const lines = look.line ? Infinity : character; // an outline that says something is there at any distance
    const rig = models[e.mesh], hop = Math.abs(Math.sin(e.bob)) * e.def.waddle;
    place(e.x, e.y + hop, e.z, 0, e.yaw, 0, e.scale);
    // Every hit shows at the outline, only a foe that is about to charge keeps its own. Elites and the king show it not at full strength: many elites
    // near the camera would flash four times in a second
    const { hit } = STATES, light = hitLight(e), lit = light > 0.4 && e.state !== "windup";
    drawModel(rig, lines, look.tint, hit.flash * bodyLight(e, light), lit ? hit.glow : look.glow, lit ? Math.max(hit.line, look.line * 0.65) : look.line, stateOfFoe(e, rig));
    if (!e.elite) continue;
    place(e.x, e.y + e.hTop + CROWN_AT + Math.sin(e.bob) * 0.06, e.z, 0, fxTime * 2, 0, 1);
    drawModel(models.crown, lines, AS_IT_IS, 0, COLORS.goldGlow, 0);
  }
}

function putPickups(gems) {
  const lines = engine.look.lines.character, C = COLORS;
  for (let i = 0; i < gems.length; i++) {
    const g = gems[i];
    if (g.kind === "xp") {
      place(g.x, g.y, g.z, 0, g.bob, 0, 0.9);
      drawModel(models.gem, lines, C.gem, 0, C.gemGlow, 0);
    } else if (g.kind === "gold") {
      place(g.x, g.y, g.z, 0, g.bob * 1.4, 0.4, 0.95, 0.65, 0.95);
      drawModel(models.gem, lines, C.gold, 0, C.goldGlow, 0);
    } else if (g.kind === "heart" || g.kind === "pow_meat") {
      place(g.x, g.y + 0.2, g.z, 0, g.bob, 0, 1.35);
      drawModel(models.heart, lines, AS_IT_IS, 0, C.heartGlow, 0);
    } else {
      place(g.x, g.y + 0.25, g.z, 0, g.bob * 1.2, 0.2, 1.15);
      drawModel(models.powerup, lines, AS_IT_IS, 0, C.powerGlow, 0);
    }
  }
}

// The solid part of what flies, fx.js has the rest. What can hurt the hero has a red outline at any distance and lies over all effects
function putProjectiles(s, hurts) {
  const lines = engine.look.lines.character;
  for (let i = 0; i < s.projectiles.length; i++) {
    const pr = s.projectiles[i], shot = SHOTS[pr.kind];
    if (!shot.model || shot.hurts !== hurts) continue;
    const size = modelSize(pr, shot);
    place(pr.x, pr.y, pr.z, 0, shot.spin ? shot.spin(pr) : Math.atan2(pr.vx, pr.vz), 0, size);
    if (hurts === "hero") drawWarning(models[shot.model], AS_IT_IS, COLORS.dangerGlow, 0.8); else drawModel(models[shot.model], lines);
  }
}
