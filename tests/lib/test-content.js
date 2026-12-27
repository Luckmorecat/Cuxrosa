"use strict";

/* A hero, a foe and a map that only the tests load, as one more content file (see content.test.js). */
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

  defineProp({ id: "test-cactus", radius: (scale) => 0.6 * scale, model(mb) { mb.addPrism(0, 1.2, 0, 0.5, 0.4, 2.4, 6, "#65a30d"); },
    others: [(mb) => mb.addBall(0, 0.6, 0, 0.6, 0.7, 0.6, "#65a30d")] });

  // Small, with the portal in the east
  const PORTAL = { x: 24, z: 4, arena: 22 };
  defineMap({
    id: "test-island", name: "Test Island", label: "TEST ISLAND", place: "island", intro: "Survive 1:00!",
    duration: 60, radius: 44, spawn: { x: -14, z: 6 }, portal: PORTAL,
    height: (x, z) => rim(flatten(Math.sin(x * 0.15) * 1.5, Math.hypot(x - PORTAL.x, z - PORTAL.z), 12, 2), Math.hypot(x, z), 44),
    groundColor: (x, y, z, slope) => slope < 0.75 ? "#8b5e3c" : "#e7c27d",
    themes: { day: { sky: "#fcd9a0" }, swarm: { sky: "#a33b2a" }, boss: { sky: "#3b1d3a" } },
    fog: [42, 112],
    shrines: { angles: [2, 3.6], jitter: 0.2, dist: [20, 26] },
    props: [{ prop: "test-cactus", count: 15, dist: [8, 38], clear: 2, scale: [0.8, 1.4] }],
    pots: { count: 8, dist: [6, 36], clear: 1.5 },
    chests: { count: 3, dist: [10, 36], clear: 3 },
    waves: [{ until: 20, foes: { "test-slime": 1 } }, { foes: { "test-slime": 2, goblin: 1 } }],
    spawnEvery: { start: 1, end: 0.5, finalSwarm: 0.3 },
    elites: { after: 5, chance: 0.2 },
    swarms: [{ at: 30, foes: 5, text: "Island swarm!" }],
    miniBosses: [{ at: 45, boss: "boar" }],
    mainBoss: "king",
  });
}
