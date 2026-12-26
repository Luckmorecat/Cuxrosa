"use strict";

/* Start-up, the frame loop and a small hook for tests and the console. */

let lastTs = performance.now();
let fpsFrames = 0, fpsAccum = 0, curFps = 60, hudTick = 0;

function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) * 0.001));
  lastTs = ts;
  fpsFrames++; fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    curFps = Math.round(fpsFrames / fpsAccum);
    fpsFrames = 0; fpsAccum = 0;
  }

  advance(dt);
  renderScene();
}

// Everything that moves on by itself. advance(1 / 60) is one tick; the sandbox calls it too, for slow motion and single steps.
function advance(dt) {
  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) $("announce-banner").classList.remove("show");
  }
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) $("relic-toast").classList.remove("show");
  }

  if (appMode === "start") {
    menuTime += dt;
  } else if (appMode === "play") {
    stepGameplay(dt);
    hudTick += dt;
    if (hudTick >= 0.08) { hudTick = 0; updateHUD(curFps); }
  }
}

// Called by the loader (manifest.js) when every file has run.
function init() {
  if (!contentProblems.length) checkContent();
  if (contentProblems.length) { showFatal("Content error", ...contentProblems); return; }
  sfx = new SoundFX();
  try {
    engine = new Engine(glCanvas);
    engine.resize();
    resizeFx();
    useMap(MAPS[DEFAULT_RUN.map]);
    models = buildAllModels(engine);
    G = freshState();
    showRunTexts();
    $("btn-cam").textContent = autoCam ? "AUTO" : "FREE";
    setModeUI("start");
    $("btn-play").textContent = "PLAY";
    for (const id of ["btn-play", "btn-start-gfx", "btn-start-sfx"]) $(id).disabled = false;
    window.addEventListener("resize", () => { engine.resize(); resizeFx(); });
    requestAnimationFrame((ts) => frame(ts)); // by name, the sandbox puts its own loop there
  } catch (err) {
    console.error("Cuxrosa init failed:", err);
    showFatal(engine ? "Cuxrosa could not start" : "WebGL Error", String(err.message || err));
  }
}

// Lightweight verification hook (non-intrusive for players)
window.__GAME__ = {
  start: (choice) => startRun(choice), // { hero: id, map: id }, both optional
  setQuality: (q) => { engine.setQuality(q); resizeFx(); },
  getState: () => ({
    mode: appMode,
    assetTris: models ? models._totalAssetTris : 0,
    drawCalls: engine ? engine.drawCalls : 0,
    level: G ? G.level : 0,
    hp: G ? G.player.hp : 0,
    pos: G ? [Number(G.player.x.toFixed(2)), Number(G.player.y.toFixed(2)), Number(G.player.z.toFixed(2))] : [0,0,0],
    joy: [Number(inputState.joyX.toFixed(2)), Number(inputState.joyY.toFixed(2))],
    joyPtrId,
    camPtrId,
    touchLog: touchDebugEvents.slice(-8),
    camYaw: Number(camYaw.toFixed(3)),
    autoCam,
    enemies: G ? G.enemies.map(e => ({ type: e.type, name: e.name, hp: e.hp, phase: e.phase, shielded: !!e.shielded })) : [],
    altars: G ? G.altars.filter(a => !a.done).length : 0,
    weapons: G ? Object.keys(G.weapons) : [],
    props: G ? G.props.length : 0,
    shrines: G ? G.shrines.length : 0,
    chests: G ? G.chests.length : 0,
    pots: G ? G.pots.length : 0,
  }),
  triggerLevelUp: () => { if (G) { G.level++; recomputeStats(G); openUpgradeModal("level"); } },
  spawnMiniBoss: (n) => { if (G) spawnMiniBoss(n); },
  summonMainBoss: () => { if (G) summonMainBoss(); },
  damageBossToPhase: (phase) => {
    const b = G && G.enemies.find(e => e.isMainBoss && !e.dead);
    if (!b) return;
    b.shielded = false;
    if (phase === 2) { b.phase = 1; damageEnemy(b, b.maxHp * 0.4, 0, 0, 0, false); }
    else if (phase === 3) { b.phase = 2; b.hp = b.maxHp * 0.5; damageEnemy(b, b.maxHp * 0.25, 0, 0, 0, false); }
  },
  clearAltars: () => { if (G && G.altars.length) { G.altars.forEach(a => a.done = true); finishBossAltars(); } },
  killBoss: () => {
    const b = G && G.enemies.find(e => e.isMainBoss && !e.dead);
    if (b) { b.shielded = false; b.phase = 3; damageEnemy(b, 99999, 0, 0, 0, false); }
  },
};

