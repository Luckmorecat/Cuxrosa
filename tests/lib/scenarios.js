/* In-page: the recorded runs behind the golden traces. Each trace is one or more T.part() calls.
   Weapons, tomes, relics, blessings and foes are taken from the game's own tables, so new content is
   picked up automatically (and needs a golden update, because it changes what the cards can roll). */
(() => {
  "use strict";
  const T = window.__T;
  const P = () => G.player;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const holdKeys = (...codes) => { for (const k in keys) keys[k] = false; for (const c of codes) keys[c] = true; };

  function foe(type, dx, dz, elite = false, hpMult = 1) {
    spawnFoe(type, P().x + dx, P().z + dz, elite);
    const e = G.enemies[G.enemies.length - 1];
    e.hp = e.maxHp = e.maxHp * hpMult;
    return e;
  }
  const noSpawns = () => { G.spawnTimer = 1e6; };
  // Damage is still recorded in full; this only stops a run from ending early.
  const keepAlive = (below = 40) => { if (P().hp < below) P().hp = G.stats.maxHp; };
  const giveWeapon = (id, times = 1) => { for (let i = 0; i < times; i++) applyUpgrade(G, { kind: "weapon", id, rarity: RARITIES[i % RARITIES.length] }); };
  const giveTome = (id, times = 1, rarity = 0) => { for (let i = 0; i < times; i++) applyUpgrade(G, { kind: "tome", id, rarity: RARITIES[(rarity + i) % RARITIES.length] }); };
  const circle = (t, r = 1) => T.steer(Math.cos(t * 0.02) * r, Math.sin(t * 0.02) * r);

  /* ---------- Generated maps ---------- */
  T.traces.world = () => { for (const seed of [11, 12]) T.recordMap("seed-" + seed, seed); };

  /* ---------- Opening minute: plain keyboard play ---------- */
  T.traces.opening = () => {
    // [from second, keys held]
    const script = [
      [0, "KeyW"], [3, "KeyW", "KeyD"], [6, "KeyD"], [8, "KeyS"], [10, "KeyA", "KeyS"], [13, "KeyA", "ShiftLeft"], [15, "ArrowUp"],
      [18, "ArrowUp", "ArrowRight", "KeyQ"], [21, "KeyC", "KeyW"], [24], [26, "ArrowDown", "KeyE"], [30, "KeyW", "KeyA"],
      [34, "KeyD", "ShiftRight"], [38, "ArrowLeft"], [42, "KeyW", "KeyE"], [46, "KeyS", "KeyD"], [50, "KeyW", "KeyC"], [55, "KeyA"],
    ];
    T.part("keyboard", {
      seed: 101, secs: 60, every: 5,
      input: (t) => {
        const step = script.filter((s) => s[0] * 60 === t)[0];
        if (step) holdKeys(...step.slice(1));
        if (t % 150 === 70 || t % 450 === 85 || t % 450 === 100) T.jump(); // single, double and triple taps
      },
    });
    // The camera that follows the player, steered with keys and then with the stick.
    T.part("auto-camera", {
      seed: 102, secs: 12, every: 4,
      setup: () => { autoCam = true; },
      input: (t) => {
        if (t === 0) holdKeys("KeyD");
        if (t === 150) holdKeys("KeyA", "KeyS");
        if (t === 300) { holdKeys(); inputState.joyX = 0.7; inputState.joyY = -0.5; }
        if (t === 480) { inputState.joyX = -0.1; inputState.joyY = 0.1; }
        if (t === 560) { inputState.joyX = 0.2; inputState.joyY = 0.9; }
      },
    });
  };

  /* ---------- Whole run: 5:00 plus 45 s of the final swarm, played by a simple bot ---------- */
  T.traces["full-run"] = () => {
    const bot = (t) => {
      const p = P();
      keepAlive();
      autoCam = t > 60 * 100 && t < 60 * 200; // the touch default, for a third of the run
      keys.KeyQ = t % 1500 > 1470; keys.KeyE = t % 2100 > 2060;
      const goals = [
        ...G.shrines.filter((s) => !s.used),
        ...G.chests.filter((c) => !c.opened && (c.free || G.gold >= chestCost(G))),
        ...G.gems.filter((g) => !g.magneted && dist(g, p) < 14),
      ].filter((g) => Math.hypot(g.x - PORTAL_X, g.z - PORTAL_Z) > 9);
      const goal = goals.sort((a, b) => dist(a, p) - dist(b, p))[0];
      let dx, dz;
      if (goal) {
        dx = goal.x - p.x; dz = goal.z - p.z;
        if (goal.r === 4.5 && Math.hypot(dx, dz) < 2.5) { T.steer(0, 0); return; } // stand still in a shrine ring
      } else { // patrol a circle, far enough from the portal not to summon the boss
        const a = Math.atan2(p.z, p.x) + 0.3;
        dx = Math.cos(a) * 38 - p.x; dz = Math.sin(a) * 38 - p.z;
      }
      if (t % 240 < 40) { const q = dx; dx = -dz; dz = q; } // sidestep now and then, frees it from trees
      T.steer(dx, dz);
      if (t % 100 === 0) T.jump();
      inputState.slideHeld = t % 400 > 370;
    };
    // With some seeds he finds no other weapon that kills than his sword, and runs in circles ahead of 48 foes. With this one he beats
    // both mini-bosses
    T.part("bot", { seed: 205, secs: 345, every: 15, input: bot });
  };

  /* ---------- Main boss: walk in, three phases, altars, victory ---------- */
  T.traces["main-boss"] = () => {
    T.part("king", {
      seed: 303, secs: 240, every: 4, until: () => appMode === "end",
      setup: () => {
        giveWeapon("firestaff", 2); giveWeapon("banana", 2); giveWeapon("lightning", 2); giveWeapon("sword", 1);
        giveTome("might", 1); giveTome("quantity", 1);
      },
      input: (t) => {
        const p = P();
        keepAlive();
        if (t % 130 === 0) T.jump();
        inputState.slideHeld = t % 500 > 480;
        if (!G.mainBossSummoned) { T.steer(PORTAL_X - p.x, PORTAL_Z - p.z); return; }
        const altar = G.altars.filter((a) => !a.done).sort((a, b) => dist(a, p) - dist(b, p))[0];
        if (altar) { T.steer(altar.x - p.x, altar.z - p.z, dist(altar, p) < 2 ? 0 : 1); return; }
        const a = Math.atan2(p.z - PORTAL_Z, p.x - PORTAL_X) + 0.5; // circle the arena
        T.steer(PORTAL_X + Math.cos(a) * 18 - p.x, PORTAL_Z + Math.sin(a) * 18 - p.z);
      },
    });
    // Summoned from the other side of the map: the player is pulled into the arena and cannot leave it.
    T.part("pulled-in", {
      seed: 304, secs: 6, every: 2,
      setup: () => { P().x = 20; P().z = 45; summonMainBoss(); },
      input: () => { keepAlive(); T.steer(0, 1); },
    });
  };

  /* ---------- Every weapon alone: base level, then levelled with extra shots, size and mega-crits ---------- */
  T.traces.weapons = () => {
    Object.keys(WEAPONS).forEach((id, i) => {
      T.part(id, {
        seed: 400 + i, secs: 16, every: 4,
        setup: () => {
          G.weapons = {};
          giveWeapon(id);
          foe("goblin", 6, 2, false, 5); foe("goblin", -5, 5, false, 5); foe("archer", 14, -3, false, 5); foe("golem", -9, -6, false, 5);
        },
        input: (t) => {
          keepAlive();
          circle(t, 0.6);
          if (t % 90 === 30) T.jump();
          if (t === 8 * 60) {
            giveWeapon(id, 4); giveTome("quantity", 3); giveTome("size", 1, 2); giveTome("luck", 7, 1);
            foe("goblin", 5, 5, true, 6); foe("archer", -10, 8, true, 6); foe("golem", 9, -8, true, 6);
          }
        },
      });
    });
  };

  /* ---------- Every tome, at every rarity ---------- */
  T.traces.tomes = () => {
    Object.keys(TOMES).forEach((id, i) => {
      T.part(id, {
        seed: 500 + i, secs: 6, every: 2,
        setup: () => { P().hp = 30; foe("goblin", 5, 3, false, 4); foe("golem", -7, 4, false, 2); },
        input: (t) => {
          keepAlive(20);
          if (t % 60 === 0) giveTome(id, 1, t / 60);
          circle(t);
          if (t % 80 === 20) T.jump();
          inputState.slideHeld = t % 150 > 130;
        },
      });
    });
  };

  /* ---------- Every relic, through a chest ---------- */
  T.traces.relics = () => {
    const freeChest = (idx) => {
      T.forced.push((idx + 0.5) / RELICS.length); // the chest's relic roll
      openChest({ x: P().x, y: P().y, z: P().z, free: true, opened: false });
    };
    RELICS.forEach((r, i) => {
      T.part(r.id, {
        seed: 600 + i, secs: 11, every: 3,
        setup: () => {
          P().hp = 55;
          freeChest(i);
          foe("goblin", 3, 1, false, 4); foe("goblin", -4, 2, false, 4); foe("archer", 9, 9, false, 3); foe("goblin", 2, -4, true, 2);
        },
        input: (t) => {
          keepAlive(20);
          if (t === 120) { freeChest(i); dropPickup(P().x + 9, P().z, "gold", 10); }
          if (t === 240) { G.enemies = []; G.projectiles = []; noSpawns(); } // quiet time: shields recharge
          if (t === 600) hurtPlayer(20);
          circle(t);
          if (t % 90 === 20 || t % 90 === 35 || t % 90 === 50) T.jump();
          inputState.slideHeld = t % 80 > 50;
        },
      });
    });
    // Paying for chests: too poor, then rich enough, and the price goes up.
    T.part("buying", {
      seed: 620, secs: 6, every: 2,
      setup: () => {
        noSpawns();
        const c = G.chests[0];
        P().x = c.x + 3; P().z = c.z; P().y = terrainHeight(P().x, P().z);
      },
      input: (t) => {
        if (t === 5 || t === 65) document.getElementById("btn-interact").click();
        if (t === 60) G.gold = 60;
        if (t === 120) { const c = G.chests[1]; P().x = c.x + 3; P().z = c.z; }
        if (t === 150) G.gold += 60;
        if (t > 150 && !G.chests[1].opened) T.steer(-1, 0); else T.steer(0, 0);
      },
    });
  };

  /* ---------- Shrines: charging, letting a charge decay, and every blessing ---------- */
  T.traces.shrines = () => {
    SHRINE_BLESSINGS.forEach((b, i) => {
      T.part(b.id, {
        seed: 700 + i, secs: 9, every: 3,
        setup: () => {
          noSpawns();
          const s = G.shrines[i % G.shrines.length];
          P().x = s.x + 1; P().z = s.z; P().y = terrainHeight(P().x, P().z); P().hp = 40;
          foe("goblin", 7, 7, false, 6);
          giveWeapon("firestaff");
        },
        input: (t) => {
          keepAlive(20);
          const s = G.shrines[i % G.shrines.length];
          const away = i === 0 && t > 60 && t < 130; // step out once, the charge drains
          if (away) T.steer(1, 0);
          else if (!s.used && dist(s, P()) > 2) T.steer(s.x - P().x, s.z - P().z);
          else if (s.used) { circle(t); if (t % 40 === 0) T.jump(); inputState.slideHeld = t % 90 > 70; }
          else T.steer(0, 0);
        },
        // The rolled cards are logged first; then the blessing under test replaces card 0.
        pick: () => {
          pendingChoices[0] = { kind: "shrine", id: b.id, name: b.name, icon: b.icon, isNew: false, rarity: RARITIES[2], desc: b.desc };
          return 0;
        },
      });
    });
  };

  /* ---------- Every pickup, clay pots, and gem merging ---------- */
  T.traces.pickups = () => {
    const kinds = { xp: 30, gold: 12, heart: 22, pow_magnet: 1, pow_overcharge: 1, pow_nuke: 1, pow_meat: 1 };
    Object.keys(kinds).forEach((kind, i) => {
      T.part(kind, {
        seed: 800 + i, secs: 10, every: 5,
        setup: () => {
          noSpawns();
          P().hp = 40;
          dropPickup(P().x + 4, P().z, kind, kinds[kind]);
          for (let k = 0; k < 6; k++) { // for the magnet and the nuke
            dropPickup(P().x + Math.cos(k) * 25, P().z + Math.sin(k) * 25, k % 2 ? "gold" : "xp", 3);
            foe(["goblin", "archer", "golem"][k % 3], Math.cos(k) * (12 + k * 6), Math.sin(k) * (12 + k * 6), k === 4, 3);
          }
        },
        input: (t) => { keepAlive(20); if (t > 60) circle(t, 0.5); },
      });
    });
    T.part("pots", {
      seed: 820, secs: 5, every: 1,
      setup: noSpawns,
      // Walk onto some, smash the rest from afar: gold, xp and hearts all come up.
      input: (t) => {
        const left = G.pots.filter((q) => q.alive);
        if (t % 60 === 10 && left.length) { P().x = left[0].x + 1; P().z = left[0].z; P().y = terrainHeight(P().x, P().z); }
        if (t % 20 === 0 && left.length > 2) breakPot(left[left.length - 1]);
      },
    });
    T.part("gem-merge", {
      seed: 821, secs: 3, every: 1,
      setup: () => { noSpawns(); G.weapons = {}; for (let k = 0; k < 110; k++) dropPickup(30 + (k % 11), -20 + Math.floor(k / 11), k % 9 ? "xp" : "gold", 2 + (k % 5)); },
    });
  };

  /* ---------- Every foe, elites, mini-bosses and the king, unarmed player ---------- */
  T.traces.foes = () => {
    const unarmed = () => { noSpawns(); G.weapons = {}; };
    const killAll = () => { for (const e of G.enemies.slice()) { e.shielded = false; damageEnemy(e, 1e6, 1, 0, 5, false); } };
    Object.keys(FOE_DEFS).forEach((id, i) => {
      for (const elite of [false, true]) {
        T.part(id + (elite ? "-elite" : ""), {
          seed: 900 + i * 2 + (elite ? 1 : 0), secs: 14, every: 4,
          setup: () => { unarmed(); foe(id, 10, 0, elite); foe(id, 10.5, 0.8, elite); foe(id, -24, 6, elite); foe(id, 3, -15, elite); foe(id, 2, 7, elite); },
          input: (t) => {
            keepAlive();
            if (t > 240) circle(t, 0.7);
            if (t % 110 === 60) T.jump();
            if (t === 12 * 60) killAll();
          },
        });
      }
    });
    Object.keys(MINIBOSS_DEFS).forEach((n, i) => {
      T.part("mini-boss-" + n, {
        seed: 930 + i, secs: 32, every: 8,
        setup: () => { unarmed(); spawnMiniBoss(Number(n)); },
        input: (t) => {
          keepAlive();
          circle(t, t % 600 < 300 ? 0.9 : 0.4);
          if (t % 70 === 0) T.jump();
          if (t === 30 * 60) killAll();
        },
      });
    });
    for (const phase of [1, 2, 3]) {
      T.part("king-phase-" + phase, {
        seed: 940 + phase, secs: 26, every: 5,
        setup: () => {
          unarmed();
          P().x = PORTAL_X; P().z = PORTAL_Z + 20; P().y = terrainHeight(P().x, P().z);
          summonMainBoss();
          G.enemies[0].phase = phase;
        },
        input: (t) => { keepAlive(); circle(t, 0.8); if (t % 75 === 0) T.jump(); },
      });
    }
    // Foes left far behind reappear ahead of the player.
    T.part("recycled", {
      seed: 950, secs: 5, every: 1,
      setup: () => { unarmed(); P().x = ARENA_RADIUS - 12; P().z = 0; for (let k = 0; k < 5; k++) { spawnFoe("goblin", P().x - 102 + k * 9, k * 3); } },
      input: (t) => { keepAlive(); T.steer(1, 0.1); },
    });
  };

  /* ---------- Crowds: nobody dies, so the spawner runs into its caps ---------- */
  T.traces.crowd = () => {
    T.part("normal-cap", { seed: 960, secs: 40, every: 10, setup: () => { G.weapons = {}; G.elapsed = 200; G.timeLeft = 100; }, input: (t) => { keepAlive(); circle(t); } });
    T.part("final-swarm-cap", { seed: 961, secs: 24, every: 6, setup: () => { G.weapons = {}; G.elapsed = 299; G.timeLeft = 1; }, input: (t) => { keepAlive(); circle(t); } });
  };

  /* ---------- Limits on effects and damage numbers ---------- */
  T.traces["effect-caps"] = () => {
    T.part("overflow", {
      seed: 965, secs: 2, every: 1,
      input: (t) => {
        if (t % 20 === 0) spawnParticles(0, 3, 0, [1, 0.5, 0], 80, 8, 0.6);
        if (t % 5 === 0) for (let i = 0; i < 8; i++) addFloat(i, 3, 0, "x" + t, "#fff", i % 2 === 0);
      },
    });
  };

  /* ---------- Death: overrun by foes, and beaten by the king (different summary) ---------- */
  T.traces.death = () => {
    const until = () => appMode === "end";
    T.part("overrun", { seed: 970, secs: 120, every: 5, until, setup: () => { G.weapons = {}; } });
    T.part("beaten-by-king", { seed: 971, secs: 120, every: 5, until, setup: () => { P().x = PORTAL_X; P().z = PORTAL_Z + 20; summonMainBoss(); } });
  };
})();
