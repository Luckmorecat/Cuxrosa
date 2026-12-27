"use strict";

/* The sandbox itself: which scene is open with which options, the frame loop, and the address. The panel (panel.js) and the
   benchmark (benchmark.js) work through Sandbox.set(), stage() and tick().

   It never edits the game's files. Where it needs other behaviour it replaces a function of the game, see "Changes". */
{
  const SCENES = makeScenes(begin);
  SCENES.model = { title: "Model viewer", group: "Characters", options: ["model"] }; // see studio.js
  const { viewer, probe, views, realNow } = Sandbox;

  /* ---------- Options ----------
     Every option can be given in the address: #sandbox?scene=crowd&foes=60. `restage`: a change starts the scene again.
     `keep`: stays when another scene is opened. The defaults of a scene come from sceneDefaults(). */
  const need = (ok, what) => { if (!ok) throw new Error("must be " + what); };
  const flag = () => ({ read: (v) => { need(/^[01]$/.test(v), "1 or 0"); return v === "1"; }, write: (v) => v ? "1" : "0" });
  const number = (min, max) => ({
    read: (v) => { const n = Number(v); need(v !== "" && n >= min && n <= max, `a number from ${min} to ${max}`); return n; },
    write: (v) => String(Math.round(v * 1000) / 1000),
  });
  const oneOf = (list, hint = "") => ({ read: (v) => { need(list().includes(v), `one of: ${list().join(", ")}${hint}`); return v; }, write: String });
  const LISTED = ". Is its file listed in src/manifest.js?";
  const ids = (table) => () => Object.keys(table);
  // One of the values of a graphics option. In the address on and off are 1 and 0, as everywhere
  function valueOf(values) {
    const write = (v) => String(typeof v === "boolean" ? Number(v) : v), texts = values.map(write);
    return { read: (v) => values[texts.indexOf(oneOf(() => texts).read(v))], write };
  }
  const OPTIONS = {
    scene: { ...oneOf(() => Object.keys(SCENES).filter((id) => SCENES[id].title)), restage: true },
    // The graphics: a preset, and single options that differ from it, for example quality=high&res=1&aa=0
    quality: { ...oneOf(() => probe.qualities()), keep: true },
    ...Object.fromEntries(probe.graphicsOptions().map(({ id, values }) => [id, { ...valueOf(values.map(([v]) => v)), keep: true }])),
    view: { ...oneOf(() => Object.keys(views.TITLES)), keep: true }, // see views.js
    // Choices of a scene
    foes: { ...number(0, 200), restage: true },
    mix: { read: (v) => v.split(",").map((id) => oneOf(ids(FOE_DEFS), LISTED).read(id)), write: (v) => v.join(","), restage: true }, // foe ids
    phase: { ...number(1, 9), restage: true },
    shield: { ...flag(), restage: true },
    show: { ...oneOf(() => ["weapons", ...Object.keys(WEAPONS), ...Object.keys(SCENES.effects.stations), ...Object.keys(SCENES["effects-short"].stations)]), restage: true },
    // The run
    hero: { ...oneOf(ids(HEROES), LISTED), restage: true, keep: true },
    map: { ...oneOf(ids(MAPS), LISTED), restage: true, keep: true },
    difficulty: { ...oneOf(ids(DIFFICULTIES), LISTED), restage: true, keep: true },
    seed: { ...number(0, 4294967295), restage: true, keep: true },
    time: { ...number(0, 3600), restage: true }, // seconds that are played at top speed first
    // Controls
    pause: flag(), speed: { ...number(0.05, 4), keep: true },
    // Foes stand still, the hero cannot be hurt, foes do not die, cards are picked
    freeze: flag(), god: flag(), immortal: flag(), cards: flag(),
    play: flag(), hud: flag(), sound: { ...flag(), keep: true },
    dist: number(2, 80), pitch: number(-0.2, 1.5), yaw: number(-7, 7), // of the camera
    load: { ...number(1, 16), keep: true }, // draw every picture this often
    // Model viewer
    model: {
      read(v) {
        const m = viewer.find(v);
        need(m, `one of: ${viewer.MODELS.map((x) => viewer.nameOf(x)).join(", ")}${LISTED}`);
        return viewer.nameOf(m);
      },
      write: String, restage: true,
    },
    pose: { ...oneOf(() => Object.keys(viewer.POSES)), restage: true, keep: true }, // some need more room
    part: { read: String, write: String }, // only that one is drawn
    elite: { ...flag(), restage: true, keep: true }, buddy: { ...flag(), restage: true, keep: true },
    flash: { ...flag(), keep: true }, slowed: { ...flag(), keep: true }, turn: { ...flag(), keep: true }, ruler: { ...flag(), keep: true },
    ground: { ...oneOf(() => viewer.GROUNDS), keep: true }, sky: { ...oneOf(() => viewer.SKIES), keep: true },
    // The page
    ui: { ...flag(), keep: true }, // 0: nothing but the scene. The key H brings the panel back
    bench: { read: (v) => v === "1" ? "full" : oneOf(() => Object.keys(Sandbox.bench.LENGTHS)).read(v), write: String }, // starts at once
  };
  function sceneDefaults(id) {
    const s = SCENES[id], choices = s.options || [];
    return {
      scene: id, quality: probe.quality(), view: "normal",
      foes: undefined, mix: undefined, phase: 1, shield: false, show: undefined,
      hero: undefined, map: undefined, seed: undefined, time: 0,
      difficulty: "easy", // not the usual one: the scenes and the benchmark stay comparable with older ones
      pause: Boolean(s.still), speed: 1, freeze: Boolean(s.freeze), god: !s.play,
      immortal: choices.includes("foes") || choices.includes("show"), cards: !s.play && id !== "upgrade-cards",
      play: Boolean(s.play), hud: Boolean(s.hud), sound: false,
      dist: undefined, pitch: undefined, yaw: undefined, load: 1,
      model: undefined, pose: "idle", part: undefined, elite: false, buddy: false, flash: false, slowed: false,
      turn: true, ruler: true, ground: "grass", sky: "day",
      ui: true, bench: undefined,
    };
  }
  let o = null; // the options now

  function readAddress() {
    const given = {}, problems = [];
    const query = new URLSearchParams(location.hash.replace(/^#sandbox[?&/]?/, ""));
    for (const [key, value] of query) {
      if (!OPTIONS[key]) { problems.push(`unknown option "${key}" (known: ${Object.keys(OPTIONS).join(", ")})`); continue; }
      try { given[key] = OPTIONS[key].read(value); } catch (err) { problems.push(`${key}=${value} ${err.message}`); }
    }
    if (given.model && !given.scene) given.scene = "model";
    return { given, problems };
  }
  // What is on screen now, as the end of an address
  function describe() {
    const usual = { ...sceneDefaults(o.scene), quality: startQuality, scene: "" }, query = new URLSearchParams();
    for (const key in OPTIONS) {
      if (key !== "bench" && o[key] !== undefined && o[key] !== usual[key]) query.set(key, OPTIONS[key].write(o[key]));
    }
    return "?" + String(query).replace(/%2C/g, ",").replace(/%3A/g, ":");
  }
  // Keeps the address up to date, so that it can be copied or reloaded. Collected, because browsers allow only some changes per second.
  let addressTimer;
  function writeAddress() {
    const text = "#sandbox" + describe();
    clearTimeout(addressTimer);
    addressTimer = setTimeout(() => { try { history.replaceState(null, "", text); } catch (_) { /* the link button still works */ } }, 300);
  }
  let startQuality;

  /* ---------- Opening a scene ---------- */
  let live = 0;        // seconds since the scene was staged
  let focus = null;    // what the camera turns around if not the hero
  let skip = 0;        // ticks that still have to be played at top speed
  let defaultAutoCam;

  // For scenes.js: a run from a seed, with everything that startRun() leaves alone put back to its default.
  function begin(seed, choice) {
    Sandbox.seed(o.seed === undefined ? seed : o.seed);
    Sandbox.clock = 1000;
    for (const k in keys) keys[k] = false;
    shakeAmt = 0; hudTick = 0; menuTime = 0; fxTime = 0; fxSeed = 1; camDist = 17.5; camManualCooldown = 0;
    lastPicture = Infinity; // whoever is in the first picture is simply there, whatever was shown before
    SETTINGS.autoCam.use(o.play && defaultAutoCam);
    SETTINGS.difficulty.use(o.difficulty);
    const wanted = o.scene === "model" ? choice : { ...choice, ...(o.hero && { hero: o.hero }), ...(o.map && { map: o.map }) };
    startRun(wanted);
  }

  // How far away the camera has to be to see that much beside the panel
  function distanceFor({ half, height }) {
    const cover = Sandbox.panel.cover();
    let w = window.innerWidth - cover.right, h = window.innerHeight - cover.bottom;
    if (o.view === "levels") { if (w > h) w /= 3; else h /= 3; }
    return clamp(Math.max(height / 2 * window.innerHeight / h, half * window.innerHeight / w) / HALF_VIEW * 1.12 + half * 0.5, 2, 80);
  }

  function hideMessages() {
    bannerTimer = toastTimer = 0;
    $("announce-banner").classList.remove("show");
    $("relic-toast").classList.remove("show");
  }

  // Opens the scene that the options describe. Options that are not given get the default of the scene.
  function stage(given) {
    o = { ...sceneDefaults(given.scene), ...Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)) };
    Sandbox.options = o;
    const s = SCENES[o.scene];
    live = 0; focus = null; skip = 0;
    if (sfx.muted === o.sound) toggleMute(); // before anything makes a sound
    if (o.scene === "model") {
      const m = viewer.find(o.model || "") || viewer.MODELS[0];
      o.model = viewer.nameOf(m);
      if (!Sandbox.probe.model(m.def.mesh).parts.includes(o.part)) o.part = undefined;
      viewer.dress(o.ground, o.sky);
      const place = viewer.stage(m, o, begin);
      focus = place.focus;
      camPitch = 0.22; camYaw = 0;
      camDist = distanceFor(place.room);
      viewer.update(0, o);
    } else {
      s.stage({ foes: o.foes, mix: o.mix, phase: o.phase, shield: o.shield, show: o.show });
      focus = !o.play && s.focus || null;
      if (s.room) { camDist = Math.max(camDist, distanceFor(s.room)); clearView(); }
      for (let i = 0; i < (s.steps || 0); i++) tick(TICK);
      shakeAmt = 0;
      skip = Math.round(o.time / TICK);
    }
    if (o.dist !== undefined) camDist = o.dist;
    if (o.pitch !== undefined) camPitch = o.pitch;
    if (o.yaw !== undefined) camYaw = o.yaw;
    if (!o.play) hideMessages();
    applyLive();
    if (appMode !== "start") updateHUD();
  }
  // Options that work without starting again
  function applyLive() {
    probe.setGraphics(o);
    if (sfx.muted === o.sound) toggleMute();
    viewer.dress(o.ground, o.sky);
    document.body.classList.toggle("sbx-hud", o.hud || o.play);
    document.body.classList.toggle("sbx-play", o.play);
  }

  /* Changes options from the panel: set({ foes: 60 }). A new scene keeps only the options marked `keep`. */
  function set(changes) {
    const known = Object.fromEntries(Object.entries(changes).filter(([k]) => OPTIONS[k]));
    if (known.quality) for (const { id } of probe.graphicsOptions()) known[id] = changes[id]; // a preset sets all of them
    if (known.scene && known.scene !== o.scene) {
      const kept = Object.fromEntries(Object.entries(o).filter(([k]) => OPTIONS[k].keep));
      stage({ ...kept, ...known });
    } else if (Object.keys(known).some((k) => OPTIONS[k].restage)) {
      const other = known.model || known.show || known.elite !== undefined || known.buddy !== undefined; // another size, another distance
      stage({ ...o, ...(other && { dist: undefined }), ...known });
    } else {
      Object.assign(o, known);
      if (known.view && SCENES[o.scene].room) camDist = distanceFor(SCENES[o.scene].room);
      if (known.dist !== undefined) camDist = known.dist;
      if (known.play !== undefined) { SETTINGS.autoCam.use(known.play && defaultAutoCam); if (known.play) { o.hud = true; focus = null; } }
      applyLive();
    }
    if (o.play && (known.play || known.scene)) Sandbox.panel.makeWay();
    writeAddress();
    Sandbox.panel.refresh();
  }

  /* ---------- Time ---------- */
  // Returns whether the scene has moved on: not always in slow motion, see guarded() in main.js
  function tick(dt) {
    Sandbox.clock += dt * 1000;
    if (o.scene === "model") { passFxTime(dt); viewer.update(dt, o); return true; }
    while (o.cards && appMode === "upgrade") pickUpgrade(0, true);
    return advance(dt) > 0 || appMode !== "play";
  }

  // Plays `skip` ticks, some in every frame, so that the page stays alive.
  function skipAhead() {
    const until = realNow() + 24, was = { god: o.god, cards: o.cards, muted: sfx.muted };
    o.god = o.cards = true; sfx.muted = true;
    while (skip > 0 && realNow() < until) { tick(TICK); skip = appMode === "end" ? 0 : skip - 1; }
    o.god = was.god; o.cards = was.cards; sfx.muted = was.muted;
  }

  // Takes the place of frame() in main.js.
  let before = 0, frames = 0, single = false;
  function sandboxFrame(ts) {
    if (failures >= MOST_FAILURES) return;
    requestAnimationFrame(sandboxFrame);
    const gap = ts - before, time = clock.next(ts); // the clock of the game, so that motion looks the same
    before = ts;
    if (Sandbox.busy) Sandbox.busy(ts); else guarded(() => picture(gap, time));
  }
  function picture(gap, time) {
    let moved = o.pause;
    if (skip > 0) {
      skipAhead();
      renderScene();
      Sandbox.panel.skipping(skip * TICK);
      return true;
    }
    const a = realNow();
    if (single) tick(TICK);
    else if (!o.pause) moved = tick(time * o.speed);
    single = false;
    if (o.speed < 1) minimapAsked = fxTime; // slow motion: the map turns with the camera at once, as if the time stood still
    const b = realNow();
    // WebGL calls are counted on every 20th frame, whose times are left out. Not without the panel, see benchmark.js
    const counts = o.ui && ++frames % 20 === 0 ? probe.count(renderScene) : (renderScene(), null);
    const c = realNow();
    for (let i = 1; i < o.load; i++) { probe.waitForGpu(); renderScene(); }
    if (o.view !== "levels") drawLabels();
    Sandbox.panel.frame({ gap, step: b - a, render: c - b, counts });
    return moved;
  }

  // Names of the effects in the gallery, and the scale beside a model
  function drawLabels() {
    const project = (x, y, z) => projectToScreen(x, y, z, engine.vp, window.innerWidth, window.innerHeight);
    const { spots } = SCENES[o.scene];
    if (o.scene === "model" ? !o.ruler : !spots) return;
    fxUsed = true;
    if (o.scene === "model") { viewer.drawRuler(fxCtx, project); return; }
    const narrow = window.innerWidth < window.innerHeight; // the names stand close together there, one word in a line
    fxCtx.font = `800 ${narrow ? 11 : 12}px system-ui,sans-serif`; fxCtx.textAlign = "center"; fxCtx.textBaseline = "middle";
    for (const s of Object.values(spots)) {
      const z = s.z + (s.big ? 7.6 : s.x === 0 && s.z === 0 ? 5.6 : 4.6), p = project(s.x, terrainHeight(s.x, z) + 0.2, z);
      if (!p.inFront || !s.title) continue;
      const lines = narrow ? s.title.split(" ") : [s.title], w = Math.max(...lines.map((text) => fxCtx.measureText(text).width)) + 10;
      fxCtx.fillStyle = "rgba(12,18,26,0.78)";
      fxCtx.fillRect(p.x - w / 2, p.y - 9, w, 5 + lines.length * 13);
      fxCtx.fillStyle = "#fff";
      lines.forEach((text, i) => fxCtx.fillText(text, p.x, p.y + 1 + i * 13));
    }
  }

  // The same in one of several pictures
  function labelPart(i, x, y, w, h) {
    fxCtx.save();
    fxCtx.beginPath(); fxCtx.rect(x, y, w, h); fxCtx.clip();
    drawLabels();
    fxCtx.restore();
  }

  /* ---------- Camera ---------- */
  const HALF_VIEW = Math.tan(29 * Math.PI / 180); // the game looks through 58 degrees, see engine.js
  function placeSandboxCamera() {
    const flat = Math.cos(camPitch) * camDist;
    view.atX = focus.x; view.atY = focus.y; view.atZ = focus.z;
    view.x = focus.x + Math.sin(camYaw) * flat;
    view.z = focus.z + Math.cos(camYaw) * flat;
    view.y = Math.max(terrainHeight(view.x, view.z) + 0.3, focus.y + Math.sin(camPitch) * camDist);
  }
  // The model that is looked at: without a pose, or with a single part of it
  const isWatched = (rig) => o.scene === "model" && rig === models[viewer.shown.def.mesh];
  const showPose = (game) => (rig, state) => game(rig, isWatched(rig) && o.pose === "rest" ? null : state);
  const showParts = (game) => (rig) => {
    game(rig);
    if (rig.poses[o.part] && isWatched(rig)) for (const part of rig.parts) part.hidden = part.name !== o.part;
  };
  /* Moves the picture into the part of the window that the panel leaves free: a shifted lens, the camera stays where it is.
     Relies on the game calling mat4Perspective() for the main camera only. */
  function makeRoom(projection) {
    if (Sandbox.busy || appMode === "start") return;
    const cover = Sandbox.panel.cover(), { shift } = views;
    if (shift) { projection[8] -= shift.x; projection[9] -= shift.y; return; }
    projection[8] += cover.right / window.innerWidth;
    projection[9] -= cover.bottom / window.innerHeight;
  }
  // Raises the camera until no hill is in the way.
  function clearView() {
    const at = focus || { x: G.player.x, y: G.player.y + 1.9, z: G.player.z };
    const blocked = () => Array.from({ length: 12 }, (_, i) => (i + 1) / 12 * camDist).some((d) => {
      const flat = Math.cos(camPitch) * d;
      return terrainHeight(at.x + Math.sin(camYaw) * flat, at.z + Math.cos(camYaw) * flat) > at.y + Math.sin(camPitch) * d - 0.6;
    });
    while (camPitch < 1.1 && blocked()) camPitch += 0.04;
  }

  // One finger or the mouse turns the camera, two fingers or the wheel move it closer. Not while the game has the controls.
  function listenToView(area) {
    const fingers = new Map();
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
    const zoom = (k) => { camDist = clamp(camDist * k, 2, 80); };
    area.addEventListener("pointerdown", (e) => {
      if (Sandbox.busy) { Sandbox.bench.disturb("the screen was touched"); return; } // phones run faster for a moment after that
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      area.setPointerCapture(e.pointerId);
    });
    area.addEventListener("pointermove", (e) => {
      const f = fingers.get(e.pointerId);
      if (!f || Sandbox.busy) return;
      const wide = fingers.size === 2 ? spread() : 0, dx = e.clientX - f.x, dy = e.clientY - f.y;
      f.x = e.clientX; f.y = e.clientY;
      if (wide) zoom(wide / spread());
      else if (fingers.size === 1) { camYaw -= dx * 0.0075; camPitch = clamp(camPitch + dy * 0.0055, -0.2, 1.5); }
    });
    const end = (e) => {
      if (!fingers.delete(e.pointerId) || Sandbox.busy) return;
      o.yaw = camYaw % (2 * Math.PI); o.pitch = camPitch; o.dist = clamp(camDist, 2, 80);
      writeAddress();
    };
    area.addEventListener("pointerup", end);
    area.addEventListener("pointercancel", end);
    area.addEventListener("wheel", (e) => {
      e.preventDefault(); e.stopPropagation();
      if (Sandbox.busy) return;
      zoom(Math.exp(e.deltaY * 0.001));
      o.dist = camDist;
      writeAddress();
    }, { passive: false });
  }

  /* ---------- Changes to the game ---------- */
  function changeGame() {
    const { wrap } = Sandbox;
    window.frame = () => {}; // sandboxFrame() starts with the first scene, see open()
    wrap("stepGameplay", (game) => (dt) => {
      if (SCENES[o.scene].live) SCENES[o.scene].live(live);
      live += dt;
      game(dt);
    });
    wrap("drawScene", (game) => () => {
      const view = views.showing || (Sandbox.busy ? "normal" : o.view);
      if (view === "layers") views.drawLayers(game); else if (view === "levels") views.drawLevels(game, labelPart); else game();
    });
    wrap("playEffect", (game) => (...args) => { // all of it has to be there for the third of the pictures
      const { look } = engine;
      if (o.view === "levels") engine.look = { ...look, effects: 2 };
      try { game(...args); } finally { engine.look = look; }
    });
    wrap("renderOverlay", (game) => (isMenu) => { if (o.view !== "levels" || Sandbox.busy) game(isMenu); });
    wrap("hitPause", (game) => (...args) => { if (!Sandbox.busy) game(...args); }); // every picture of the benchmark takes a step
    wrap("placeCamera", (game) => () => { if (focus) placeSandboxCamera(); else game(); });
    wrap("mat4Perspective", (game) => (out, ...args) => { game(out, ...args); makeRoom(out); return out; });
    wrap("runPose", showPose);
    wrap("arrange", showParts);
    wrap("hurtPlayer", (game) => (dmg) => { if (!o.god) game(dmg); });
    wrap("killEnemy", (game) => (e) => { if (o.immortal) e.hp = e.maxHp; else game(e); });
    wrap("updateEnemies", (game) => (dt) => {
      if (!o.freeze) { game(dt); return; }
      const looks = G.enemies.map((e) => [e, e.yaw]);
      for (const e of G.enemies) { e.vx = e.vz = 0; e.flash = Math.max(0, e.flash - dt); e.slowTimer = Math.max(0, e.slowTimer - dt); }
      game(0); // still removes the dead
      for (const [e, yaw] of looks) e.yaw = yaw;
    });
    wrap("isUiControl", (game) => (el) => game(el) || Boolean(el && el.closest && el.closest("#sandbox, #sbx-problems")));
    wrap("drawOffscreenPin", (game) => (...args) => { if (o.hud || o.play) game(...args); });
    wrap("showNote", () => Sandbox.panel.problem); // the panel would cover it
    // The pause button of the HUD and Esc open the pause screen only while the game has the controls
    wrap("setModeUI", (game) => (mode) => { if (mode === "pause" && !o.play) set({ pause: !o.pause }); else game(mode); });
    wrap("pauseRun", (game) => () => { if (o.play) game(); }); // scenes go on in the background
    // The HUD and the pause screen have buttons for graphics and sound, too
    // Not e.target.closest(): the sound button has already replaced its picture, which was the target
    const follow = (where) => (e) => {
      if (e.composedPath().some((el) => el.matches && el.matches(where))) set({ ...probe.graphics(o.quality), sound: !sfx.muted });
    };
    document.addEventListener("click", follow(".util-row, #screen-pause"));
    document.addEventListener("change", follow("#screen-graphics"));
    // The start and the end screen can change the difficulty of the next run
    document.addEventListener("change", (e) => {
      if (!e.target.closest(".difficulty")) return;
      o.difficulty = nextDifficulty;
      writeAddress();
      Sandbox.panel.refresh();
    });
  }

  /* ---------- Buttons ---------- */
  // Puts a foe or boss in front of the hero, as seen from the camera.
  function spawn(id, elite) {
    if (appMode !== "play" || o.scene === "model") return;
    const x = G.player.x - Math.sin(camYaw) * 9, z = G.player.z - Math.cos(camYaw) * 9;
    if (FOE_DEFS[id]) spawnFoe(id, x, z, elite);
    else if (id === MAP.mainBoss && !G.mainBossSummoned) summonMainBoss();
    else addBoss(BOSS_DEFS[id], x, z, BOSS_DEFS[id].role === "main" ? { phase: 1, shielded: false, stunTimer: 0 } : {});
  }
  function killAll() {
    const { immortal } = o;
    o.immortal = false;
    for (const e of [...G.enemies]) if (!e.isMainBoss) killEnemy(e);
    o.immortal = immortal;
  }

  Object.assign(Sandbox, {
    SCENES, OPTIONS, set, stage, tick, spawn, killAll, busy: null,
    restart: () => { stage(o); Sandbox.panel.refresh(); },
    step: () => { if (!o.pause) set({ pause: true }); single = true; },
    levelUp: () => { if (appMode === "play" && o.scene !== "model") __GAME__.triggerLevelUp(); },
    link: () => new URL("sandbox.html", document.baseURI).href + describe(),
    // Called by the loader once the game is ready
    start() {
      if (document.getElementById("fatal-error")) return; // init() has shown a problem
      startQuality = probe.quality();
      defaultAutoCam = autoCam;
      changeGame();
      Sandbox.panel.build(listenToView, open);
    },
  });

  function open() {
    const { given, problems } = readAddress();
    try { stage({ scene: "lineup", ...given }); } catch (err) {
      console.error(err);
      showFatal("This scene could not be opened", describeError(err));
      return;
    }
    if (o.play) Sandbox.panel.makeWay();
    Sandbox.panel.openTab(o.scene === "model" ? "models" : "scenes");
    for (const text of problems) Sandbox.panel.problem("Address: " + text);
    window.addEventListener("hashchange", () => location.reload());
    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "KeyH") set({ ui: !o.ui });
      if (e.code === "KeyO") set({ pause: !o.pause });
      if (e.code === "Period") Sandbox.step();
      if (e.code === "KeyR") Sandbox.restart();
    });
    Sandbox.ready = true;
    if (o.bench) Sandbox.panel.runBench(o.bench);
    clock.next(realNow()); // loading was no part of the scene
    requestAnimationFrame(sandboxFrame);
  }
}
