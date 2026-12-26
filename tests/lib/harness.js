/* In-page, runs AFTER the game scripts: drives the simulation and turns its state into digests.
   The game is made of classic scripts, so its top-level names (G, keys, stepGameplay...) are used directly.
   If a refactor renames one of them, this file is the only place in the trace tests to adapt. */
(() => {
  "use strict";
  const T = window.__T;
  const DT = 1 / 60;

  /* ---------- Cosmetic randomness ----------
     Functions that only create visuals. They draw from the separate `fx` stream. A new effect that calls
     Math.random belongs in this list, otherwise it shifts every later gameplay roll in the traces. */
  const COSMETIC = ["spawnParticles"];
  for (const name of COSMETIC) {
    const fn = window[name];
    if (typeof fn !== "function") throw new Error(`harness: ${name}() no longer exists, update COSMETIC in tests/lib/harness.js`);
    window[name] = function (...args) {
      T.inFx++;
      try { return fn.apply(this, args); } finally { T.inFx--; }
    };
  }

  // Count sound calls by name; tone() is the synth primitive below them.
  const sounds = {};
  for (const name of Object.getOwnPropertyNames(Object.getPrototypeOf(sfx))) {
    if (["constructor", "tone", "unlock"].includes(name) || typeof sfx[name] !== "function") continue;
    const fn = sfx[name];
    sfx[name] = function (...args) { sounds[name] = (sounds[name] || 0) + 1; return fn.apply(this, args); };
  }

  /* ---------- What is recorded ---------- */
  const words = (s) => s.trim().split(/\s+/);
  const pairs = (o) => Object.keys(o).map((k) => ({ k, v: o[k] }));
  // Each section is a list of rows; each row is read field by field. Every field goes into a rolling hash on
  // every tick; checkpoints also store readable values (`brief` narrows them where the full list is bulky).
  // Falsy values are all recorded as 0, so an entity that lacks an optional field equals one that has it off.
  const SECTIONS = {
    sim: {
      world: { rows: () => [G], fields: words(`elapsed timeLeft finalSwarm swarmWave level xp xpNext pendingLevelUps gold kills
        chestOpened miniBossesDefeated mini1Spawned mini2Spawned mainBossSummoned mainBossDefeated overchargeTimer magnetTimer
        portalProgress spawnTimer slideFireTimer`) },
      env: { rows: () => [{ mode: appMode, camYaw, camManualCooldown, hitstopTimer, jumpQueue: inputState.jumpQueue,
        interact: G.interactTarget ? G.interactTarget.kind + ":" + G.interactTarget.label : 0, randomCalls: T.simDraws }],
        fields: words("mode camYaw camManualCooldown hitstopTimer jumpQueue interact randomCalls") },
      player: { rows: () => [G.player], fields: words(`x y z vx vy vz yaw hp shield shieldDelay grounded coyote jumpsLeft sliding
        slideTime slideCd slideDx slideDz invuln walkPhase radius`) },
      weapons: { rows: () => Object.values(G.weapons), fields: words("id lvl dmgMult spdMult sizeMult cdTimer") },
      tomes: { rows: () => pairs(G.tomes), fields: ["k", "v"] },
      tomePower: { rows: () => pairs(G.tomePower), fields: ["k", "v"] },
      relics: { rows: () => pairs(G.relics), fields: ["k", "v"] },
      shrineBonus: { rows: () => pairs(G.shrineBonus), fields: ["k", "v"] },
      stats: { rows: () => pairs(G.stats), fields: ["k", "v"] },
      foes: { rows: () => G.enemies, fields: words(`type x y z vx vz yaw hp maxHp dmg speed radius xp gold elite isMiniBoss isMainBoss
        slowTimer bob atkCd state stateTimer chargeDx chargeDz phase shielded stunTimer atkStep dead`),
        briefFields: words("type x z hp maxHp dmg speed yaw state atkCd elite phase shielded") },
      projectiles: { rows: () => G.projectiles, fields: words(`kind fromPlayer x y z vx vz dmg splash life r airborne dirX dirZ speed
        age maxAge size hitSet`) },
      hazards: { rows: () => G.hazards, fields: words("kind x y z r maxR speed dmg hit life maxLife delay ang len width tick") },
      gems: { rows: () => G.gems, fields: words("kind val x y z vy bob magneted") },
      shrines: { rows: () => G.shrines, fields: words("x z r progress used"), briefFields: words("progress used") },
      altars: { rows: () => G.altars, fields: words("x z r progress done") },
      chests: { rows: () => G.chests, fields: words("x z free opened bob"), briefFields: words("free opened") },
      pots: { rows: () => G.pots, fields: words("x z r alive"), brief: () => [{ left: G.pots.filter((p) => p.alive).length }], briefFields: ["left"] },
    },
    fx: {
      feel: { rows: () => [{ shakeAmt, bannerTimer, toastTimer, squashY: G.player.squashY, flash: G.player.flash, auraPulse: G.auraPulse }],
        fields: words("shakeAmt bannerTimer toastTimer squashY flash auraPulse") },
      sounds: { rows: () => pairs(sounds), fields: ["k", "v"] },
      foeLooks: { rows: () => G.enemies, fields: words("name mesh scale hTop flash pCol"),
        // One line per kind of foe is enough to read; the hash still covers every foe.
        brief: () => [...new Map(G.enemies.map((e) => [e.name + !!e.elite, e])).values()], briefFields: words("name elite mesh scale hTop pCol radius xp gold") },
      slashes: { rows: () => G.slashes, fields: words("x y z yaw range life maxLife") },
      bolts: { rows: () => G.bolts, fields: words("x y z life maxLife") },
      floats: { rows: () => G.floats, fields: words("text color big x y z life maxLife"), briefFields: words("text color big") },
      particles: { rows: () => G.particles, fields: words("x y z vx vy vz col life maxLife sc rx ry"),
        brief: () => [{ count: G.particles.length, x: G.particles.reduce((a, p) => a + p.x, 0) }], briefFields: ["count", "x"] },
      spin: { rows: () => G.projectiles, fields: ["spin"], briefFields: [] },
    },
  };
  T.fields = {};
  for (const kind in SECTIONS) {
    T.fields[kind] = {};
    for (const name in SECTIONS[kind]) T.fields[kind][name] = SECTIONS[kind][name].briefFields || SECTIONS[kind][name].fields;
  }

  // Readable value. NaN and Infinity stay visible instead of becoming 0 or null.
  function show(v, decimals) {
    if (v === true) return 1;
    if (typeof v === "number") return Number.isFinite(v) ? Number(v.toFixed(decimals)) || 0 : String(v);
    if (!v) return 0;
    if (v instanceof Set) return v.size;
    if (Array.isArray(v)) return v.map((x) => show(x, decimals)).join(",");
    return String(v);
  }
  // Rolling hash, 4 decimals: far below anything a player could notice, far above rounding noise.
  function mix(h, v) {
    if (typeof v === "number") {
      h ^= Number.isFinite(v) ? Math.round(v * 1e4) | 0 : 0x7fc00000;
    } else if (v === true) h ^= 10000;
    else if (v instanceof Set) h ^= v.size * 10000;
    else if (v) {
      const s = String(v);
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    }
    h = Math.imul(h, 0x01000193);
    return h ^ (h >>> 15);
  }

  function dumpRow(fields, row, decimals = 2) {
    const out = fields.map((f) => show(row[f], decimals));
    while (out.length && out[out.length - 1] === 0) out.pop(); // trailing zeros carry no information
    return out;
  }
  function snapshot(kind, full) {
    const out = {};
    for (const name in SECTIONS[kind]) {
      const s = SECTIONS[kind][name];
      if (!full && !T.fields[kind][name].length) continue; // hash only
      const rows = (!full && s.brief ? s.brief() : s.rows()).map((r) => dumpRow(full ? s.fields : T.fields[kind][name], r, full ? 6 : 2));
      if (rows.length) out[name] = rows;
    }
    return out;
  }
  function fullFields() {
    const out = {};
    for (const kind in SECTIONS) { out[kind] = {}; for (const name in SECTIONS[kind]) out[kind][name] = SECTIONS[kind][name].fields; }
    return out;
  }

  /* ---------- UI text ---------- */
  const el = (id) => document.getElementById(id);
  function hudText() {
    updateHUD(60);
    const text = (id) => el(id).textContent.replace(/\s+/g, " ").trim();
    const out = {};
    for (const id of ["ui-lvl", "ui-hp-text", "ui-gold", "ui-kills-num", "ui-chest-cost", "ui-slots", "timer-box", "wave-label"]) out[id] = text(id);
    out.timerClass = el("timer-box").className;
    out.xp = el("xp-fill").style.width;
    out.pips = el("jump-pips").children.length + "/" + el("jump-pips").querySelectorAll(".empty").length;
    out.button = el("btn-interact").className ? el("btn-interact").className + ": " + text("btn-interact") : "";
    out.boss = el("boss-bar-wrap").classList.contains("active")
      ? [text("boss-name"), text("boss-status-tag"), el("boss-fill").style.width, el("boss-fill").className].join(" | ") : "";
    return out;
  }
  const endText = () => ["end-title", "end-sub", "end-time", "end-lvl", "end-kills", "end-gold", "end-mini", "end-boss"].map((id) => el(id).textContent).join(" | ");

  /* ---------- Driving ---------- */
  // A fresh run from a seed, with every top-level variable that startRun() leaves alone put back to its default.
  T.begin = function (seed) {
    T.seed(seed);
    T.now = 1000;
    for (const k in keys) keys[k] = false;
    for (const k in sounds) delete sounds[k];
    shakeAmt = 0; hitstopTimer = 0; camDist = 17.5; camManualCooldown = 0; autoCam = false;
    bannerTimer = 0; toastTimer = 0;
    sfx.xpCombo = 0; sfx.lastXpT = 0;
    startRun();
  };
  // Point the joystick so that the player walks along a world direction whatever the camera does.
  T.steer = function (dx, dz, mag = 1) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) { inputState.joyX = inputState.joyY = 0; return; }
    dx /= l; dz /= l;
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    inputState.joyX = (dx * c - dz * s) * mag;
    inputState.joyY = (dx * s + dz * c) * mag;
  };
  T.jump = () => { inputState.jumpQueue = 0.14; };

  T.traces = {};       // name -> function that calls part() one or more times (see scenarios.js)
  let rec = null;      // recording of the trace that is running
  let window_ = null;  // { part, from, to }: also dump every tick in this range (used by --ref)

  /* One recorded run. o: { seed, secs, every, setup(), input(tick), until() }.
     Level-up and shrine windows are answered at once by o.pick(count) (default: rotate through the cards). */
  T.part = function (name, o) {
    T.begin(o.seed);
    if (o.setup) o.setup();
    const p = { name, sim: { hash: [], cp: [] }, fx: { hash: [], cp: [] }, ui: { log: [], cp: [] } };
    rec.parts.push(p);
    const h = { sim: {}, fx: {} };
    let banner = "", toast = "", picks = 0, tick = 0;
    const at = () => (tick / 60).toFixed(2);

    const previous = {};
    const checkpoint = () => {
      const t = tick / 60;
      for (const kind of ["sim", "fx"]) {
        const now = snapshot(kind);
        for (const sec in now) { // "=" means unchanged since the previous checkpoint
          const text = JSON.stringify(now[sec]);
          if (previous[sec] === text) now[sec] = "="; else previous[sec] = text;
        }
        p[kind].cp.push({ t, ...now });
      }
      p.ui.cp.push({ t, ...hudText() });
    };
    const hashTick = () => {
      for (const kind of ["sim", "fx"]) {
        for (const sec in SECTIONS[kind]) {
          const s = SECTIONS[kind][sec], rows = s.rows();
          let v = mix(h[kind][sec] || 0, rows.length);
          for (const row of rows) for (const f of s.fields) v = mix(v, row[f]);
          h[kind][sec] = v;
        }
      }
    };
    const storeHash = () => {
      for (const kind of ["sim", "fx"]) {
        const line = [];
        for (const sec in h[kind]) line.push((h[kind][sec] >>> 8).toString(16).padStart(6, "0"));
        p[kind].hash.push(line.join(" "));
      }
    };
    const watchUi = () => {
      const b = el("announce-banner"), bt = b.className + ": " + b.textContent;
      if (bt !== banner) { banner = bt; p.ui.log.push(`${at()} banner ${bt}`); }
      const tt = el("relic-toast").className + ": " + el("toast-ico").textContent + " " + el("toast-title").textContent + " - " + el("toast-desc").textContent;
      if (tt !== toast) { toast = tt; p.ui.log.push(`${at()} toast ${tt}`); }
    };

    // The generated map never moves, so one hash is enough (the `world` trace lists it in full).
    let map = G.props.length;
    for (const list of [G.props, G.pots, G.chests, G.shrines]) for (const q of list) for (const f of ["kind", "x", "y", "z", "r", "sc", "ry"]) map = mix(map, q[f]);
    p.sim.map = (map >>> 0).toString(16);
    checkpoint();
    const last = Math.round(o.secs * 60);
    while (tick < last) {
      if (appMode === "upgrade") {
        const cards = pendingChoices.map((c) => `${c.kind}/${c.id}/${c.rarity.id}${c.isNew ? "/new" : ""} "${c.name}: ${c.desc}"`);
        const idx = o.pick ? o.pick(picks) : picks % pendingChoices.length;
        picks++;
        p.ui.log.push(`${at()} ${el("upgrade-title").textContent} ${cards.join(" ; ")} => ${idx}`);
        T.now += 200; // the cards ignore clicks for a moment after they appear
        pickUpgrade(idx);
      }
      if (appMode !== "play") break;
      if (o.input) o.input(tick);
      stepGameplay(DT);
      T.now += 1000 / 60;
      tick++;
      hashTick();
      watchUi();
      if (window_ && window_.part === name && tick > window_.from && tick <= window_.to) {
        rec.ticks.push({ tick, sim: snapshot("sim", true), fx: snapshot("fx", true) });
      }
      if (tick % 60 === 0) storeHash();
      if (tick % Math.round(o.every * 60) === 0) checkpoint();
      if (o.until && o.until()) break;
    }
    if (tick % 60 !== 0) storeHash();
    if (appMode === "end") p.ui.log.push(`${at()} END ${endText()}`);
    if (tick % Math.round(o.every * 60) !== 0) checkpoint();
    return p;
  };

  // The generated map of a seed, as readable lines.
  T.recordMap = function (name, seed) {
    T.begin(seed);
    const line = (kind, q) => [kind, ...["x", "y", "z", "r", "sc", "ry"].map((f) => f + "=" + show(q[f], 2))].join(" ");
    const map = [
      ...G.props.map((q) => line(q.kind, q)), ...G.pots.map((q) => line("pot", q)),
      ...G.shrines.map((q) => line("shrine", q)), ...G.chests.map((q) => line("chest", q)),
    ];
    rec.parts.push({ name, sim: { map, hash: [], cp: [] }, fx: { hash: [], cp: [] }, ui: { log: [], cp: [] } });
  };

  T.runTrace = function (name, tickWindow) {
    rec = { parts: [], ticks: [] };
    window_ = tickWindow || null;
    T.traces[name]();
    const sectionNames = { sim: Object.keys(SECTIONS.sim), fx: Object.keys(SECTIONS.fx) };
    return { ...rec, fields: T.fields, fullFields: fullFields(), sectionNames };
  };
})();
