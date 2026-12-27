"use strict";

/* Start-up, the frame loop and a small hook for tests and the console. */

const clock = new FrameClock(performance.now());
let fpsFrames = 0, fpsSince = clock.last, curFps = 60, hudTick = 0;

/* Does the work for one picture. The game survives a single error, but if it fails again and again, there has to be a message in
   place of a frozen game. On fast displays there are pictures without a step: they work although every step fails. work()
   returns false for them, so that they do not count as a success. */
const MOST_FAILURES = 20;
let failures = 0; // in a row
function guarded(work) {
  try { if (work() !== false) failures = 0; } catch (err) {
    if (!failures++) console.error(err);
    if (failures === MOST_FAILURES) showFatal("Cuxrosa has stopped", describeError(err), "Reload the page to start again.");
  }
}
// With the file and line of the game, if the browser tells them
function describeError(err) {
  const place = /(src\/[\w./-]+\.js)[^\s)]*?:(\d+)/.exec(err.stack || "");
  return (place ? `${place[1]}, line ${place[2]}: ` : "") + (err.message || err);
}

function frame(ts) {
  if (failures >= MOST_FAILURES) return;
  requestAnimationFrame(frame);
  fpsFrames++;
  if (ts - fpsSince >= 500) {
    curFps = Math.round(fpsFrames / (ts - fpsSince) * 1000);
    fpsFrames = 0; fpsSince = ts;
  }

  const gap = ts - clock.last, dt = clock.next(ts), still = recorder.begin(ts);
  let steps = 0;
  guarded(() => {
    autoResolution.next(gap, appMode === "play" && !engine.lost); // before drawing, a canvas of another size is empty
    recorder.part("scene"); // another size is work for the 3D picture, not for the rules
    steps = advance(dt);
    recorder.part("rules");
    if (!still) renderScene();
    recorder.part("overlay"); // before that, drawScene() has booked the 3D picture
    return steps > 0 || appMode !== "play";
  });
  recorder.end(steps);
}

/* Everything that moves on by itself: the picture shows a moment `dt` seconds later than the one before.
   The rules only know steps of one TICK, so the game takes as many as it needs to reach that moment. The rest, `ahead`, is
   less than a step; smooth.js draws the moment in between. advance(TICK) is exactly one step. The sandbox calls it, too, for
   slow motion and single steps. Returns the number of steps. */
function advance(dt) {
  let steps = 0;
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
    passFxTime(dt);
  } else if (appMode === "play" && !engine.lost) { // nobody should have to play blind
    passFxTime(dt);
    // At 60 pictures per second each one shows the end of a step, without any delay. After a hiccup this leads back there
    if (Number.isInteger(dt / TICK)) ahead = ahead < TICK * 0.02 ? 0 : ahead * 0.9;
    ahead -= dt;
    while (ahead < -TICK * 1e-6 && appMode === "play") {
      ahead += TICK; steps++;
      if (isBetweenSteps()) stepAndRemember(TICK); else stepGameplay(TICK);
    }
    if (ahead < 0 || appMode !== "play") ahead = 0; // a card, the end of the run: time stands still
    hudTick += dt;
    if (hudTick >= 0.08) {
      hudTick = 0;
      recorder.part("rules");
      updateHUD(curFps);
      recorder.part("hud");
    }
  } else if (appMode === "end") { // the hero falls, and the burst of the last boss goes on behind the summary
    passFxTime(dt);
    passEffects(dt);
    passEnd(dt);
  }
  return steps;
}

// Called by the loader (manifest.js) when every file has run.
function init() {
  if (!contentProblems.length) checkContent();
  if (contentProblems.length) { showFatal("Content error", ...contentProblems); return; }
  sfx = new SoundFX();
  try {
    engine = new Engine($("gl-canvas"), watchCanvas);
    useSettings();
    resizeFx();
    useMap(MAPS[DEFAULT_RUN.map]);
    models = buildAllModels(engine);
    G = freshState();
    showRunTexts();
    setModeUI("start");
    $("btn-play").textContent = "PLAY";
    for (const id of ["btn-play", "btn-start-gfx", "btn-start-sfx", "btn-start-full"]) $(id).disabled = false;
    window.addEventListener("resize", () => { engine.resize(); resizeFx(); showCanvasSize(); });
    requestAnimationFrame((ts) => frame(ts)); // by name, the sandbox puts its own loop there
  } catch (err) {
    console.error("Cuxrosa init failed:", err);
    const noGraphics = engine && !engine.gl && engine.graphics; // the browser has refused them, see open() in engine.js
    showFatal("Cuxrosa could not start", ...(noGraphics ? ["This browser does not give the game 3D graphics (WebGL).",
      "Please update it or try another one. On a computer, also switch on hardware acceleration in its settings."] : [String(err.message || err)]));
  }
}

// Lightweight verification hook (non-intrusive for players)
window.__GAME__ = {
  start: (choice) => startRun(choice), // { hero: id, map: id, difficulty: id }, all optional
  setQuality: (q) => useGraphics(QUALITIES[q].values),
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
    const end = b.def.phases[phase - 2]; // of the phase before
    if (!end) return;
    b.shielded = false;
    b.phase = phase - 1;
    b.hp = Math.min(b.hp, b.maxHp * (end.below + 0.2));
    damageEnemy(b, b.maxHp * (phase === 2 ? 0.4 : 0.25), 0, 0, 0, false);
  },
  clearAltars: () => { if (G && G.altars.length) { G.altars.forEach(a => a.done = true); finishBossAltars(); } },
  killBoss: () => {
    const b = G && G.enemies.find(e => e.isMainBoss && !e.dead);
    if (b) { b.shielded = false; b.phase = b.def.phases.length + 1; damageEnemy(b, 99999, 0, 0, 0, false); }
  },
};

