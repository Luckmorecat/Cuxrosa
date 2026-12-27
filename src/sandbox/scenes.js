"use strict";

/* Staged scenes, for the sandbox, the benchmark and the pictures of tests/shots.js. Everything is seeded, so a scene is the
   same every time. Foes, bosses and weapons come from the game's tables, so new ones show up by themselves.

   A scene:
     title, group   for the list in the sandbox; without a title it is only there for shots.js
     stage(o)       arranges the state. o: choices of the user, see `options`
     options        which choices the scene understands: foes, mix, phase, shield, show
     stations       for `show`: { id: title }
     live(t)        called before every tick, t: seconds since the start. Keeps effects going that would end
     focus          { x, y, z } that the camera of the sandbox turns around. Without it, and while playing, that is the hero
     room           { half, height }: how much should be in the picture. Moves the camera of the sandbox away on a narrow screen
     steps          simulate this many ticks after staging
     still          a snapshot of something short: the sandbox opens it paused
     freeze         the sandbox opens it with foes that stand still
     hud            keep the HUD and the damage numbers in pictures       phone  take the picture on a portrait phone
     play           opens with the controls of the game                          noPicture  not for shots.js

   begin(seed, choice): starts a run with this seed, choice: { hero, map } if the user has none. Given by the caller, because
   tests and sandbox control chance in their own way. */
