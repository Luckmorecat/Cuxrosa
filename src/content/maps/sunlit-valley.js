"use strict";

{
  const RADIUS = 110;
  const PORTAL = { x: 0, z: -Math.round(RADIUS * 0.7), arena: 38 }; // on the northern hill
  const share = (k) => Math.round(RADIUS * k); // of the way from the middle to the edge
  const perArea = (n) => Math.round(n * Math.PI * RADIUS * RADIUS / 1000); // n on every 1000 square metres

  const GRASS = hexToRgb("#51a65c"), HILL_GRASS = hexToRgb("#8cc766"); // the higher, the more of the second
  const toPortal = (x, z) => Math.hypot(x - PORTAL.x, z - PORTAL.z);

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
      h = flatten(h, toPortal(x, z), 16, 4.5);
      return rim(h, r, RADIUS);
    },

    groundColor(x, y) {
      const k = clamp((y + 3) / 8, 0, 1);
      return [0, 1, 2].map((i) => lerp(GRASS[i], HILL_GRASS[i], k));
    },
    // Trodden earth in the middle and around the portal
    path: { color: "#d8c594", edge: "#a88655", amount: (x, y, z) => Math.max(12.5 - Math.hypot(x, z), 14.5 - toPortal(x, z)) / 6 },
    rock: { color: "#7f8cab", amount: (x, y, z, slope) => Math.max((Math.hypot(x, z) - RADIUS + 2) / 6, (0.7 - slope) * 14) },

    themes: {
      day: { sky: "#a4d9f3", skyTop: "#3f9be8" },
      // The sun goes down, and everything is after you
      swarm: {
        sky: "#e08a63", skyTop: "#7d2f52", sun: [0.55, 0.55, 0.45], sunColor: "#ffe3a0", cloudColor: "#ffc79a",
        light: [0.98, 0.72, 0.56], shade: [0.4, 0.3, 0.46], skyLight: [0.32, 0.22, 0.26], groundLight: [0.2, 0.13, 0.14], rim: [0.62, 0.3, 0.18],
        saturation: 1.08, contrast: 1.05, corners: 0.3,
      },
      boss: {
        sky: "#5b4375", skyTop: "#1d1636", sun: [0.35, 0.8, 0.5], sunColor: "#ffb1c8", cloudColor: "#8d6bb0",
        light: [0.74, 0.66, 0.82], shade: [0.28, 0.25, 0.46], skyLight: [0.24, 0.2, 0.36], groundLight: [0.17, 0.12, 0.18], rim: [0.45, 0.3, 0.65],
        saturation: 1.05, contrast: 1.08, corners: 0.38,
      },
    },
    fog: [42, 112],

    shrines: { angles: [0.65, 2.45, 3.85, 5.55], jitter: 0.35, dist: [share(0.46), share(0.65)] }, // one per quadrant
    props: [
      { prop: "tree", count: perArea(2.55), dist: [14, RADIUS - 2], clear: 3.2, scale: [0.85, 1.3], tries: 600 },
      { prop: "rock", count: perArea(1.4), dist: [12, RADIUS - 6], clear: 2.8, scale: [0.85, 1.5] },
    ],
    /* Pots hold experience, gold and hearts. They are still as close together as trees and rocks, or most of the valley would have
       nothing to find, and a hero only passes some of them: bots that lived until 5:00 broke about 20 of these 53, and 15 of 24
       when the radius was 74. Either way that is 1 to 2% of their experience. Shrines and chests make him a lot stronger, so a
       larger valley has no more of them. */
    pots: { count: perArea(1.4), dist: [10, RADIUS - 9], clear: 1.5, tries: 350 },
    chests: { count: 6, dist: [share(0.22), share(0.81)], clear: 3.0, tries: 350, even: false },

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
