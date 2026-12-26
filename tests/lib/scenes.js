/* In-page: staged scenes for tests/shots.js. Everything is seeded and the clock stands still, so the same game
   gives the same picture. Foes and bosses come from the game's tables, so new ones join the line-ups by themselves.
   A scene function arranges the state; the caller then draws one frame. Options per scene:
     phone  portrait phone    hud  keep the HUD and the damage numbers    steps  simulate this many ticks after staging */
(() => {
  "use strict";
  const T = window.__T;
  const P = () => G.player;
  const ground = (x, z) => terrainHeight(x, z);

  function empty(seed = 1) {
    T.begin(seed);
    G.spawnTimer = 1e6;
    G.props = []; G.pots = []; G.shrines = []; G.chests = []; G.weapons = {};
    put(P(), 0, 0);
  }
  function put(o, x, z) { o.x = x; o.z = z; o.y = ground(x, z); return o; }
  function camera(dist, pitch, yaw = 0) { camDist = dist; camPitch = pitch; camYaw = yaw; }
  const newest = () => G.enemies[G.enemies.length - 1];
  function foe(id, x, z, elite, yaw = 0) { spawnFoe(id, x, z, elite); return Object.assign(newest(), { yaw, bob: 0 }); }
  function boss(summon, x, z, yaw = 0) { summon(); return Object.assign(put(newest(), x, z), { yaw, bob: 0 }); }
  const weapon = (id, times = 1) => { for (let i = 0; i < times; i++) applyUpgrade(G, { kind: "weapon", id, rarity: RARITIES[1] }); };
  // Every regular foe, normal and elite, evenly spread along a line.
  function lineUp(z, gap, elites, shift = 0) {
    const ids = Object.keys(FOE_DEFS), list = elites ? ids.flatMap((id) => [[id, false], [id, true]]) : ids.map((id) => [id, false]);
    list.forEach(([id, elite], i) => foe(id, (i - (list.length - 1) / 2) * gap + shift, z, elite));
  }
  // The middle of the boss fight, in the arena, with nothing between the camera and the king.
  function bossArena(seed, x, z) {
    T.begin(seed);
    G.spawnTimer = 1e6; G.elapsed = 280; G.timeLeft = 20; G.mini1Spawned = G.mini2Spawned = true; G.swarmWave = 2; G.level = 12;
    put(P(), PORTAL_X + x, PORTAL_Z + z); P().yaw = Math.atan2(-x, -z);
    const clear = (o) => Math.hypot(o.x - P().x, o.z - P().z) > 19;
    G.props = G.props.filter(clear); G.chests = G.chests.filter(clear);
    summonMainBoss();
    return newest();
  }
  // A crowd of all regular foes around the player.
  function crowd(n, near, spread) {
    const ids = Object.keys(FOE_DEFS);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4, r = near + spread * Math.sqrt(i / n);
      foe(ids[i % 5 % ids.length], P().x + Math.cos(a) * r, P().z + Math.sin(a) * r, i % 9 === 4);
    }
  }

  T.scenes = {
    /* ---------- Models ---------- */
    "hero-front": { stage() { empty(); P().yaw = 0.45; camera(6.5, 0.12); } },
    "hero-back": { stage() { empty(); P().yaw = Math.PI - 0.45; camera(6.5, 0.35); } },
    "lineup": { stage() { empty(); P().yaw = 0; put(P(), 0, 1); lineUp(-2.5, 3.2, true); camera(12, 0.22); } },
    "foes-close": { stage() { empty(); P().yaw = 0; lineUp(2.2, 2.7, false, 1.35); camera(8.5, 0.18); } }, // in front of the hero, who stands in a gap,
    "bosses": {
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
    "props": {
      stage() {
        empty(); P().yaw = 0; put(P(), 0, 3);
        const at = (x, z) => ({ x, y: ground(x, z), z });
        G.props.push({ kind: "tree", ...at(-9, -6), r: 1.15, sc: 1, ry: 0.4 }, { kind: "tree", ...at(-11.5, -3), r: 1.15, sc: 1.25, ry: 2 },
          { kind: "rock", ...at(9.5, -5), r: 1.35, sc: 1, ry: 0.5 }, { kind: "rock", ...at(12, -2), r: 1.9, sc: 1.45, ry: 1.9 });
        G.shrines.push({ ...at(0, -9), progress: 0.4, used: false, r: 4.5 });
        G.chests.push({ ...at(-4.5, -1), free: false, opened: false, ry: 0.3, bob: 0 }, { ...at(4.5, -1), free: true, opened: false, ry: -0.3, bob: 0 });
        G.pots.push({ ...at(-2.5, 2), alive: true, r: 0.9 }, { ...at(-6.5, 1), alive: true, r: 0.9 });
        G.altars.push({ ...at(8.5, 2.5), progress: 0.5, done: false, r: 2 });
        camera(16, 0.32);
      },
    },
    "pickups": {
      stage() {
        empty(); P().yaw = 0; put(P(), 0, 3);
        ["xp", "gold", "heart", "pow_meat", "pow_magnet", "pow_overcharge", "pow_nuke"].forEach((k, i) => {
          dropPickup((i - 3) * 1.3, 4.6, k, 5);
          const g = G.gems[i];
          g.vy = 0; g.bob = 0.6;
        });
        camera(9, 0.3);
      },
    },

    /* ---------- Effects, side by side ---------- */
    "effects-player": {
      stage() {
        empty(); P().yaw = 0.4;
        weapon("aura");
        G.auraPulse = 0.8;
        const y = P().y;
        G.slashes.push({ x: 0, y: y + 1.15, z: 0, yaw: 0.4, range: 6.2, life: 0.2, maxLife: 0.2 });
        [-9, -11.5].forEach((x, i) => G.bolts.push({ x, y: ground(x, -4 - i * 3), z: -4 - i * 3, life: 0.24 - i * 0.05, maxLife: 0.24 }));
        G.projectiles.push({ kind: "fireball", fromPlayer: true, x: 8, y: y + 1.5, z: -2, vx: 20, vy: 0, vz: -8, dmg: 1, splash: 4, life: 1 });
        G.projectiles.push({ kind: "banana", fromPlayer: true, x: 5, y: y + 1.3, z: -7, dirX: 0.5, dirZ: -0.8, speed: 22, dmg: 1, age: 0.3, maxAge: 1.35, spin: 1, hitSet: new Set(), size: 1.6 });
        G.hazards.push({ kind: "blast", x: 11, y: ground(11, -8) + 0.2, z: -8, r: 4.2, life: 0.22, maxLife: 0.22 });
        G.hazards.push({ kind: "firepatch", x: -6, y: ground(-6, 3) + 0.08, z: 3, r: 2, life: 1.1, maxLife: 1.4, tick: 1 });
        spawnParticles(-9, y + 1, -4, [0.99, 0.92, 0.35], 12, 8, 0.4, 0.25);
        spawnParticles(11, y + 1, -8, [0.98, 0.52, 0.12], 16, 10, 0.4, 0.3);
        camera(19, 0.5);
      },
      steps: 5, // let the particles spread
    },
    "effects-foes": {
      stage() {
        empty(); put(P(), 0, 2); P().yaw = Math.PI;
        const h = (o) => G.hazards.push({ y: ground(o.x, o.z) + 0.15, hit: true, dmg: 0, ...o });
        h({ kind: "shockwave", x: -9, z: -6, r: 5, maxR: 30, speed: 14, life: 1.6 });
        h({ kind: "lane", x: 2, z: -3, ang: 2.8, len: 14, width: 2.4, life: 0.5, maxLife: 0.72 });
        h({ kind: "meteor", x: 10, z: -4, r: 4.2, life: 0.4, maxLife: 1.25 });
        h({ kind: "meteor", x: 13, z: 5, r: 4.2, life: 0.95, maxLife: 1.25 });
        for (let k = 0; k < 5; k++) G.projectiles.push({ kind: "ember", fromPlayer: false, x: -4 + k * 1.6, y: ground(0, -11) + 2, z: -11 + Math.abs(k - 2), vx: 0, vz: 14, life: 2, r: 0.65, dmg: 0 });
        for (let k = 0; k < 3; k++) G.projectiles.push({ kind: "arrow", fromPlayer: false, x: -8 + k * 2, y: ground(0, 6) + 1.5, z: 5, vx: 16, vz: 4 * k, life: 2, r: 0.5, dmg: 0 });
        camera(20, 0.55);
      },
    },

    /* ---------- Whole scenes ---------- */
    "valley": { stage() { T.begin(7); G.enemies = []; put(P(), 8, 26); P().yaw = Math.PI; camera(46, 0.42, 0.25); } },
    // Shadows, rings and discs on the steepest ground.
    "slope": {
      stage() {
        empty();
        let best = [0, 0, 0];
        for (let x = -60; x <= 60; x += 2) for (let z = -60; z <= 60; z += 2) {
          const n = terrainNormal(x, z), s = Math.hypot(n[0], n[2]);
          if (Math.hypot(x, z) < 62 && s > best[2]) best = [x, z, s];
        }
        const [x, z] = best;
        put(P(), x, z); P().yaw = 0.6;
        weapon("aura");
        Object.keys(FOE_DEFS).forEach((id, i) => foe(id, x - 5 + i * 5, z - 5));
        G.shrines.push({ x: x + 9, y: ground(x + 9, z), z, progress: 0, used: false, r: 4.5 });
        G.hazards.push({ kind: "meteor", x: x - 8, y: ground(x - 8, z + 1) + 0.12, z: z + 1, r: 4.2, life: 0.3, maxLife: 1.25, dmg: 0 });
        camera(17, 0.35, 0.4);
      },
    },
    "crowd": {
      hud: true, steps: 20,
      stage() {
        T.begin(7); G.spawnTimer = 1e6; G.elapsed = 130; G.timeLeft = 170; G.mini1Spawned = true; G.swarmWave = 1; G.level = 6; G.kills = 84; G.gold = 210;
        put(P(), 6, 20); P().vz = -8; P().yaw = Math.PI;
        for (const id of ["firestaff", "banana", "lightning"]) weapon(id, 2);
        applyUpgrade(G, { kind: "tome", id: "quantity", rarity: RARITIES[0] });
        crowd(28, 5, 15);
        for (let i = 0; i < 8; i++) dropPickup(P().x + Math.cos(i) * 9, P().z + Math.sin(i) * 9, i % 3 ? "xp" : "gold", 5);
        camera(17.5, 0.44);
      },
    },
    "boss-altars": { // phase 2: shield up, altars to capture
      hud: true, steps: 6,
      stage() {
        bossArena(7, 9, 13);
        weapon("firestaff"); weapon("aura");
        __GAME__.damageBossToPhase(2);
        G.altars[0].progress = 0.6;
        camera(24, 0.23);
      },
    },
    "boss-fight": { // phase 3: everything at once
      hud: true, steps: 4,
      stage() {
        const k = put(bossArena(8, 9, 18), PORTAL_X - 1, PORTAL_Z + 9);
        weapon("firestaff", 2); weapon("banana");
        k.phase = 3; k.hp = k.maxHp * 0.25; k.atkCd = 5;
        const at = (x, z) => ({ x, y: ground(x, z) + 0.15, z });
        G.hazards.push({ kind: "shockwave", ...at(k.x, k.z), r: 9, maxR: 34, speed: 13, dmg: 0, hit: true, life: 2 });
        G.hazards.push({ kind: "lane", ...at(k.x, k.z), ang: 0.7, len: 26, width: 4.5, life: 0.5, maxLife: 0.62 });
        for (const [dx, dz, life] of [[-9, 9, 0.4], [18, 6, 0.8], [5, 17, 0.6]]) G.hazards.push({ kind: "meteor", ...at(k.x + dx, k.z + dz), r: 4.5, life, maxLife: 1.25, dmg: 0 });
        for (let i = 0; i < 12; i++) {
          const a = i / 12 * Math.PI * 2;
          G.projectiles.push({ kind: "ember", fromPlayer: false, x: k.x + Math.sin(a) * 7, y: k.y + 2, z: k.z + Math.cos(a) * 7, vx: Math.sin(a) * 14, vz: Math.cos(a) * 14, dmg: 0, life: 3, r: 0.75 });
        }
        camera(17.5, 0.3);
      },
    },
    "final-swarm": {
      hud: true, steps: 20,
      stage() {
        T.begin(9); G.spawnTimer = 1e6; G.elapsed = 330; G.timeLeft = -30; G.finalSwarm = true; G.mini1Spawned = G.mini2Spawned = true; G.swarmWave = 2;
        G.level = 14; G.kills = 402; G.gold = 1900;
        put(P(), 0, 14); P().yaw = Math.PI;
        for (const id of ["sword", "aura", "lightning", "firestaff"]) weapon(id, 3);
        applyUpgrade(G, { kind: "tome", id: "quantity", rarity: RARITIES[0] });
        crowd(46, 5, 24);
        camera(17.5, 0.44);
      },
    },

    /* ---------- Screens ---------- */
    "menu": { hud: true, stage() { T.begin(7); menuTime = 4; setModeUI("start"); } },
    "upgrade-cards": { hud: true, stage() { T.scenes.crowd.stage(); openUpgradeModal("level"); } },
    "phone-menu": { hud: true, phone: true, stage() { T.scenes.menu.stage(); } },
    "phone-play": { hud: true, phone: true, steps: 20, stage() { T.scenes.crowd.stage(); } },
    "phone-boss": { hud: true, phone: true, steps: 4, stage() { T.scenes["boss-fight"].stage(); camera(21, 0.3, 0.84); } }, // king straight ahead
    "phone-upgrade": { hud: true, phone: true, stage() { T.scenes["upgrade-cards"].stage(); } },
  };

  T.stageScene = function (name, quality) {
    const s = T.scenes[name];
    if (quality) __GAME__.setQuality(quality);
    s.stage();
    for (let i = 0; i < (s.steps || 0); i++) {
      G.player.hp = G.stats.maxHp;
      stepGameplay(1 / 60);
      T.now += 1000 / 60;
    }
    shakeAmt = 0;
    const hide = ["announce-banner", "relic-toast"];
    if (s.hud) updateHUD(60);
    else { G.floats = []; hide.push("hud", "touch-controls", "btn-interact"); }
    for (const id of hide) document.getElementById(id).style.display = "none";
    T.now = 5000; // drives glows, spins and pulses in the renderer
    // Draw inside real browser frames, so the picture reaches the screen however the canvas is set up.
    return new Promise((done) => {
      let left = 3;
      const draw = () => { renderScene(); if (--left) T.realRaf(draw); else T.realRaf(() => done()); };
      T.realRaf(draw);
    });
  };
})();
