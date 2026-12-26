"use strict";

/* Draws one frame: the 3D scene, then the 2D overlay and the minimap on top. */

// The only way to draw. Between two steps of the game, G holds the values for this very moment: see smooth.js.
function renderScene() { if (!engine.lost) withSmoothState(drawScene); }

const fxCanvas = document.getElementById("fx-canvas");
const fxCtx = fxCanvas.getContext("2d");

function resizeFx() {
  const dpr = Math.min(window.devicePixelRatio || 1, engine ? (engine.quality === "high" ? 1.5 : 1) : 1);
  fxCanvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
  fxCanvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
  fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
const WHITE = [1, 1, 1];

// Where the camera is and which point it looks at, for this frame
const view = { x: 0, y: 0, z: 0, atX: 0, atY: 0, atZ: 0 };

function placeCamera() {
  if (appMode === "start") {
    const a = menuTime * 0.16;
    view.x = Math.sin(a) * 34;
    view.z = Math.cos(a) * 34 - 8;
    view.y = terrainHeight(view.x, view.z) + 16;
    view.atX = 0; view.atY = 3; view.atZ = -10;
    return;
  }
  const p = G.player;
  const sx = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt : 0;
  const sy = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt : 0;
  view.atX = p.x; view.atY = p.y + 1.9; view.atZ = p.z;
  const effDist = (G.mainBossSummoned && !G.mainBossDefeated) ? camDist + 3.2 : camDist;
  const horiz = Math.cos(camPitch) * effDist;
  view.x = p.x + Math.sin(camYaw) * horiz + sx;
  view.z = p.z + Math.cos(camYaw) * horiz;
  view.y = Math.max(terrainHeight(view.x, view.z) + 2.4, view.atY + Math.sin(camPitch) * effDist) + sy;
}

function drawScene() {
  const s = G;
  const isMenu = appMode === "start";
  placeCamera();
  const camX = view.x, camZ = view.z;

  let theme = MAP.themes.day;
  if (!isMenu && s.mainBossSummoned && !s.mainBossDefeated) theme = MAP.themes.boss;
  else if (!isMenu && s.finalSwarm) theme = MAP.themes.swarm;
  const [fogNear, fogFar] = MAP.fog[engine.quality];

  engine.beginFrame(view.x, view.y, view.z, view.atX, view.atY, view.atZ, theme.sky, fogNear, fogFar, 58);

  // Terrain
  engine.drawMesh(models.terrain, 0, 0, 0, 0, 0, 0, 1, 1, 1);

  // Boss Skull Portal
  const pY = terrainHeight(PORTAL_X, PORTAL_Z);
  engine.drawMesh(models.bossPortal, PORTAL_X, pY, PORTAL_Z, 0, PORTAL_YAW, 0, 1, 1, 1, WHITE, 0,
    s.finalSwarm ? [0.25, 0.04, 0.04] : [0.06, 0.01, 0.01]);

  // Trees & Rocks (simple distance culling for low-end mobile)
  const cullDist = engine.quality === "high" ? 105 : 74;
  for (let i = 0; i < s.props.length; i++) {
    const pr = s.props[i];
    if (Math.hypot(pr.x - camX, pr.z - camZ) > cullDist) continue;
    engine.drawMesh(models[PROPS[pr.kind].mesh], pr.x, pr.y, pr.z, 0, pr.ry, 0, pr.sc, pr.sc, pr.sc);
  }

  // Clay pots
  for (let i = 0; i < s.pots.length; i++) {
    const pot = s.pots[i];
    if (!pot.alive || Math.hypot(pot.x - camX, pot.z - camZ) > cullDist) continue;
    engine.drawMesh(models.clayPot, pot.x, pot.y, pot.z, 0, i * 0.7, 0, 1, 1, 1);
  }

  // Charge Shrines
  const tNow = performance.now() * 0.001;
  for (let i = 0; i < s.shrines.length; i++) {
    const sh = s.shrines[i];
    engine.drawMesh(models.shrine, sh.x, sh.y, sh.z, 0, tNow * 0.25, 0, 1, 1, 1,
      sh.used ? [0.55, 0.55, 0.58] : WHITE, 0, sh.used ? null : [0.04, 0.16, 0.10]);
  }

  // Chests
  for (let i = 0; i < s.chests.length; i++) {
    const c = s.chests[i];
    if (c.opened) continue;
    const by = c.y + (c.free ? Math.abs(Math.sin(c.bob)) * 0.35 : 0);
    engine.drawMesh(models.chest, c.x, by, c.z, 0, c.ry, 0, c.free ? 1.2 : 1, c.free ? 1.2 : 1, c.free ? 1.2 : 1,
      c.free ? [1.15, 1.05, 0.65] : WHITE, 0, c.free ? [0.22, 0.16, 0.02] : null);
  }

  // Boss Altars
  for (let i = 0; i < s.altars.length; i++) {
    const a = s.altars[i];
    engine.drawMesh(models.altar, a.x, a.y, a.z, 0, tNow * 0.6, 0, 1, 1, 1,
      a.done ? [0.5, 0.55, 0.6] : WHITE, 0, a.done ? null : [0.06, 0.22, 0.38]);
  }

  // Player
  if (!isMenu) {
    const p = s.player;
    const hop = p.grounded && !p.sliding ? Math.abs(Math.sin(p.walkPhase)) * 0.16 : 0;
    const invBlink = p.invuln > 0 && (Math.floor(p.invuln * 18) & 1) ? 0.35 : 0;
    const scX = 1 / Math.sqrt(Math.max(0.5, p.squashY));
    engine.drawMesh(models[s.hero.mesh], p.x, p.y + hop, p.z, p.sliding ? -0.35 : 0, p.yaw, 0, scX, p.squashY, scX,
      WHITE, Math.max(p.flash * 5, invBlink));
  }

  // Enemies, Mini-Bosses & Main Boss
  for (let i = 0; i < s.enemies.length; i++) {
    const e = s.enemies[i];
    if (e.dead) continue;
    const waddle = Math.abs(Math.sin(e.bob)) * e.def.waddle;
    const lastPhase = e.isMainBoss && e.phase > 1 && e.phase > e.def.phases.length;
    const em = lastPhase ? [0.35, 0.08, 0.02] :
               e.state === "windup" ? [0.42, 0.08, 0.02] :
               e.slowTimer > 0 ? [0.02, 0.14, 0.24] : null;
    const tint = e.elite ? [1.2, 1.05, 0.65] : WHITE;
    engine.drawMesh(models[e.mesh], e.x, e.y + waddle, e.z, 0, e.yaw, 0, e.scale, e.scale, e.scale, tint, e.flash * 6, em);
    if (e.elite) {
      engine.drawMesh(models.crown, e.x, e.y + e.hTop + 0.35 + Math.sin(e.bob) * 0.1, e.z, 0, tNow * 2, 0, 1, 1, 1, WHITE, 0, [0.3, 0.22, 0]);
    }
  }

  // Gems / Pickups
  for (let i = 0; i < s.gems.length; i++) {
    const g = s.gems[i];
    if (g.kind === "xp") {
      engine.drawMesh(models.gem, g.x, g.y, g.z, 0, g.bob, 0, 0.9, 0.9, 0.9, [0.22, 0.9, 0.45], 0, [0.04, 0.24, 0.10]);
    } else if (g.kind === "gold") {
      engine.drawMesh(models.gem, g.x, g.y, g.z, 0, g.bob * 1.4, 0.4, 0.95, 0.65, 0.95, [1.0, 0.84, 0.18], 0, [0.25, 0.18, 0]);
    } else if (g.kind === "heart" || g.kind === "pow_meat") {
      engine.drawMesh(models.heart, g.x, g.y + 0.2, g.z, 0, g.bob, 0, 1.35, 1.35, 1.35, WHITE, 0, [0.3, 0.04, 0.04]);
    } else {
      engine.drawMesh(models.powerup, g.x, g.y + 0.25, g.z, 0, g.bob * 1.2, 0.2, 1.15, 1.15, 1.15, WHITE, 0, [0.1, 0.25, 0.35]);
    }
  }

  // Projectiles
  for (let i = 0; i < s.projectiles.length; i++) {
    const pr = s.projectiles[i];
    if (pr.kind === "fireball") {
      engine.drawMesh(models.orb, pr.x, pr.y, pr.z, tNow * 8, tNow * 6, 0, 1.2, 1.2, 1.2, [1.0, 0.48, 0.12], 0, [0.45, 0.18, 0]);
    } else if (pr.kind === "banana") {
      engine.drawMesh(models.banana, pr.x, pr.y, pr.z, 0, pr.spin, 0, pr.size, pr.size, pr.size, WHITE, 0, [0.22, 0.18, 0]);
    } else if (pr.kind === "arrow") {
      engine.drawMesh(models.arrow, pr.x, pr.y, pr.z, 0, Math.atan2(pr.vx, pr.vz), 0, 1, 1, 1, WHITE, 0, [0.28, 0.08, 0.04]);
    } else {
      engine.drawMesh(models.orb, pr.x, pr.y, pr.z, 0, tNow * 6, 0, 1.2, 1.2, 1.2, [1.0, 0.25, 0.18], 0, [0.42, 0.08, 0.04]);
    }
  }

  // Particles
  for (let i = 0; i < s.particles.length; i++) {
    const pt = s.particles[i];
    const k = clamp(pt.life / pt.maxLife, 0, 1);
    engine.drawMesh(models.cube, pt.x, pt.y, pt.z, pt.rx, pt.ry, 0, pt.sc * k, pt.sc * k, pt.sc * k, pt.col, 0, [pt.col[0]*0.25, pt.col[1]*0.25, pt.col[2]*0.25]);
  }

  /* -------- Transparent Pass -------- */
  engine.setTransparentPass(true);

  // Ground contact shadows
  if (!isMenu) {
    const p = s.player;
    const pgy = terrainHeight(p.x, p.z) + 0.08;
    const pSh = clamp(1.15 - (p.y - pgy) * 0.06, 0.45, 1.15);
    engine.drawMesh(models.shadowDisc, p.x, pgy, p.z, 0, 0, 0, pSh, 1, pSh, WHITE, 0, null, 0.36);
  }
  for (let i = 0; i < s.enemies.length; i++) {
    const e = s.enemies[i];
    if (e.dead) continue;
    const sr = e.radius * 1.15;
    engine.drawMesh(models.shadowDisc, e.x, terrainHeight(e.x, e.z) + 0.06, e.z, 0, 0, 0, sr, 1, sr, WHITE, 0, null, 0.32);
  }

  // Shrine rings & vertical beacons
  for (let i = 0; i < s.shrines.length; i++) {
    const sh = s.shrines[i];
    if (sh.used) continue;
    engine.drawMesh(models.ring, sh.x, sh.y + 0.16, sh.z, 0, 0, 0, sh.r, 1, sh.r, [0.18, 0.92, 0.58], 0, [0.08, 0.3, 0.16], 0.55);
    engine.drawMesh(models.beam, sh.x, sh.y, sh.z, 0, 0, 0, 0.55, 22, 0.55, [0.2, 0.95, 0.6], 0, [0.1, 0.35, 0.2], 0.14);
  }
  // Golden chest beacon
  for (let i = 0; i < s.chests.length; i++) {
    const c = s.chests[i];
    if (!c.opened && c.free) {
      engine.drawMesh(models.beam, c.x, c.y, c.z, 0, 0, 0, 0.45, 18, 0.45, [1.0, 0.85, 0.2], 0, [0.3, 0.22, 0], 0.18);
    }
  }
  // Portal ring & beacon
  if (!s.mainBossSummoned) {
    engine.drawMesh(models.ring, PORTAL_X, pY + 0.18, PORTAL_Z, 0, 0, 0, 6.2, 1, 6.2, [0.95, 0.25, 0.22], 0, [0.35, 0.04, 0.04], 0.52);
    engine.drawMesh(models.beam, PORTAL_X, pY, PORTAL_Z, 0, 0, 0, 1.35, 34, 1.35, [0.95, 0.2, 0.18], 0, [0.35, 0.04, 0.04], 0.16);
  } else if (!s.mainBossDefeated) {
    engine.drawMesh(models.ring, PORTAL_X, pY + 0.3, PORTAL_Z, 0, 0, 0, BOSS_ARENA_R, 1, BOSS_ARENA_R, [0.95, 0.42, 0.1], 0, [0.3, 0.1, 0], 0.45);
  }

  // Boss Altars rings & boss shield dome
  for (let i = 0; i < s.altars.length; i++) {
    const a = s.altars[i];
    if (a.done) continue;
    engine.drawMesh(models.ring, a.x, a.y + 0.2, a.z, 0, 0, 0, a.r, 1, a.r, [0.22, 0.78, 1.0], 0, [0.06, 0.28, 0.42], 0.65);
    engine.drawMesh(models.beam, a.x, a.y, a.z, 0, 0, 0, 0.55, 22, 0.55, [0.22, 0.78, 1.0], 0, [0.06, 0.28, 0.42], 0.18);
  }
  const mboss = s.enemies.find(e => e.isMainBoss && !e.dead && e.shielded);
  if (mboss) {
    const dome = mboss.def.shield;
    engine.drawMesh(models.dome, mboss.x, mboss.y + dome.y, mboss.z, 0, tNow * 0.9, 0, dome.r, dome.h, dome.r, [0.22, 0.76, 1.0], 0, [0.1, 0.32, 0.48], 0.34);
  }

  // Bonk Aura ring
  if (!isMenu && s.weapons.aura) {
    const r = weaponSize(s.weapons.aura, WEAPONS.aura.range);
    const p = s.player;
    engine.drawMesh(models.ring, p.x, p.y + 0.22, p.z, 0, 0, 0, r, 1, r, [0.99, 0.85, 0.25], 0, [0.28, 0.22, 0], 0.28 + s.auraPulse * 0.3);
  }

  // Sword slashes
  for (let i = 0; i < s.slashes.length; i++) {
    const sl = s.slashes[i];
    const k = sl.life / sl.maxLife;
    const sc = (sl.range / 3.25) * (1.08 - k * 0.12);
    engine.drawMesh(models.swordSlash, sl.x, sl.y, sl.z, 0, sl.yaw - Math.PI * 0.5, 0, sc, 1, sc, [1, 0.96, 0.7], 0.2, [0.35, 0.28, 0.08], k * 0.85);
  }

  // Lightning bolts
  for (let i = 0; i < s.bolts.length; i++) {
    const b = s.bolts[i];
    const k = b.life / b.maxLife;
    engine.drawMesh(models.bolt, b.x, b.y, b.z, 0, i * 1.3, 0, 1.2 * k + 0.3, 1.3, 1.2 * k + 0.3, [1, 1, 0.8], 0.5, [0.6, 0.55, 0.2], k);
  }

  // Hazards & telegraphs
  for (let i = 0; i < s.hazards.length; i++) {
    const h = s.hazards[i];
    if (h.delay && h.delay > 0) continue;
    if (h.kind === "shockwave") {
      const a = clamp(h.life / 1.6, 0.25, 0.85);
      engine.drawMesh(models.ring, h.x, h.y, h.z, 0, 0, 0, h.r, 1, h.r, [1.0, 0.45, 0.08], 0, [0.55, 0.16, 0], a);
    } else if (h.kind === "lane") {
      const cx = h.x + Math.sin(h.ang) * (h.len * 0.5);
      const cz = h.z + Math.cos(h.ang) * (h.len * 0.5);
      const pulse = 0.35 + 0.3 * Math.sin(tNow * 24);
      engine.drawMesh(models.cube, cx, terrainHeight(cx, cz) + 0.16, cz, 0, h.ang, 0, h.width, 0.08, h.len, [0.95, 0.15, 0.12], 0, [0.45, 0.05, 0.02], pulse);
    } else if (h.kind === "meteor") {
      const prog = 1 - clamp(h.life / h.maxLife, 0, 1);
      engine.drawMesh(models.ring, h.x, h.y, h.z, 0, 0, 0, h.r, 1, h.r, [0.98, 0.2, 0.12], 0, [0.5, 0.06, 0.02], 0.72);
      engine.drawMesh(models.disc, h.x, h.y + 0.03, h.z, 0, 0, 0, h.r * prog, 1, h.r * prog, [0.98, 0.35, 0.12], 0, [0.4, 0.08, 0], 0.42);
      // Falling rock visual
      const my = h.y + (1 - prog) * 26;
      engine.drawMesh(models.orb, h.x, my, h.z, tNow * 5, tNow * 4, 0, 1.8, 1.8, 1.8, [0.95, 0.32, 0.1], 0, [0.45, 0.12, 0], 0.95);
    } else if (h.kind === "blast") {
      const k = clamp(h.life / h.maxLife, 0, 1);
      engine.drawMesh(models.disc, h.x, h.y, h.z, 0, 0, 0, h.r * (1.15 - k * 0.4), 1, h.r * (1.15 - k * 0.4), [1, 0.6, 0.15], 0, [0.5, 0.2, 0], k * 0.6);
    } else if (h.kind === "firepatch") {
      const k = clamp(h.life / h.maxLife, 0, 1);
      engine.drawMesh(models.disc, h.x, h.y, h.z, 0, 0, 0, h.r, 1, h.r, [1, 0.38, 0.08], 0, [0.5, 0.12, 0], k * 0.5);
    }
  }
  engine.setTransparentPass(false);

  // 2D Overlay & Minimap
  renderOverlay(isMenu);
  if (!isMenu) renderMinimap();
}
