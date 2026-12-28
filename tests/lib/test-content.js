"use strict";

/* Content that only the tests load, as one more file (see content.test.js). The examples of docs/adding-content.md, which the
   tests also play, have a hero with parts, a foe that charges and a main boss with two phases. So here is what they leave out: a
   model without parts, a foe that splits, one that floats and has a shot and a hazard of its own, a mini-boss, a main boss with
   three phases and an escort, a prop with several models, a map that sets everything about its light, and one more difficulty. */
{
  defineHero({
    id: "test-hero", name: "Testa", title: "Lady of the Bench", icon: "🧪",
    perk: "Triple Jump", passive: "+5 Max HP / level",
    weapon: "firestaff", radius: 0.6,
    stats: { hp: 80, regen: 1, speed: 14, jump: 16, jumps: 3, crit: 0.1, critDmg: 2, pickup: 6 },
    perLevel: { hp: 5 },
    model(mb) {
      mb.addPrism(0, 0.8, 0, 0.7, 0.3, 1.6, 8, "#db2777");
      mb.addOcta(0, 2, 0, 0.4, 0.4, 0.4, "#fde68a");
    },
  });

  // Hops, and splits in two when it dies
  defineFoe({
    id: "test-slime", name: "Test Slime",
    hp: 30, dmg: 8, speed: 9, radius: 0.8, xp: 10, gold: 4, color: "#8cd932", waddle: 0,
    update: hop,
    onDeath(e) { summonFoes(e, "test-slimelet", 2, 3); },
    model(mb) { mb.addPyramid(0, 0.7, 0, 0.9, 1.4, 8, "#84cc16"); },
  });
  defineFoe({
    id: "test-slimelet", name: "Test Slimelet", mesh: "test-slime",
    hp: 10, dmg: 4, speed: 11, radius: 0.5, xp: 3, gold: 1, scale: 0.5, height: 1.5, color: "#8cd932", waddle: 0,
    update: hop,
  });
  function hop(e, dt, aim) {
    face(e, aim);
    e.lift = Math.abs(Math.sin(e.bob)) * 1.6;
    chase(e, dt, aim, 12, e.lift > 0.5 ? 1.5 : 0);
  }

  // Floats, spits, and leaves a puddle that hurts for as long as somebody stands in it
  const KEEP = { near: 6, far: 11, back: 0.6, circle: 2, grip: 5 }, flies = flyAtHero(1.2);
  defineShot({
    id: "test-spit", hurts: "hero",
    look: [{ kind: "shot", size: 1, color: "#22c55e", bright: "#ffffff" }, { kind: "trail", size: [0.5, 0.1], long: 1.5 }],
    size: (pr) => pr.r,
    update(pr, dt) {
      const gone = flies(pr, dt);
      if (gone) addHazard({ kind: "test-puddle", x: pr.x, y: terrainHeight(pr.x, pr.z) + 0.1, z: pr.z, r: 2.5, life: 1.5, maxLife: 1.5, dmg: 3 });
      return gone;
    },
  });
  defineHazard({
    id: "test-puddle", hurts: "hero", mark: "meteor", color: "#d8321c",
    update(h) { if (heroFrom(h) < h.r && heroAbove() < 1) hurtPlayer(h.dmg); return h.life <= 0; },
  });
  defineFoe({
    id: "test-wisp", name: "Test Wisp",
    hp: 25, dmg: 5, speed: 7, radius: 0.6, xp: 12, gold: 5, color: "#a5f3fc", waddle: 0, hover: { height: 1, sway: 0.3 },
    update(e, dt, aim) {
      keepDistance(e, dt, aim, KEEP);
      face(e, aim);
      e.atkCd -= dt;
      if (e.atkCd > 0) return;
      e.atkCd = 1.5;
      shoot(e, aim.nx, aim.nz, { kind: "test-spit", from: 1.2, speed: 16, dmg: 6, life: 2, r: 0.5 });
    },
    model: {
      parts: { body: { at: [0, 0.8, 0], build(mb) { mb.addBall(0, 0, 0, 0.6, 0.7, 0.6, "#67e8f9"); } } },
      // Looks around, and remembers for itself where to
      pose(p, s) { s.memory.turn = (s.memory.turn || 0) + 0.01; p.body.ry = Math.sin(s.memory.turn); p.body.sy = 1 + 0.4 * s.soon; },
    },
  });
  // Comes by the countdown, charges twice in a row, and calls slimelets when it dies
  const RAM = { windup: 0.6, len: 12, width: 3, drag: 0.8, speed: 22, time: 0.5, rest: 2 };
  defineBoss({
    id: "test-crab", role: "mini", name: "Test Crab", intro: "The crab is here!",
    hp: 400, hpGrowth: 1, dmg: 10, speed: 7, radius: 1.4, xp: 100, gold: 40, color: "#fb7185", firstAttack: 1,
    update(e, dt, aim) {
      const ram = runCharge(e, dt, RAM);
      if (ram === "done" && e.atkStep++ % 2 === 0) startCharge(e, aim, RAM, 0.5);
      if (ram) return;
      face(e, aim);
      chase(e, dt, aim, 5);
      e.atkCd -= dt;
      if (e.atkCd <= 0) startCharge(e, aim, RAM);
    },
    onDeath(e) { summonFoes(e, "test-slimelet", 3, 4); },
    model(mb) { mb.addBall(0, 1, 0, 1.6, 1, 1.2, "#fb7185"); },
  });
  // Never moves. Three phases, with one and then two altars, and slimelets that keep coming
  defineBoss({
    id: "test-idol", role: "main", name: "The Test Idol", shortName: "Test Idol", pin: "IDOL",
    hp: 900, dmg: 12, speed: 0, radius: 2, xp: 200, gold: 100, scale: 1.2, color: "#a3a3a3", waddle: 0, contactHeight: 5,
    phases: [{ below: 0.7, altars: 1 }, { below: 0.4, mark: 0.41, altars: 2 }], shield: { y: 2, r: 4, h: 4 },
    escort: { foe: "test-slimelet", max: 4, every: 1 },
    update(e, dt, aim) {
      face(e, aim);
      if (holdStill(e, dt)) return;
      e.atkCd -= dt;
      if (e.atkCd > 0) return;
      e.atkCd = 1.6;
      if (e.phase === 3) meteors(2, { spread: 8, direct: 1, r: 3, life: 1, dmg: 9 });
      else shootRing(e, e.bob, 6 * e.phase, { kind: "test-spit", from: 1.5, speed: 12, dmg: 8, life: 2, r: 0.6 });
    },
    model(mb) { mb.addBox(0, 2, 0, 2.4, 4, 2, "#a3a3a3"); },
  });

  defineProp({ id: "test-cactus", radius: (scale) => 0.6 * scale, model(mb) { mb.addPrism(0, 1.2, 0, 0.5, 0.4, 2.4, 6, "#65a30d"); },
    others: [(mb) => mb.addBall(0, 0.6, 0, 0.6, 0.7, 0.6, "#65a30d")] });

  // Small, with the portal in the east
  const PORTAL = { x: 24, z: 4, arena: 22 };
  defineMap({
    id: "test-island", name: "Test Island", label: "TEST ISLAND", place: "island", intro: "Survive 1:00!",
    duration: 60, radius: 44, spawn: { x: -14, z: 6 }, portal: PORTAL,
    height: (x, z) => rim(flatten(Math.sin(x * 0.15) * 1.5, Math.hypot(x - PORTAL.x, z - PORTAL.z), 12, 2), Math.hypot(x, z), 44),
    groundColor: (x, y, z, slope) => slope < 0.75 ? "#8b5e3c" : "#e7c27d",
    themes: {
      day: {
        sky: "#fcd9a0", skyTop: "#4aa3c7", sunColor: "#fff3c4", cloudColor: "#fff7ea", sun: [0.8, 0.35, -0.3],
        light: "#fff0d0", shade: "#7a6a8c", skyLight: "#5b5f73", groundLight: [0.3, 0.22, 0.12], rim: [0.6, 0.5, 0.3],
        saturation: 1.1, contrast: 1.04, corners: 0.2,
      },
      swarm: { sky: "#a33b2a" }, boss: { sky: "#3b1d3a", light: "#c9b3e6" },
    },
    fog: [42, 112],
    shrines: { angles: [2, 3.6], jitter: 0.2, dist: [20, 26] },
    props: [{ prop: "test-cactus", count: 15, dist: [8, 38], clear: 2, scale: [0.8, 1.4] }],
    pots: { count: 8, dist: [6, 36], clear: 1.5 },
    chests: { count: 3, dist: [10, 36], clear: 3 },
    waves: [{ until: 20, foes: { "test-slime": 1 } }, { foes: { "test-slime": 2, goblin: 1, "test-wisp": 1 } }],
    spawnEvery: { start: 1, end: 0.5, finalSwarm: 0.3 },
    elites: { after: 5, chance: 0.2 },
    swarms: [{ at: 30, foes: 5, text: "Island swarm!" }],
    miniBosses: [{ at: 45, boss: "test-crab" }],
    mainBoss: "test-idol",
  });

  defineDifficulty({ id: "test-mild", name: "Mild", help: "For those who want to sleep.", curve: 2, foes: 0.8, foeHp: 0.5, elites: 1,
    bossHp: 0.7, damage: 0.5, mainBossDamage: 0.5, mainBossPace: 0.8, worstBlow: 0.5, eliteChests: 1 });
}
