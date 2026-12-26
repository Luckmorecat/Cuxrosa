"use strict";

{
  const RADIUS = 74;
  const PORTAL = { x: 0, z: -52, arena: 38 }; // on the northern hill

  const GRASS_A = hexToRgb("#4ea84e"), GRASS_B = hexToRgb("#5bb352"), HILL_GRASS = hexToRgb("#71c354");
  const STONE = hexToRgb("#c6b894"), ROCK = hexToRgb("#798089"), CLIFF = hexToRgb("#5c636d");

  defineMap({
    id: "sunlit-valley",
    name: "Sunlit Pine Valley",
    label: "SUNLIT VALLEY",
    place: "valley",
    intro: "Survive 5:00 & enter the North Skull Portal!",
    duration: 300,
    radius: RADIUS,
    portal: PORTAL,

    // Rolling hills around a flat middle
    height(x, z) {
      const r = Math.hypot(x, z);
      const centerFlat = Math.min(1, Math.max(0, (r - 8) / 14));
      let h = (
        Math.sin(x * 0.055) * Math.cos(z * 0.05) * 3.8 +
        Math.sin(x * 0.11 + z * 0.08) * 1.6 +
        Math.cos(x * 0.03 - z * 0.045) * 2.4
      ) * centerFlat;
      h = flatten(h, Math.hypot(x - PORTAL.x, z - PORTAL.z), 16, 4.5);
      return rim(h, r, RADIUS);
    },

    groundColor(x, y, z, slope) {
      const r = Math.hypot(x, z);
      if (r > 75 || slope < 0.78) return y > 8 ? CLIFF : ROCK;
      if (r < 9 || Math.hypot(x - PORTAL.x, z - PORTAL.z) < 11) return STONE;
      if (y > 2.2) return HILL_GRASS;
      const wave = 0.5 + 0.5 * Math.sin(x * 0.085 + z * 0.07);
      return [lerp(GRASS_A[0], GRASS_B[0], wave), lerp(GRASS_A[1], GRASS_B[1], wave), lerp(GRASS_A[2], GRASS_B[2], wave)];
    },

    themes: {
      day: { sky: "#6db8e8" },
      swarm: { sky: "#8c3b36" },
      boss: { sky: "#3a2630" },
    },
    fog: { high: [42, 112], low: [30, 82] },

    shrines: { angles: [0.65, 2.45, 3.85, 5.55], jitter: 0.35, dist: [34, 48] }, // one per quadrant
    props: [
      { prop: "tree", count: 44, dist: [14, 72], clear: 3.2, scale: [0.85, 1.3], tries: 600 },
      { prop: "rock", count: 24, dist: [12, 68], clear: 2.8, scale: [0.85, 1.5] },
    ],
    pots: { count: 24, dist: [10, 65], clear: 1.5, tries: 350 },
    chests: { count: 6, dist: [16, 60], clear: 3.0, tries: 350, even: false },

    waves: [
      { until: 35, foes: { goblin: 80, archer: 20 } },
      { until: 90, foes: { goblin: 58, archer: 30, golem: 12 } },
      { foes: { goblin: 48, archer: 30, golem: 22 } },
    ],
    spawnEvery: { start: 1.35, end: 0.57, finalSwarm: 0.32 },
    elites: { after: 45, chance: 0.085 },
    swarms: [
      { at: 240, foes: 6, text: "⚔ SWARM INCOMING!", time: 2.0 },
      { at: 150, foes: 9, text: "⚔ SWARM INTENSIFIES!", time: 2.2 },
    ],
    miniBosses: [
      { at: 225, boss: "boar" }, // 3:45
      { at: 105, boss: "lich" }, // 1:45
    ],
    mainBoss: "king",
  });
}