function makeScenes(begin) {
  const P = () => G.player;
  const ground = (x, z) => terrainHeight(x, z);

  function empty(seed = 1, choice) {
    begin(seed, choice);
    G.spawnTimer = 1e6;
    G.props = []; G.pots = []; G.shrines = []; G.chests = []; G.weapons = {};
    put(P(), 0, 0);
  }
  function put(o, x, z) { o.x = x; o.z = z; o.y = ground(x, z); return o; }
  function camera(dist, pitch, yaw = 0) { camDist = dist; camPitch = pitch; camYaw = yaw; }
  const last = (list) => list[list.length - 1];
  const newest = () => last(G.enemies);
  function foe(id, x, z, elite, yaw = 0) { spawnFoe(id, x, z, elite); return Object.assign(newest(), { yaw, bob: 0 }); }
  function boss(summon, x, z, yaw = 0) { summon(); return Object.assign(put(newest(), x, z), { yaw, bob: 0 }); }
  const weapon = (id, times = 1) => { for (let i = 0; i < times; i++) applyUpgrade(G, { kind: "weapon", id, rarity: RARITIES[1] }); };
  const tome = (id, times = 1) => { for (let i = 0; i < times; i++) applyUpgrade(G, { kind: "tome", id, rarity: RARITIES[0] }); };
  // Every regular foe, normal and elite, evenly spread along a line. Returns how much of the picture they need.
  function lineUp(z, gap, elites, shift = 0) {
    const ids = Object.keys(FOE_DEFS), list = elites ? ids.flatMap((id) => [[id, false], [id, true]]) : ids.map((id) => [id, false]);
    list.forEach(([id, elite], i) => foe(id, (i - (list.length - 1) / 2) * gap + shift, z, elite));
    return { half: list.length / 2 * gap + Math.abs(shift), height: 6 };
  }
  // Puts the camera behind the hero, with the boss ahead
  const cameraAt = (b, dist, pitch) => camera(dist, pitch, Math.atan2(P().x - b.x, P().z - b.z));
  // The middle of the boss fight, in the arena, with nothing between the camera and the king.
  function bossArena(seed, x, z) {
    begin(seed);
    G.spawnTimer = 1e6; G.elapsed = 280; G.timeLeft = 20; G.mini1Spawned = G.mini2Spawned = true; G.swarmWave = 2; G.level = 12;
    put(P(), PORTAL_X + x, PORTAL_Z + z); P().yaw = Math.atan2(-x, -z);
    const clear = (o) => Math.hypot(o.x - P().x, o.z - P().z) > 19;
    G.props = G.props.filter(clear); G.chests = G.chests.filter(clear);
    summonMainBoss();
    return newest();
  }
  // Puts the boss into a phase. shield: at the start of it, with the shield up and the altars waiting.
  function setPhase(b, phase, shield) {
    const ends = b.def.phases;
    b.phase = clamp(Math.round(phase), 1, ends.length + 1);
    if (b.phase === 1) return;
    const end = ends[b.phase - 2];
    b.hp = b.maxHp * end.below;
    if (!shield) return;
    b.phase--;
    enterBossShieldPhase(b, end.altars);
  }
  // A crowd of regular foes around the player. mix: ids, else every kind there is.
  function crowd(n, near, spread, mix) {
    const ids = mix && mix.length ? mix : Object.keys(FOE_DEFS);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4, r = near + spread * Math.sqrt(i / n);
      // All of them have their turn. With fewer than five kinds the first ones come more often
      foe(ids[i % Math.max(5, ids.length) % ids.length], P().x + Math.cos(a) * r, P().z + Math.sin(a) * r, i % 9 === 4);
    }
  }
  const PICKUPS = ["xp", "gold", "heart", "pow_meat", "pow_magnet", "pow_overcharge", "pow_nuke"];
  function pickups(n, dist) {
    for (let i = 0; i < n; i++) dropPickup(P().x + Math.cos(i) * dist, P().z + Math.sin(i) * dist, i % 3 ? "xp" : "gold", 5);
  }
  const at = (x, z, lift = 0) => ({ x, y: ground(x, z) + lift, z });
  const hazard = (kind, x, z, o) => G.hazards.push({ kind, ...at(x, z, 0.15), hit: true, dmg: 0, ...o });
  // Something that a foe shoots. It does no harm
  const shot = (kind, x, z, o) => G.projectiles.push({ kind, fromPlayer: false, ...at(x, z), vx: 0, vy: 0, vz: 0, dmg: 0, ...o });

  /* ---------- Effects galleries ----------
     Stations on a grid, each repeats one effect or shows one thing. `every`: seconds between two plays. `big`: stands behind
     the grid, because it needs more room. `half`, `height`: what it needs when it is shown alone. */
  const GAP = 8;
  const STATIONS = {
    lane: {
      title: "Charge lane", every: 1.4,
      play: (x, z) => hazard("lane", x, z - 3, { ang: 0, len: 7, width: 2.4, life: 0.72, maxLife: 0.72 }),
    },
    shockwave: { title: "Shockwave", every: 1.5, play: (x, z) => hazard("shockwave", x, z, { r: 0.6, maxR: 4.4, speed: 3.4, life: 1.6 }) },
    meteor: { title: "Meteor", every: 1.4, play: (x, z) => hazard("meteor", x, z, { r: 3.6, life: 1.25, maxLife: 1.25 }) },
    blast: {
      title: "Fireball hits", every: 1.2, play(x, z) {
        hazard("blast", x, z, { r: 3.6, life: 0.22, maxLife: 0.22 });
        playEffect("explosion", x, ground(x, z) + 1.3, z, { size: 3.6 });
      },
    },
    firepatch: {
      title: "Burning patch", every: 1.6,
      play: (x, z) => hazard("firepatch", x, z, { r: 2, life: 1.4, maxLife: 1.4, tick: 9 }),
    },
    arrow: { title: "Arrow", every: 0.6, play: (x, z) => shot("arrow", x - 4, z, { vx: 14, life: 0.55, r: 0.5 }) },
    ember: { title: "Ember", every: 0.7, play: (x, z) => shot("ember", x - 4, z, { vx: 12, life: 0.65, r: 0.65 }) },
    shrine: { title: "Shrine", place: (x, z) => G.shrines.push({ ...at(x, z), progress: 0, used: false, r: 3.6 }) },
    altar: { title: "Altar", place: (x, z) => G.altars.push({ ...at(x, z), progress: 0, done: false, r: 3 }) },
    chest: { title: "Golden chest", place: (x, z) => G.chests.push({ ...at(x, z), free: true, opened: false, ry: 0, bob: 0 }) },
    elite: { title: "Elite crown", place: (x, z) => foe(Object.keys(FOE_DEFS)[0], x, z, true) },
    shield: {
      title: "Shield dome", height: 9, every: 1.6, play: (x, z) => hitShield({ x, z }, x + Math.sin(G.elapsed * 1.3), z + Math.cos(G.elapsed * 1.3)), place(x, z) {
        const { x: px, z: pz } = P(); // summoning it moves the player into its arena
        boss(summonMainBoss, x, z).shielded = true;
        G.mainBossSummoned = false; // daylight
        put(P(), px, pz);
        raiseShield();
      },
    },
    pickups: {
      title: "Pickups", place(x, z) {
        PICKUPS.forEach((k, i) => {
          dropPickup(x + (i % 4 - 1.5 + (i > 3 ? 0.5 : 0)) * 1.7, z + (i > 3 ? 1.2 : -1.2), k, 5);
          Object.assign(last(G.gems), { vy: 0, bob: 0.6, y: ground(x, z) + 0.6 });
        });
      },
    },
    // The portal belongs to the map. A copy of the map lasts until the next scene
    portal: { title: "Boss portal", big: true, half: 8, height: 15, place: (x, z) => useMap({ ...MAP, portal: { ...MAP.portal, x, z } }) },
  };
  // One station for everything that playEffect() can start: [size, metres above the ground], if not 1 and 0.1
  const AS_IN_THE_GAME = {
    hit: [1, 1.2], crit: [1, 1.2], explosion: [3.6, 1.3], zap: [3], impact: [3.6], poof: [1, 0.7], downfall: [2.4, 2.4], blessing: [3.4],
    treasure: [1, 1], shatter: [2.4, 2.6], nuke: [3.6], burst: [1, 1], airJump: [1, 1.2],
  };
  const SHORT = Object.fromEntries(Object.values(EFFECTS).filter((effect) => !effect.lasts).map(({ id, rows }) => {
    const words = id.replace(/[A-Z]/g, (letter) => " " + letter.toLowerCase()), [size, high = 0.1] = AS_IN_THE_GAME[id] || [1];
    return [id, {
      title: words[0].toUpperCase() + words.slice(1), every: Math.max(...rows.map((row) => row.wait + row.life)) + 0.6,
      play: (x, z) => playEffect(id, x, ground(x, z) + high, z, { size, toX: 1, count: 12, color: toRgb(Object.values(FOE_DEFS)[0].color) }),
    }];
  }));
  const DUMMIES = [[-3.6, 3.4], [0, 5], [3.6, 3.4]];
  // The hero and his targets stand in front, everything else in rows behind them.
  function gallery(stations, show, withWeapons) {
    empty(1, { map: "studio" }); // flat ground
    const single = STATIONS[show] || SHORT[show], only = single ? show : show === "weapons" || WEAPONS[show] ? "weapons" : "";
    const columns = window.innerWidth < window.innerHeight ? 3 : 5, ids = Object.keys(stations).filter((id) => !stations[id].big), big = Object.keys(stations).length - ids.length;
    const behind = Math.ceil(ids.length / columns), rows = behind + big * 1.5, spots = {};
    if (only === "weapons" || withWeapons && !only) {
      spots.weapons = { title: "", x: 0, z: 0 };
      for (const [x, z] of DUMMIES) foe(Object.keys(FOE_DEFS)[0], x, z, false, Math.PI);
    } else put(P(), 0, 50); // behind the camera, but not too far: foes that are more than 64 away move next to him
    if (single) spots[only] = { ...single, x: 0, z: 0 };
    if (!only) {
      ids.forEach((id, i) => {
        spots[id] = { ...stations[id], x: (i % columns - (columns - 1) / 2) * GAP, z: -GAP * (1.2 + Math.floor(i / columns)) };
      });
      for (const id in stations) if (stations[id].big) spots[id] = { ...stations[id], x: 0, z: -GAP * (1.7 + behind) };
    }
    for (const s of Object.values(spots)) if (s.place) s.place(s.x, s.z);
    P().yaw = 0;
    camera(0, only ? 0.45 : 0.75);
    if (!only) {
      return { spots, focus: { x: 0, y: 0, z: -GAP * rows / 2 }, room: { half: columns * GAP / 2, height: (rows + 1) * GAP * 0.86 } };
    }
    const { half = 6.5, height = 6 } = single || {};
    return { spots, focus: { x: 0, y: height > 6 ? height * 0.4 : 1.5, z: 0 }, room: { half, height } };
  }

  const titles = (stations) => Object.fromEntries(Object.entries(stations).map(([id, s]) => [id, s.title]));
  const SCENES = {
    /* ---------- Models ---------- */
    "lineup": {
      title: "Hero and foes", group: "Characters", freeze: true,
      stage() { empty(); P().yaw = 0; put(P(), 0, 1); this.room = lineUp(-2.5, 3.2, true); camera(12, 0.22); },
    },
    "foes-close": { // in front of the hero, who stands in a gap
      title: "Foes, close", group: "Characters", freeze: true,
      stage() { empty(); P().yaw = 0; this.room = lineUp(2.2, 2.7, false, 1.35); camera(8.5, 0.18); },
    },
    "bosses": {
      title: "Bosses", group: "Characters", freeze: true, room: { half: 11, height: 10 },
      stage() {
        empty();
        const minis = Object.keys(MINIBOSS_DEFS);
        minis.forEach((n, i) => boss(() => spawnMiniBoss(Number(n)), (i - (minis.length - 1) / 2) * 15, -5));
        boss(summonMainBoss, 0, -9);
        G.mainBossSummoned = false; // daylight for the line-up
        P().yaw = 0; put(P(), 0, 2); // summoning the king moved the player into the arena
        camera(17, 0.24);
      },
    },
    "hero-front": { title: "Hero, front", group: "Snapshots", still: true, stage() { empty(); P().yaw = 0.45; camera(6.5, 0.12); } },
    "hero-back": { title: "Hero, back", group: "Snapshots", still: true, stage() { empty(); P().yaw = Math.PI - 0.45; camera(6.5, 0.35); } },
    "props": {
      title: "Props and places", group: "World", room: { half: 13, height: 8 },
      stage() {
        empty(); P().yaw = 0; put(P(), 0, 3);
        G.props.push(
          { kind: "tree", ...at(-9, -6), r: 1.15, sc: 1, ry: 0.4 }, { kind: "tree", ...at(-11.5, -3), r: 1.15, sc: 1.25, ry: 2 },
          { kind: "rock", ...at(9.5, -5), r: 1.35, sc: 1, ry: 0.5 }, { kind: "rock", ...at(12, -2), r: 1.9, sc: 1.45, ry: 1.9 });
        G.shrines.push({ ...at(0, -9), progress: 0.4, used: false, r: 4.5 });
        G.chests.push({ ...at(-4.5, -1), free: false, opened: false, ry: 0.3, bob: 0 },
          { ...at(4.5, -1), free: true, opened: false, ry: -0.3, bob: 0 });
        G.pots.push({ ...at(-2.5, 2), alive: true, r: 0.9 }, { ...at(-6.5, 1), alive: true, r: 0.9 });
        G.altars.push({ ...at(8.5, 2.5), progress: 0.5, done: false, r: 2 });
        camera(16, 0.32);
      },
    },
    "pickups": {
      title: "Pickups", group: "Snapshots", still: true, room: { half: 5, height: 4 },
      stage() {
        empty(); P().yaw = 0; put(P(), 0, 3);
        PICKUPS.forEach((k, i) => {
          dropPickup((i - 3) * 1.3, 4.6, k, 5);
          const g = G.gems[i];
          g.vy = 0; g.bob = 0.6;
        });
        camera(9, 0.3);
      },
    },

    /* ---------- Effects ---------- */
    "effects": {
      title: "Effects gallery", group: "Effects", noPicture: true, options: ["show"], freeze: true, spots: {}, stations: titles(STATIONS), weapons: true,
      stage({ show } = {}) { Object.assign(this, gallery(STATIONS, show, true), { played: {}, only: WEAPONS[show] ? show : "" }); },
      live(t) {
        for (const id in this.spots) {
          const s = this.spots[id];
          if (s.play && !(t < (this.played[id] ?? 0))) { s.play(s.x, s.z); this.played[id] = t + s.every; }
        }
        // Every weapon has its turn
        if (!this.spots.weapons) return;
        const ids = Object.keys(WEAPONS), id = this.only || ids[Math.floor(t / 2.6) % ids.length];
        if (G.weapons[id]) return;
        G.weapons = {};
        G.projectiles = G.projectiles.filter((pr) => !pr.fromPlayer);
        weapon(id);
        G.weapons[id].cdTimer = 0.3;
        this.spots.weapons.title = WEAPONS[id].name;
      },
    },
    "effects-short": {
      title: "Short effects", group: "Effects", noPicture: true, options: ["show"], freeze: true, spots: {}, stations: titles(SHORT),
      stage({ show } = {}) { Object.assign(this, gallery(SHORT, show, false), { played: {}, only: WEAPONS[show] ? show : "" }); },
      live(t) { SCENES.effects.live.call(this, t); },
    },
    "effects-heavy": {
      title: "Everything at once", group: "Effects", noPicture: true, options: ["foes", "mix"], hud: true, steps: 20,
      stage({ foes = 30, mix } = {}) {
        begin(11);
        G.spawnTimer = 1e6; G.elapsed = 200; G.timeLeft = 100; G.mini1Spawned = G.mini2Spawned = true; G.swarmWave = 2; G.level = 12;
        put(P(), 6, 20); P().yaw = Math.PI;
        for (const id in WEAPONS) weapon(id, 3);
        tome("quantity", 3); tome("haste", 3);
        crowd(foes, 5, 15 * Math.sqrt(foes / 28), mix);
        pickups(30, 12);
        camera(19, 0.5);
      },
      live(t) {
        const p = P(), step = Math.round(t * 60);
        G.overchargeTimer = 5;
        if (step % 45 === 0) hazard("shockwave", p.x + 9, p.z - 6, { r: 2, maxR: 28, speed: 15, life: 1.8 });
        if (step % 30 === 0) hazard("meteor", p.x + Math.cos(step) * 10, p.z + Math.sin(step) * 10, { r: 4.2, life: 1.25, maxLife: 1.25 });
        if (step % 40 === 0) hazard("lane", p.x - 8, p.z - 8, { ang: step, len: 20, width: 3, life: 0.72, maxLife: 0.72 });
        if (step % 20 === 0) hazard("firepatch", p.x + Math.sin(step) * 7, p.z + Math.cos(step) * 7, { r: 2, life: 1.4, maxLife: 1.4, tick: 9 });
        if (step % 6 === 0) shot("ember", p.x - 12, p.z - 12, { vx: 10 + Math.sin(step) * 6, vz: 10 + Math.cos(step) * 6, life: 2, r: 0.65 });
      },
    },
    "effects-player": {
      title: "Effects of the hero", group: "Snapshots", still: true,
      stage() {
        empty(); P().yaw = 0.4;
        weapon("aura");
        G.auraPulse = 0.8;
        const y = P().y;
        G.slashes.push({ x: 0, y: y + 1.15, z: 0, yaw: 0.4, range: 6.2, life: 0.2, maxLife: 0.2 });
        [-9, -11.5].forEach((x, i) => G.bolts.push({ x, y: ground(x, -4 - i * 3), z: -4 - i * 3, life: 0.24 - i * 0.05, maxLife: 0.24 }));
        G.projectiles.push({ kind: "fireball", fromPlayer: true, x: 8, y: y + 1.5, z: -2, vx: 20, vy: 0, vz: -8, dmg: 1, splash: 4, life: 1 });
        G.projectiles.push({
          kind: "banana", fromPlayer: true, x: 5, y: y + 1.3, z: -7, dirX: 0.5, dirZ: -0.8, speed: 22, dmg: 1,
          age: 0.3, maxAge: 1.35, spin: 1, hitSet: new Set(), size: 1.6,
        });
        G.hazards.push({ kind: "blast", x: 11, y: ground(11, -8) + 0.2, z: -8, r: 4.2, life: 0.22, maxLife: 0.22 });
        G.hazards.push({ kind: "firepatch", x: -6, y: ground(-6, 3) + 0.08, z: 3, r: 2, life: 1.1, maxLife: 1.4, tick: 1 });
        G.bolts.forEach((b) => playEffect("zap", b.x, b.y, b.z, { size: 3 }));
        playEffect("explosion", 11, y + 1.3, -8, { size: 4.2 });
        camera(19, 0.5);
      },
      steps: 5, // let the sparks spread
    },
    "effects-foes": {
      title: "Effects of foes", group: "Snapshots", still: true,
      stage() {
        empty(); put(P(), 0, 2); P().yaw = Math.PI;
        const h = (o) => G.hazards.push({ y: ground(o.x, o.z) + 0.15, hit: true, dmg: 0, ...o });
        h({ kind: "shockwave", x: -9, z: -6, r: 5, maxR: 30, speed: 14, life: 1.6 });
        h({ kind: "lane", x: 2, z: -3, ang: 2.8, len: 14, width: 2.4, life: 0.5, maxLife: 0.72 });
        h({ kind: "meteor", x: 10, z: -4, r: 4.2, life: 0.4, maxLife: 1.25 });
        h({ kind: "meteor", x: 13, z: 5, r: 4.2, life: 0.95, maxLife: 1.25 });
        for (let k = 0; k < 5; k++) shot("ember", -4 + k * 1.6, -11 + Math.abs(k - 2), { y: ground(0, -11) + 2, vz: 14, life: 2, r: 0.65 });
        for (let k = 0; k < 3; k++) shot("arrow", -8 + k * 2, 5, { y: ground(0, 6) + 1.5, vx: 16, vz: 4 * k, life: 2, r: 0.5 });
        camera(20, 0.55);
      },
    },

    /* ---------- World ---------- */
    "valley": {
      title: "Overview", group: "World",
      stage() { begin(7); G.enemies = []; G.spawnTimer = 1e6; put(P(), 8, 26); P().yaw = Math.PI; camera(46, 0.42, 0.25); },
    },
    "empty": { title: "Map without foes", group: "World", noPicture: true, stage() { begin(7); G.spawnTimer = 1e6; } },
    // Runs a round through the map, past props, shrines and the portal.
    "tour": {
      title: "Tour of the map", group: "World", noPicture: true,
      stage() { begin(7); G.spawnTimer = 1e6; this.live(0); camera(20, 0.4, camYaw); },
      live(t) {
        const r = ARENA_RADIUS * 0.5, a = t * 11 / r; // 11 m/s on every map
        put(P(), Math.sin(a) * r, Math.cos(a) * r);
        P().yaw = a + Math.PI / 2;
        P().walkPhase = t * 13;
        camYaw = a - Math.PI / 2;
      },
    },
    // Shadows, rings and discs on the steepest ground.
    "slope": {
      title: "Steep slope", group: "World", freeze: true,
      stage() {
        empty();
        const most = ARENA_RADIUS - 12; // not up the ridge
        let best = [0, 0, 0];
        for (let x = -most; x <= most; x += 2) for (let z = -most; z <= most; z += 2) {
          const n = terrainNormal(x, z), s = Math.hypot(n[0], n[2]);
          if (Math.hypot(x, z) <= most && s > best[2]) best = [x, z, s];
        }
        const [x, z] = best;
        put(P(), x, z); P().yaw = 0.6;
        weapon("aura");
        Object.keys(FOE_DEFS).forEach((id, i) => foe(id, x - 5 + i * 5, z - 5));
        G.shrines.push({ x: x + 9, y: ground(x + 9, z), z, progress: 0, used: false, r: 4.5 });
        G.hazards.push({ kind: "meteor", x: x - 8, y: ground(x - 8, z + 1) + 0.12, z: z + 1, r: 4.2, life: 0.3, maxLife: 1.25, dmg: 0 });
        camera(17, 0.35, Math.atan2(x - PORTAL_X, z - PORTAL_Z) - 0.6); // with the portal beyond, mostly it is on its hill
      },
    },

    /* ---------- Fights ---------- */
    "crowd": {
      title: "Crowd", group: "Fights", options: ["foes", "mix"], hud: true, steps: 20,
      stage({ foes = 28, mix } = {}) {
        begin(7);
        G.spawnTimer = 1e6; G.elapsed = 130; G.timeLeft = 170; G.mini1Spawned = true; G.swarmWave = 1; G.level = 6; G.kills = 84; G.gold = 210;
        put(P(), 6, 20); P().vz = -8; P().yaw = Math.PI;
        for (const id of ["firestaff", "banana", "lightning"]) weapon(id, 2);
        tome("quantity");
        crowd(foes, 5, 15 * Math.sqrt(foes / 28), mix);
        pickups(8, 9);
        camera(17.5, 0.44);
      },
    },
    "final-swarm": {
      title: "Final swarm", group: "Fights", options: ["foes", "mix"], hud: true, steps: 20,
      stage({ foes = 46, mix } = {}) {
        begin(9);
        G.spawnTimer = 1e6; G.elapsed = 330; G.timeLeft = -30; G.finalSwarm = true; G.mini1Spawned = G.mini2Spawned = true; G.swarmWave = 2;
        G.level = 14; G.kills = 402; G.gold = 1900;
        put(P(), 0, 14); P().yaw = Math.PI;
        for (const id of ["sword", "aura", "lightning", "firestaff"]) weapon(id, 3);
        tome("quantity");
        crowd(foes, 5, 24 * Math.sqrt(foes / 46), mix);
        camera(17.5, 0.44);
      },
    },
    "boss": {
      title: "Boss fight", group: "Fights", noPicture: true, options: ["phase", "shield"], hud: true, room: { half: 8, height: 15 },
      stage({ phase = 1, shield = false } = {}) {
        const b = put(bossArena(8, 9, 18), PORTAL_X - 1, PORTAL_Z + 9);
        weapon("firestaff", 2); weapon("banana");
        setPhase(b, phase, shield);
        cameraAt(b, shield ? 28 : 20, 0.3); // the altars stand far apart
        this.focus = { x: lerp(P().x, b.x, 0.6), y: b.y + 3, z: lerp(P().z, b.z, 0.6) };
      },
    },
    "boss-swarm": { // the heaviest moment there can be
      title: "Boss fight with a swarm", group: "Fights", noPicture: true, options: ["foes", "mix"], hud: true, steps: 4,
      stage({ foes = 46, mix } = {}) {
        const b = bossArena(8, 0, 20); // around the king the ground is uneven: here as much of the lanes can be seen as on average
        for (const id of ["sword", "aura", "lightning", "firestaff"]) weapon(id, 3);
        tome("quantity");
        setPhase(b, b.def.phases.length + 1, true);
        crowd(foes, 5, 16 * Math.sqrt(foes / 46), mix);
        cameraAt(b, 20, 0.35);
      },
      // Always two lanes, three meteors and a shockwave
      live() {
        const b = G.enemies.find((e) => e.isMainBoss), count = (kind) => G.hazards.filter((h) => h.kind === kind).length;
        if (!b) return;
        for (let i = count("lane"); i < 2; i++) {
          hazard("lane", b.x, b.z, { ang: 0.7 + i * 1.3, len: 26, width: 4.5, life: 0.62, maxLife: 0.62 });
        }
        for (let i = count("meteor"); i < 3; i++) {
          hazard("meteor", b.x + [-9, 18, 5][i], b.z + [9, 6, 17][i], { r: 4.5, life: 1.25, maxLife: 1.25 });
        }
        if (!count("shockwave")) hazard("shockwave", b.x, b.z, { r: 3, maxR: 34, speed: 13, life: 2.6 });
      },
    },
    "boss-altars": { // phase 2: shield up, altars to capture
      title: "Boss, shield and altars", group: "Snapshots", still: true, hud: true, steps: 6,
      stage() {
        bossArena(7, 9, 13);
        weapon("firestaff"); weapon("aura");
        __GAME__.damageBossToPhase(2);
        passEffects(1); // the shield is up by now
        G.altars[0].progress = 0.6;
        camera(24, 0.23);
      },
    },
    "boss-fight": { // phase 3: everything at once
      title: "Boss, last phase", group: "Snapshots", still: true, hud: true, steps: 4,
      stage() {
        const k = put(bossArena(8, 9, 18), PORTAL_X - 1, PORTAL_Z + 9);
        weapon("firestaff", 2); weapon("banana");
        k.phase = k.def.phases.length + 1; k.hp = k.maxHp * 0.25; k.atkCd = 5;
        const flat = (x, z) => ({ x, y: ground(x, z) + 0.15, z });
        G.hazards.push({ kind: "shockwave", ...flat(k.x, k.z), r: 9, maxR: 34, speed: 13, dmg: 0, hit: true, life: 2 });
        G.hazards.push({ kind: "lane", ...flat(k.x, k.z), ang: 0.7, len: 26, width: 4.5, life: 0.5, maxLife: 0.62 });
        for (const [dx, dz, life] of [[-9, 9, 0.4], [18, 6, 0.8], [5, 17, 0.6]]) {
          G.hazards.push({ kind: "meteor", ...flat(k.x + dx, k.z + dz), r: 4.5, life, maxLife: 1.25, dmg: 0 });
        }
        for (let i = 0; i < 12; i++) {
          const a = i / 12 * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
          G.projectiles.push({
            kind: "ember", fromPlayer: false, x: k.x + dx * 7, y: k.y + 2, z: k.z + dz * 7, vx: dx * 14, vz: dz * 14, dmg: 0, life: 3, r: 0.75,
          });
        }
        camera(17.5, 0.3);
      },
    },
    "run": { title: "Play a run", group: "Play", noPicture: true, play: true, hud: true, stage() { begin(7); } },

    /* ---------- Screens ---------- */
    "menu": { title: "Start screen", group: "Snapshots", hud: true, stage() { begin(7); menuTime = 4; setModeUI("start"); } },
    "upgrade-cards": { title: "Upgrade cards", group: "Snapshots", hud: true, stage() { SCENES.crowd.stage(); openUpgradeModal("level"); } },
    "phone-menu": { hud: true, phone: true, stage() { SCENES.menu.stage(); } },
    "phone-play": { hud: true, phone: true, steps: 20, stage() { SCENES.crowd.stage(); } },
    "phone-boss": { hud: true, phone: true, steps: 4, stage() { SCENES["boss-fight"].stage(); camera(21, 0.3, 0.84); } }, // king straight ahead
    "phone-upgrade": { hud: true, phone: true, stage() { SCENES["upgrade-cards"].stage(); } },
  };
  // The order of the lists in the sandbox
  makeScenes.GROUPS = ["Play", "Fights", "Characters", "Effects", "World", "Snapshots"];
  return SCENES;
}
