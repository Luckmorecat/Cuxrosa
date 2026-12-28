/* In-page, after harness.js: how often large parts of the picture flash. Used by tests/flashes.js and by effects:calm.

   More than three flashes in a second over a large part of the screen can harm people with photosensitive epilepsy. This follows
   the general flash of WCAG 2.3.1: a flash is two changes of a tenth of full brightness, there and back again, where the darker
   one is below 0.8. It counts as soon as a quarter of any window of 341 x 256 pixels does that together. "Red" is the same for
   strong reds. It is a careful reading of that rule, not a certified test.

   What is measured is the light that effects add: the picture minus the same one without effects, shots of the hero, white hits
   and foes that wind up. Without that, every foe that walks over bright sand would count. The canvas has half the size of the page
   that it stands for.

   Many small things that sweep over the same place count like a blinking screen. A second number tells them apart: how often the
   light of a whole window goes up and down by a tenth. */
(() => {
  "use strict";
  const CELL = 4, WIDE = 43, TALL = 32; // canvas pixels of a cell, 8 of the page. Cells of a window
  const TOGETHER = 4, SECOND = 60, SHARE = 0.25; // pictures
  const linear = Float32Array.from({ length: 256 }, (_, v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  let W, H, pixels;

  function cells() {
    renderScene();
    const { gl } = engine, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    W = Math.floor(w / CELL); H = Math.floor(h / CELL);
    if (!pixels || pixels.length !== w * h * 4) pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const light = new Float32Array(W * H), red = new Float32Array(W * H), n = CELL * CELL;
    for (let y = 0; y < H * CELL; y++) for (let x = 0; x < W * CELL; x++) {
      const i = (y * w + x) * 4, c = (y >> 2) * W + (x >> 2), r = linear[pixels[i]], g = linear[pixels[i + 1]], b = linear[pixels[i + 2]], all = r + g + b;
      light[c] += (r * 0.2126 + g * 0.7152 + b * 0.0722) / n;
      if (all > 0.05 && r / all >= 0.8) red[c] += Math.max(0, r - g - b) * 320 / n;
    }
    return { light, red };
  }
  // The same moment, camera and shaking, once with and once without all that may flash
  function added() {
    const before = fxSeed, seen = cells(), after = fxSeed, keep = { putEffects, putHazards, putParticles, putProjectiles, windupLook };
    const flash = G.enemies.map((e) => e.flash), { invuln, flash: hurt } = G.player, { auraPulse } = G, { hit } = STATES;
    putEffects = putHazards = putParticles = () => {}; windupLook = () => STATES.usual; G.auraPulse = 0;
    STATES.hit = { ...hit, glow: STATES.usual.glow, line: 0, flash: 0 }; // foes that have just died are lit, too
    putProjectiles = (s, hurts) => { if (hurts === "hero") keep.putProjectiles(s, hurts); };
    for (const e of G.enemies) e.flash = 0;
    G.player.invuln = G.player.flash = 0;
    fxSeed = before;
    const bare = cells();
    fxSeed = after;
    ({ putEffects, putHazards, putParticles, putProjectiles, windupLook } = keep); G.auraPulse = auraPulse; STATES.hit = hit;
    G.enemies.forEach((e, i) => { e.flash = flash[i]; });
    Object.assign(G.player, { invuln, flash: hurt });
    for (let c = 0; c < seen.light.length; c++) {
      seen.light[c] = Math.min(seen.light[c], bare.light[c]) >= 0.8 ? 0 : seen.light[c] - bare.light[c];
      seen.red[c] -= bare.red[c];
    }
    return seen;
  }

  // Follows one quantity: where does it turn, and how much of each window turns together
  class Turns {
    constructor(least) { Object.assign(this, { least, last: null, windows: [], most: 0, at: 0, cells: 0 }); }
    add(now, i) {
      const N = now.length;
      if (!this.last) { this.last = now.slice(); this.way = new Int8Array(N); this.when = new Int32Array(N).fill(-99); this.times = Array.from({ length: N }, () => []); return; }
      const { last, way, when, times } = this;
      for (let c = 0; c < N; c++) {
        const d = now[c] - last[c], to = Math.sign(d);
        if (to === way[c]) last[c] = now[c];
        else if (Math.abs(d) >= this.least) { way[c] = to; last[c] = now[c]; when[c] = i; times[c].push(i); }
      }
      let hot = 0;
      for (const list of times) { while (list.length && list[0] <= i - SECOND) list.shift(); if (list.length > 6) hot++; }
      this.cells = Math.max(this.cells, hot / N);
      // How many cells turned `to` in the last 1, 2, 3... pictures, summed up from the corner, so that any window takes 4 numbers
      for (const to of [1, -1]) {
        const sums = Array.from({ length: TOGETHER }, () => new Int32Array((W + 1) * (H + 1)));
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const c = y * W + x, k = (y + 1) * (W + 1) + x + 1, ago = way[c] === to ? i - when[c] : TOGETHER;
          for (let t = 0; t < TOGETHER; t++) { const sum = sums[t]; sum[k] = (ago <= t ? 1 : 0) + sum[k - 1] + sum[k - W - 1] - sum[k - W - 2]; }
        }
        let n = 0;
        for (let y = 0; y + TALL <= H; y += 4) for (let x = 0; x + WIDE <= W; x += 5, n++) {
          const window = this.windows[n] || (this.windows[n] = []), before = window[window.length - 1];
          if (before && (before.to === to || before.i === i)) continue;
          // What has turned until the last time does not count again
          const sum = sums[Math.min(TOGETHER, before ? i - before.i : TOGETHER) - 1], a = y * (W + 1) + x, b = a + TALL * (W + 1);
          if (sum[b + WIDE] - sum[a + WIDE] - sum[b] + sum[a] < SHARE * WIDE * TALL) continue;
          window.push({ i, to });
          const flashes = window.filter((turn) => turn.i > i - SECOND).length / 2;
          if (flashes > this.most) { this.most = flashes; this.at = i; this.turns = window.filter((turn) => turn.i > i - SECOND).map((turn) => turn.i * turn.to).join(" "); this.window = [x * CELL * 2, (H - y - TALL) * CELL * 2]; }
        }
      }
    }
  }

  // The same for the light of each window as a whole
  class Means {
    constructor(least) { Object.assign(this, { least, windows: [], most: 0 }); }
    add(now, i) {
      const sum = new Float32Array((W + 1) * (H + 1));
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y + 1) * (W + 1) + x + 1; sum[k] = now[y * W + x] + sum[k - 1] + sum[k - W - 1] - sum[k - W - 2]; }
      let n = 0;
      for (let y = 0; y + TALL <= H; y += 4) for (let x = 0; x + WIDE <= W; x += 5, n++) {
        const a = y * (W + 1) + x, b = a + TALL * (W + 1), light = (sum[b + WIDE] - sum[a + WIDE] - sum[b] + sum[a]) / (WIDE * TALL);
        const window = this.windows[n] || (this.windows[n] = { last: light, way: 0, turns: [] }), d = light - window.last, to = Math.sign(d);
        if (to === window.way) window.last = light;
        else if (Math.abs(d) >= this.least) {
          window.way = to; window.last = light; window.turns.push(i);
          while (window.turns[0] <= i - SECOND) window.turns.shift();
          this.most = Math.max(this.most, window.turns.length / 2);
        }
      }
    }
  }

  /* Plays `steps` steps and says how often it flashes in the worst second: { light, red: flashes per second in the worst window,
     whole: how often the light of a whole window goes up and down in a second, cells: largest share of the picture where single cells flash more than three times in a second, at: step of the worst one } */
  window.measureFlashes = ({ stage, live, steps = 180 }) => {
    if (stage) stage();
    const light = new Turns(0.1), red = new Turns(20), whole = new Means(0.1);
    for (let i = 0; i < steps; i++) {
      if (live) live(i);
      stepGameplay(1 / 60);
      passFxTime(1 / 60);
      const now = added();
      light.add(now.light, i); red.add(now.red, i); whole.add(now.light, i);
    }
    return { light: light.most, red: red.most, whole: whole.most, cells: light.cells, at: light.at, turns: light.turns, window: light.window, redTurns: red.turns, redWindow: red.window };
  };

  /* ---------- Fights ---------- */
  const FIRST = ["sword", "aura", "lightning", "firestaff"], SECONDS = ["sword", "banana", "lightning", "firestaff"];
  const BUILDS = {
    typical: { weapons: FIRST, lvl: 3, tomes: { quantity: 1, haste: 1 } },
    strong: { weapons: FIRST, lvl: 5, tomes: { quantity: 2, haste: 3, size: 2 }, over: true, foes: 60, events: true },
    strongest: { weapons: FIRST, lvl: 6, tomes: { quantity: 5, haste: 4, size: 3 }, over: true, foes: 100, tough: true },
    "strongest with banana": { weapons: SECONDS, lvl: 6, tomes: { quantity: 5, haste: 4, size: 3 }, over: true, foes: 100, tough: true },
    // All upgrades in one weapon, but the sword of the hero is there as well and profits from the tomes. The last two are extremes:
    // 4 is allowed there, as long as `whole` is at most 3
    "large bananas": { weapons: ["banana"], lvl: 7, tomes: { quantity: 2, haste: 2, size: 3 }, foes: 60, tough: true },
    "mostly banana": { weapons: ["banana"], lvl: 7, tomes: { quantity: 5, haste: 4, size: 3 }, over: true, foes: 60, tough: true, most: 4 },
    "mostly firestaff": { weapons: ["firestaff"], lvl: 7, tomes: { quantity: 5, haste: 4, size: 3 }, over: true, foes: 60, tough: true, most: 4 },
  };
  // A weapon that no build above has gets one of its own
  const unknown = Object.keys(WEAPONS).filter((id) => !Object.values(BUILDS).some((b) => b.weapons.includes(id))).map((id) => [`mostly ${id}`, { ...BUILDS["mostly firestaff"], weapons: [id] }]);
  Object.assign(BUILDS, Object.fromEntries(unknown));
  window.flashFights = { added: unknown.map(([name]) => name), builds: Object.keys(BUILDS), limits: Object.fromEntries(Object.entries(BUILDS).map(([name, b]) => [name, b.most || 3])), places: ["swarm", "boss", "king", "day"], difficulties: Object.keys(DIFFICULTIES) };
  /* boss: the king comes, and dozens of foes are there already. king: the end of a fight with him, after `wait` seconds. He charges in
     his last phase, whoever comes to help him, too, and the hero runs around. On Normal and Hard most of them are still alive then */
  window.measureFight = (name, place, level, { steps = 180, seed = 9, weapons, difficulty = "easy", wait = place === "king" ? 9 : 0 } = {}) => {
    const build = { ...BUILDS[name], ...(weapons && { weapons }) }, better = RARITIES[1];
    engine.look = { ...engine.look, effects: level };
    engine.resize();
    const live = (i) => {
      const p = G.player;
      if (place === "king") { const a = (i + 60 * wait) / 90; __T.steer(Math.cos(a), Math.sin(a)); G.xp = 0; }
      p.hp = G.stats.maxHp;
      if (build.over) G.overchargeTimer = 5;
      if (build.tough && i % 10 === 0) for (const e of G.enemies) if (!e.isMainBoss) e.hp = e.maxHp;
      if (!build.events) return;
      if (i === 40) playEffect("levelUp", p.x, p.y, p.z);
      if (i === 60) playEffect("treasure", p.x + 2, p.y + 1, p.z);
      if (i === 90) dropPickup(p.x, p.z, "pow_nuke", 1);
      if (i === 105) dropPickup(p.x, p.z, "heart", 1);
      if (i === 120) dropPickup(p.x, p.z, "pow_magnet", 1);
    };
    return measureFlashes({
      steps, live,
      stage() {
        __T.begin(seed, { difficulty });
        fxTime = 0; fxSeed = seed; // the same pictures each time
        lastPicture = Infinity; // also in a page that has shown nothing yet: else all foes would come out of the ground at once there
        Object.assign(G, place === "day" ? { elapsed: 250, timeLeft: 50 } : { elapsed: 330, timeLeft: -30, finalSwarm: true });
        Object.assign(G, { mini1Spawned: true, mini2Spawned: true, swarmWave: 2, level: 16, xpNext: 1e9 });
        Object.assign(G.player, { x: 0, z: 14, y: terrainHeight(0, 14) });
        if (place === "boss" || place === "king") { G.spawnTimer = 1e6; summonMainBoss(); }
        if (place === "king") Object.assign(G.enemies[0], { phase: 3, hp: 1e7, maxHp: 1e7, harmless: 0, atkCd: 0.3 });
        for (const id of build.weapons) for (let i = 0; i < build.lvl; i++) applyUpgrade(G, { kind: "weapon", id, rarity: better });
        for (const id in build.tomes) for (let i = 0; i < build.tomes[id]; i++) applyUpgrade(G, { kind: "tome", id, rarity: better });
        const n = build.foes || 46;
        for (let i = 0; i < n; i++) {
          const a = i * 2.4, r = 3 + 14 * Math.sqrt(i / n);
          spawnFoe(["goblin", "archer", "golem"][i % 5 % 3], G.player.x + Math.cos(a) * r, G.player.z + Math.sin(a) * r, i % 9 === 4);
          if (build.tough) { const e = G.enemies[G.enemies.length - 1]; e.hp = e.maxHp = 1e6; }
        }
        camYaw = 0; camPitch = 0.44; camDist = 17.5;
        for (let i = -60 * wait; i < 0; i++) { live(i); stepGameplay(1 / 60); passFxTime(1 / 60); }
      },
    });
  };

  /* A bot plays a run by the rules of the game: in a wide circle, away from what is close, and it takes every new weapon. Three
     seconds out of every `every` are measured */
  window.measureRun = (seed, { from = 48, to = 420, every = 12, level = 2, difficulty = "easy" } = {}) => {
    let tick = 0;
    const list = [], bot = () => {
      const p = G.player, a = ++tick / 240;
      p.hp = G.stats.maxHp;
      let x = Math.cos(a) * 22 - p.x, z = Math.sin(a) * 22 - p.z;
      const l = Math.hypot(x, z) || 1;
      x /= l; z /= l;
      for (const e of G.enemies) { const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || 1; if (d < 7) { x += dx / d * (7 - d) * 0.25; z += dz / d * (7 - d) * 0.25; } }
      __T.steer(x, z);
      if (tick % 150 === 0) __T.jump();
      while (appMode === "upgrade") { __T.now += 200; pickUpgrade(Math.max(0, pendingChoices.findIndex((c) => c.kind === "weapon")), true); }
    };
    __T.begin(seed, { difficulty });
    engine.look = { ...engine.look, effects: level };
    while (tick < to * 60 && appMode !== "end") {
      if (tick >= from * 60 && tick % (every * 60) === 0) list.push({ second: tick / 60, foes: G.enemies.length, weapons: Object.values(G.weapons).map((w) => w.id + w.lvl).join(" "), ...measureFlashes({ live: bot }) });
      else { bot(); stepGameplay(1 / 60); passFxTime(1 / 60); }
    }
    return list;
  };
})();
