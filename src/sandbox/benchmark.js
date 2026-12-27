"use strict";

/* The benchmark: the same scenes with the same seeds and the same turn of the camera, for every graphics setting. */
{
  const BENCH_SCENES = [
    { id: "foes-0", title: "No foes", scene: "crowd", foes: 0 },
    { id: "foes-20", title: "20 foes", scene: "crowd", foes: 20 },
    { id: "foes-60", title: "60 foes", scene: "crowd", foes: 60 },
    { id: "foes-120", title: "120 foes", scene: "crowd", foes: 120 },
    { id: "swarm", title: "Final swarm, 46 foes", scene: "final-swarm" },
    { id: "king", title: "Boss with 46 foes", scene: "boss-swarm" },
    { id: "effects", title: "Heavy effects", scene: "effects-heavy" },
  ];
  /* rounds: how often the whole list runs, so that every scene is measured at different moments. warm, timed: frames of one
     visit to a scene. waits: pictures that are drawn while waiting for the graphics card, at least. counted: frames on which
     WebGL calls are counted, once per scene. */
  const LENGTHS = {
    full: { rounds: 3, warm: 10, timed: 50, waits: 8, counted: 12 },
    short: { rounds: 2, warm: 8, timed: 25, waits: 6, counted: 12 },
    test: { rounds: 1, warm: 2, timed: 6, waits: 1, counted: 12 },
  };
  const SLOW = 1700; // ms: a visit that would take longer gets fewer frames
  const WAIT = 40, MOST_WAITS = 60; // ms and pictures: quick pictures are drawn more often, because the clock of a browser is coarse
  const { median } = Sandbox;

  /* ---------- Frames ---------- */
  const { realNow } = Sandbox;
  let wake = null;
  const STOPPED = new Error("The benchmark was stopped.");
  let end = null; // the reason to stop, an Error
  const unlessStopped = (wait) => async () => { const ts = await wait(); if (end) throw end; return ts; };
  // Both resolve with the time
  const nextPicture = unlessStopped(() => new Promise((resolve) => { wake = resolve; }));
  // Without waiting for the display, but the browser gets its turn in between
  const channel = new MessageChannel();
  const nextTurn = unlessStopped(() => new Promise((resolve) => {
    channel.port1.onmessage = () => resolve(realNow());
    channel.port2.postMessage(0);
  }));

  // The time between two pictures when there is nothing to do
  async function displayTime() {
    const gaps = [];
    let before = await nextPicture();
    for (let i = 0; i < 24; i++) { const ts = await nextPicture(); gaps.push(ts - before); before = ts; }
    // An average, because one gap is not exact with a coarse clock. Without the pictures that were late
    const usual = median(gaps), good = gaps.filter((ms) => ms < usual * 1.5);
    return good.reduce((a, b) => a + b, 0) / good.length;
  }
  // Smallest step of the browser's clock
  function clockStep() {
    let best = Infinity;
    for (let i = 0; i < 20; i++) { const a = realNow(); let b = a; while (b === a) b = realNow(); best = Math.min(best, b - a); }
    return best;
  }

  /* ---------- One scene ---------- */
  const TOGGLES = { freeze: false, god: true, immortal: true, cards: true, hud: true, play: false, pause: false, speed: 1 };
  function prepare(entry) {
    Sandbox.stage({ ...TOGGLES, scene: entry.scene, foes: entry.foes });
    sfx.muted = true;
    return camYaw;
  }
  const tick = () => Sandbox.tick(TICK);

  // One visit to a scene, see summarize() in measure.js
  async function time(entry, length, next, load) {
    const start = prepare(entry), visit = { frames: [], step: 0, render: 0, full: 0, waits: 0 };
    let before = await next();
    const began = before;
    for (let i = 0; i < length.warm; i++) { tick(); renderScene(); before = await next(); }
    const pace = (before - began) / length.warm;
    const count = pace * length.timed > SLOW ? Math.max(Math.min(length.timed, 16), Math.floor(SLOW / pace)) : length.timed;
    for (let i = 0; i < count; i++) {
      camYaw = start + i / count * Math.PI * 2; // one full turn
      const a = realNow();
      tick();
      const b = realNow();
      renderScene();
      const c = realNow();
      visit.step += b - a; visit.render += c - b;
      // The same picture again, `load` times in all. Waiting makes sure that none of them is skipped.
      for (let k = 1; k < load; k++) { Sandbox.probe.waitForGpu(); renderScene(); }
      if (next === nextTurn) Sandbox.probe.waitForGpu(); // else the work piles up, and a later call has to wait for it
      const ts = await next();
      visit.frames.push(ts - before);
      before = ts;
    }
    Sandbox.probe.waitForGpu();
    const a = realNow();
    while (visit.waits < length.waits || (visit.full < WAIT && visit.waits < MOST_WAITS)) {
      renderScene();
      Sandbox.probe.waitForGpu();
      visit.waits++;
      visit.full = realNow() - a;
    }
    return visit;
  }

  // From a fresh start and over the same turn of the camera, so that the numbers never depend on speed
  function count(entry, length) {
    const start = prepare(entry), every = Math.floor(75 / length.counted), list = {};
    for (let i = 0; i < 15; i++) tick();
    renderScene(); // the first one also gets rid of the light of the scene before
    for (let i = 0; i < length.counted * every; i++) {
      camYaw = start + i / (length.counted * every) * Math.PI * 2;
      tick();
      if (i % every) continue;
      const c = Sandbox.probe.count(renderScene);
      for (const k in c) (list[k] = list[k] || []).push(c[k]);
    }
    const counts = {};
    for (const k in list) counts[k] = { median: median(list[k]), max: Math.max(...list[k]) };
    return { counts, objects: Sandbox.probe.objects(), engine: Sandbox.probe.engineStats() };
  }

  /* ---------- Disturbances ----------
     Something that changes the times of a run without any change of the game. The run goes on, but its times are not compared. */
  let disturbed = null; // reasons, while a run is going on
  const disturb = (why) => { if (disturbed) disturbed.add(why); };
  const watched = [
    [document, "visibilitychange", () => { if (document.hidden) disturb("the page was hidden"); }], // it gets no pictures then
    [window, "resize", () => disturb("the window changed its size")],
    // Nothing is drawn or counted then. The canvas may be another one after a change of the settings, so the page listens
    [document, "webglcontextlost", () => { end = new Error("The browser took the graphics away during the benchmark. Please start it again."); }],
    // The hero must not walk, nor a shortcut open another scene. The Stop button still works with the keyboard
    [window, "keydown", (e) => e.stopImmediatePropagation()],
  ];

  /* Runs the benchmark. o: { length: "full" | "short" | "test", qualities, scenes (ids), load, rounds, free (do not wait for the
     display), onProgress(done, total, text) }. Resolves with the result, or null when it was stopped. */
  async function run(o = {}) {
    if (disturbed) throw new Error("The benchmark is running already.");
    const length = { ...LENGTHS[o.length || "full"], ...(o.rounds ? { rounds: o.rounds } : {}) };
    const qualities = o.qualities && o.qualities.length ? o.qualities : Sandbox.probe.qualities();
    const scenes = BENCH_SCENES.filter((s) => !o.scenes || !o.scenes.length || o.scenes.includes(s.id));
    const load = o.load || 1, next = o.free ? nextTurn : nextPicture;
    const before = { ...Sandbox.options }, { muted } = sfx;
    const cells = qualities.flatMap((q) => scenes.map((entry) => ({ q, entry, visits: [] })));
    const total = cells.length * length.rounds;
    const progress = (done, text) => { if (o.onProgress) o.onProgress(done, total, text, [...disturbed]); };
    disturbed = new Set(); end = null;
    for (const [where, event, listener] of watched) where.addEventListener(event, listener, true);
    Sandbox.busy = (ts) => { if (wake) { const go = wake; wake = null; go(ts); } };
    try {
      const display = o.free ? 0 : await displayTime(), step = clockStep();
      let done = 0;
      // The browser compiles code the first times it runs. That should not count for the first scene
      if (o.length !== "test") {
        progress(0, "Warming up");
        for (const { entry, q } of cells.slice(0, o.free ? cells.length : 1)) {
          Sandbox.probe.setQuality(q);
          await time(entry, length, next, 1);
        }
      }
      for (let round = 0; round < length.rounds; round++) {
        for (const { q, entry, visits } of cells) {
          progress(done++, `${Sandbox.probe.qualityTitle(q)}: ${entry.title}`);
          Sandbox.probe.setQuality(q);
          visits.push(await time(entry, length, next, load));
        }
      }
      if (display) { // a phone may have become hot, or saves its battery now
        const after = await displayTime(), hertz = (ms) => Math.round(1000 / ms);
        if (Math.abs(after - display) > 0.1 * display) disturb(`the display went from ${hertz(display)} to ${hertz(after)} Hz`);
      }
      progress(total, "Counting");
      await next(); // shows the text, and is the last chance to stop
      return {
        format: Sandbox.FORMAT, v: Sandbox.VERSION, date: new Date().toISOString(), game: GAME_VERSION.replace("?v=", ""),
        length: o.length || "full", load, pace: o.free ? "free" : "display", disturbed: [...disturbed],
        foes: Object.keys(FOE_DEFS), // the scenes show all of them
        presets: Object.fromEntries(qualities.map((q) => [q, Sandbox.probe.presetValues(q)])), // a later version may change what they are
        device: {
          gpu: Sandbox.probe.gpuName(), software: Sandbox.probe.isSoftware(), browser: navigator.userAgent,
          cores: navigator.hardwareConcurrency || 0, memory: navigator.deviceMemory || 0,
          window: [window.innerWidth, window.innerHeight], pixelRatio: window.devicePixelRatio || 1, clockStep: step, display,
        },
        // Not before all times are taken: drawing stays some percent slower after calls have been counted
        cells: cells.map(({ q, entry, visits }) => {
          Sandbox.probe.setQuality(q);
          const { width, height } = Sandbox.probe.canvas();
          return {
            quality: q, scene: entry.id, title: entry.title, canvas: [width, height],
            ...Sandbox.summarize(visits, display, step), ...count(entry, length),
          };
        }),
      };
    } catch (err) {
      if (err === STOPPED) return null;
      throw err;
    } finally {
      disturbed = null;
      for (const [where, event, listener] of watched) where.removeEventListener(event, listener, true);
      Sandbox.busy = null; wake = null;
      Sandbox.probe.setGraphics(before);
      Sandbox.stage(before);
      sfx.muted = muted;
    }
  }

  /* ---------- Budgets ----------
     Most per frame, for the redesigned renderer (1280 x 720). `node tests/bench.js --budget` checks them. Draws: about a quarter
     more than were in use when this was written, so that one notices when they become more. */
  const BUDGETS = {
    low: {
      swarm: { draws: 62, calls: 750, tris: 100000, uploadBytes: 48 * 1024 },
      king: { draws: 74, calls: 900, tris: 105000, uploadBytes: 48 * 1024 },
    },
    medium: {
      swarm: { draws: 62, calls: 850, tris: 110000, uploadBytes: 56 * 1024 },
      king: { draws: 74, calls: 1000, tris: 115000, uploadBytes: 56 * 1024 },
    },
    high: {
      swarm: { draws: 70, calls: 900, tris: 120000, uploadBytes: 64 * 1024 },
      king: { draws: 84, calls: 1050, tris: 130000, uploadBytes: 64 * 1024 },
    },
  };
  // Everything that is over its budget, as text
  function overBudget(result) {
    const out = [], counts = (q, id) => result.cells.find((x) => x.quality === q && x.scene === id)?.counts;
    const check = (where, what, value, most) => {
      if (!(value <= most)) out.push(`${where}: ${what} ${value}, at most ${most}`); // also when it was not counted
    };
    const every = [["created", 0], ["targets", 0], ["uploads", 1]]; // in all scenes
    for (const q of new Set(result.cells.map((cell) => cell.quality))) {
      for (const id in BUDGETS[q]) {
        const have = counts(q, id);
        if (have) for (const k in BUDGETS[q][id]) check(`${q}/${id}`, k, have[k].max, BUDGETS[q][id][k]);
      }
      for (const cell of result.cells.filter((x) => x.quality === q)) {
        for (const [k, most] of every) check(`${q}/${cell.scene}`, k, cell.counts[k].max, most);
      }
      // The number of draw calls must not grow with the number of foes
      const crowds = ["foes-20", "foes-60", "foes-120"].map((id) => counts(q, id)).filter(Boolean).map((x) => x.draws.max);
      if (crowds.length > 1) check(`${q}/foes-20 to foes-120`, "difference in draws", Math.max(...crowds) - Math.min(...crowds), 2);
    }
    return out;
  }

  Sandbox.bench = { run, disturb, cancel: () => { end = STOPPED; }, SCENES: BENCH_SCENES, LENGTHS, overBudget };
}
