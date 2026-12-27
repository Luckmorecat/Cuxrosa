"use strict";

/* Effects that belong to no single weapon or foe. The format is in game/definitions.js: every row is one ingredient, and
   `level` says from which setting of the effects on it is there. Sizes are for a radius of 1 metre, unless noted. */

/* ---------- The hero hits ----------
   Sparks fly on in the direction of the blow */
defineEffect({
  id: "hit", most: 6,
  rows: [
    { kind: "star", count: 3, size: [0.4, 0.16], life: 0.2, speed: [4, 9], up: [1, 4], spread: 1.9, fall: 8, long: 0.05, color: "#9cc4ff", bright: "#ffffff" },
    { kind: "star", level: 2, count: 3, size: [0.16, 0.06], life: 0.3, speed: [5, 11], up: [2, 6], spread: 2.8, fall: 14, long: 0.04, color: "#9cc4ff", bright: "#ffffff" },
  ],
});
defineEffect({
  id: "crit", most: 6,
  rows: [
    { kind: "star", size: [0.8, 0.5], life: 0.18, color: "#ffc21a", bright: "#ffffff" },
    { kind: "star", count: 4, size: [0.34, 0.12], life: 0.26, speed: [6, 12], up: [2, 6], spread: 2.6, fall: 12, long: 0.05, color: "#ffc21a", bright: "#ffffff" },
    { kind: "ring", level: 1, size: 1.1, life: 0.22, opacity: 0.85, color: "#ffc21a", bright: "#ffffff" },
    { kind: "star", level: 2, count: 3, size: [0.32, 0.1], life: 0.4, speed: [4, 13], up: [3, 8], fall: 16, long: 0.03, color: "#ffc21a", bright: "#ffffff" },
  ],
});

/* ---------- Fire of the hero ---------- */
// size: how far it hits. The circle on the ground that shows it is the hazard "blast"
defineEffect({
  id: "explosion", flash: "often",
  rows: [
    { kind: "flame", size: [0.28, 0.5], upTo: 4.5, life: 0.27, high: 0.18, color: "#8b3dff", bright: "#fff6c9" },
    { kind: "puff", level: 1, wait: 0.03, count: 4, size: [0.15, 0.26], upTo: 5, life: 0.32, wide: 0.2, high: 0.15, speed: [0.9, 1.6], up: [0.3, 1.1], drag: 4, opacity: 0.8, color: "#a996dc", bright: "#e6dcff" },
    { kind: "star", level: 1, count: 4, size: [0.10, 0.04], upTo: 5, life: 0.35, high: 0.2, speed: [2, 3.4], up: [1, 2.6], fall: 6, long: 0.05, color: "#a855f7", bright: "#fff6c9" },
    { kind: "star", level: 2, count: 5, size: [0.11, 0.035], upTo: 5, life: 0.5, high: 0.2, speed: [1.4, 4], up: [1.4, 3.4], fall: 7, long: 0.04, color: "#a855f7", bright: "#fff6c9" },
  ],
});
// size: how far the lightning hits
defineEffect({
  id: "zap", flash: "often",
  rows: [
    { kind: "blast", size: [0.87, 1], life: 0.24, color: "#6d5bff", bright: "#ffffff" },
    { kind: "star", count: 3, size: [0.14, 0.05], upTo: 4.5, life: 0.26, high: 0.1, speed: [2, 4], up: [0.8, 2.4], fall: 6, long: 0.05, color: "#7c6cff", bright: "#ffffff" },
    { kind: "ring", level: 1, size: 0.5, upTo: 4.5, life: 0.2, high: 0.2, color: "#7c6cff", bright: "#ffffff" },
    { kind: "glow", level: 2, size: [0.6, 0.3], upTo: 4.5, life: 0.2, high: 0.15, opacity: 0.6, light: 0.5, color: "#7c6cff" },
    { kind: "star", level: 2, count: 5, size: [0.08, 0.03], upTo: 4.5, life: 0.4, high: 0.1, speed: [1.5, 4.5], up: [1.4, 3.6], fall: 8, long: 0.04, color: "#7c6cff", bright: "#ffffff" },
  ],
});

/* ---------- What foes do ----------
   Red and orange, and the same at every level where it warns. This is what is left after the hit */
defineEffect({
  id: "impact", flash: "often", // of a meteor. size: how far it hits
  rows: [
    { kind: "blast", size: [0.8, 1], life: 0.25, color: "#ff5a1f", bright: "#ffe08a" },
    { kind: "flame", size: [0.28, 0.5], upTo: 4, life: 0.26, high: 0.18, color: "#ff4412", bright: "#ffe08a" },
    { kind: "chip", count: 5, size: [0.09, 0.05], life: 0.5, wide: 0.15, speed: [1, 2.4], up: [1.6, 3.2], fall: 7, spin: 8, color: "#6b4a3a", bright: "#a87955" },
    { kind: "puff", level: 1, wait: 0.05, count: 5, size: [0.16, 0.30], upTo: 3.5, life: 0.5, wide: 0.25, high: 0.12, speed: [0.8, 1.5], up: [0.2, 0.9], drag: 4, opacity: 0.8, color: "#8a6f63", bright: "#c9ad98" },
    { kind: "chip", level: 2, count: 6, size: [0.06, 0.03], life: 0.6, wide: 0.15, speed: [1, 3], up: [2, 4], fall: 8, spin: 11, color: "#6b4a3a", bright: "#a87955" },
  ],
});
// A foe dies, in its own colour. size: how large it was
defineEffect({
  id: "poof", most: 24,
  rows: [
    { kind: "puff", count: 3, size: [0.35, 0.62], life: 0.28, wide: 0.25, high: 0.1, speed: [0.8, 1.8], up: [0.6, 1.6], drag: 3, bright: "#ffffff" },
    { kind: "chip", level: 1, count: 3, size: [0.16, 0.08], life: 0.45, speed: [2, 4], up: [2.5, 5], fall: 14, spin: 9 },
    { kind: "star", level: 2, count: 2, size: [0.3, 0.1], life: 0.35, speed: [2, 5], up: [1, 4], fall: 6, color: "#dbeafe", bright: "#ffffff" },
  ],
});
// A boss dies. size: how large it was
defineEffect({
  id: "downfall", flash: "rare",
  rows: [
    { kind: "rays", size: [1.6, 2.6], life: 0.9, spin: 0.8, opacity: 0.45, light: 0.4, color: "#fff1c2" },
    { kind: "flame", size: [0.4, 0.95], life: 0.28, bright: "#fff6c9" },
    { kind: "flame", wait: 0.16, count: 2, size: [0.25, 0.55], life: 0.26, wide: 0.7, high: 0.3, bright: "#fff6c9" },
    { kind: "flame", wait: 0.32, count: 3, size: [0.2, 0.42], life: 0.25, wide: 0.9, high: -0.1, bright: "#fff6c9" },
    { kind: "chip", count: 9, size: [0.14, 0.07], life: 0.9, speed: [1.5, 4], up: [3, 6], fall: 11, spin: 9 },
    { kind: "puff", level: 1, wait: 0.1, count: 6, size: [0.25, 0.45], life: 0.36, wide: 0.6, speed: [0.8, 2], up: [0.2, 1.2], drag: 3, bright: "#ffffff" },
    { kind: "star", level: 2, count: 14, size: [0.14, 0.04], life: 0.9, speed: [2, 5], up: [2, 6], fall: 8, long: 0.03, color: "#ffd45a", bright: "#ffffff" },
  ],
});

/* ---------- Good news ---------- */
defineEffect({
  id: "levelUp", flash: "rare",
  rows: [
    { kind: "blast", size: [2, 3.4], life: 0.45, follow: true, color: "#4f8dff", bright: "#ffffff" },
    { kind: "beacon", size: [1.5, 0.5], long: 9, life: 0.55, follow: true, opacity: 0.9, light: 0.3, color: "#7db4ff", bright: "#ffffff" },
    { kind: "star", count: 6, size: [0.5, 0.2], life: 0.75, wide: 1.4, high: 0.3, speed: 0.6, up: [3, 6], follow: true, color: "#7db4ff", bright: "#ffffff" },
    { kind: "rays", level: 1, size: [2.4, 3.4], life: 0.55, high: 1.5, spin: 0.9, follow: true, opacity: 0.7, light: 0.4, color: "#e4efff" },
    { kind: "star", level: 1, count: 8, size: [0.32, 0.12], life: 1, wide: 1.8, high: 0.2, speed: 0.8, up: [2, 7], follow: true, color: "#7db4ff", bright: "#ffffff" },
    { kind: "star", level: 2, count: 14, size: [0.3, 0.1], life: 1.2, wide: 2.2, high: 0.1, speed: [0.6, 2.4], up: [1, 7], follow: true, color: "#c4b5fd", bright: "#ffffff" },
  ],
});
defineEffect({
  id: "blessing", flash: "rare", // of a shrine or an altar. size: that of its zone
  rows: [
    { kind: "blast", size: [0.6, 1], life: 0.45, bright: "#ffffff" },
    { kind: "beacon", size: [0.5, 0.15], long: 16, life: 0.55, opacity: 0.9, light: 0.3, bright: "#ffffff" },
    { kind: "star", count: 8, size: [0.14, 0.05], life: 0.8, wide: 0.35, high: 0.4, speed: [0.2, 0.6], up: [0.8, 2], bright: "#ffffff" },
    { kind: "rays", level: 1, size: [0.7, 1], life: 0.8, high: 0.85, spin: 0.8, opacity: 0.7, light: 0.3, bright: "#ffffff" },
    { kind: "star", level: 2, count: 12, size: [0.08, 0.03], life: 1.1, wide: 0.8, speed: [0, 0.3], up: [0.5, 1.8], bright: "#ffffff" },
  ],
});
defineEffect({
  id: "treasure", flash: "rare", // a chest opens
  rows: [
    { kind: "rays", size: [2.2, 3.8], life: 0.7, high: 0.4, spin: 1, opacity: 0.95, color: "#ffb31a" }, // in the air, so gold is no warning
    { kind: "chip", count: 8, size: [0.3, 0.2], life: 0.75, high: 0.2, speed: [2, 5], up: [5, 9], fall: 18, spin: 10, color: "#ffc21a", bright: "#ffe97a" },
    { kind: "star", level: 1, count: 6, size: [0.3, 0.1], life: 0.6, high: 0.2, speed: [1, 4], up: [2, 6], fall: 5, color: "#ffc21a", bright: "#ffffff" },
    { kind: "chip", level: 2, count: 8, size: [0.2, 0.12], life: 0.9, speed: [1, 6], up: [5, 11], fall: 18, spin: 12, color: "#ffc21a", bright: "#ffe97a" },
  ],
});
defineEffect({
  id: "heal",
  rows: [
    { kind: "ring", size: 1.7, life: 0.35, high: 1.2, follow: true, color: "#ff5d86", bright: "#ffffff" },
    { kind: "plus", count: 5, size: [0.32, 0.2], life: 0.7, wide: 1.1, high: 0.3, up: [2, 4.5], follow: true, color: "#ff5d86", bright: "#ffffff" },
    { kind: "plus", level: 1, count: 6, size: [0.2, 0.12], life: 0.9, wide: 1.3, up: [1.5, 5], follow: true, color: "#ff5d86", bright: "#ffffff" },
    { kind: "star", level: 2, count: 4, size: [0.4, 0.14], life: 0.7, wide: 1.2, high: 0.6, speed: [0.5, 1.5], up: [1.5, 4], follow: true, color: "#ff8fab", bright: "#ffffff" },
  ],
});
defineEffect({
  id: "powerUp", flash: "rare", // magnet and overcharge
  rows: [
    { kind: "blast", size: [1.5, 2.6], life: 0.35, follow: true, color: "#22b8f0", bright: "#ffffff" },
    { kind: "ring", size: 1.9, life: 0.35, high: 1.2, follow: true, color: "#38bdf8", bright: "#ffffff" },
    { kind: "star", level: 1, count: 8, size: [0.32, 0.12], life: 0.6, wide: 1.2, high: 0.4, speed: [1, 3], up: [2, 5], fall: 4, follow: true, color: "#38bdf8", bright: "#ffffff" },
    { kind: "star", level: 2, count: 4, size: [0.5, 0.16], life: 0.7, wide: 0.9, high: 0.8, speed: [1.5, 3], up: [2, 5], fall: 4, follow: true, color: "#7dd3fc", bright: "#ffffff" },
  ],
});
defineEffect({
  id: "nuke", flash: "rare", // size: how far it reaches
  rows: [
    { kind: "blast", size: [0.45, 1], life: 0.5, opacity: 0.75, color: "#4f8dff", bright: "#ffffff" },
    { kind: "rays", size: [0.16, 0.34], life: 0.55, high: 0.05, spin: 0.5, opacity: 0.7, light: 0.3, color: "#8fb8ff" },
    { kind: "ring", size: 0.17, life: 0.45, high: 0.04, color: "#8fb8ff", bright: "#ffffff" },
    { kind: "star", level: 1, count: 12, size: [0.014, 0.005], life: 0.6, high: 0.03, speed: [0.5, 1.2], up: [0.1, 0.3], color: "#7db4ff", bright: "#ffffff" },
  ],
});
defineEffect({
  id: "shatter", flash: "rare", // the shield of a boss breaks. size: its radius
  rows: [
    { kind: "ring", size: 1.5, life: 0.4, color: "#4cc3ff", bright: "#ffffff" },
    { kind: "chip", count: 10, size: [0.16, 0.08], life: 0.7, wide: 0.85, speed: [0.9, 2.2], up: [0.6, 2.4], fall: 4.5, spin: 8, color: "#4cc3ff", bright: "#e6f8ff" },
    { kind: "chip", level: 1, count: 12, size: [0.10, 0.05], life: 0.9, wide: 0.85, high: 0.3, speed: [0.6, 2.8], up: [0.6, 3], fall: 4.5, spin: 10, color: "#4cc3ff", bright: "#e6f8ff" },
    { kind: "star", level: 2, count: 12, size: [0.08, 0.02], life: 0.8, wide: 0.7, speed: [0.5, 3], up: [0.2, 2.6], fall: 3, color: "#a5e4ff", bright: "#ffffff" },
  ],
});

/* ---------- Moving around ---------- */
defineEffect({
  id: "burst", // what spawnParticles() makes
  rows: [
    { kind: "chip", share: 0.5, size: [0.22, 0.10], life: 0.45, speed: [3, 9], up: [3, 9], fall: 22, spin: 8 },
    { kind: "chip", level: 1, share: 0.3, size: [0.18, 0.08], life: 0.45, speed: [3, 9], up: [3, 9], fall: 22, spin: 10 },
    { kind: "chip", level: 2, share: 0.2, size: [0.14, 0.06], life: 0.5, speed: [3, 10], up: [3, 10], fall: 22, spin: 12 },
  ],
});
defineEffect({
  id: "airJump", // the second jump
  rows: [
    { kind: "ring", size: 1.5, life: 0.28, color: "#8fb4ea", bright: "#ffffff" },
    { kind: "puff", count: 5, size: [0.38, 0.58], life: 0.34, wide: 0.4, speed: [1.5, 3], up: [-1.5, -0.5], drag: 3, color: "#a9bfe0", bright: "#ffffff" },
  ],
});
defineEffect({
  id: "dust", // landing, and the start of a slide
  rows: [
    { kind: "puff", count: 4, size: [0.32, 0.58], life: 0.38, wide: 0.5, high: 0.2, speed: [1.5, 3], up: [0.3, 0.9], drag: 4, opacity: 0.9, color: "#ad9a74", bright: "#f4ead2" },
    { kind: "puff", level: 1, count: 4, size: [0.2, 0.4], life: 0.44, wide: 0.6, high: 0.15, speed: [2, 4], up: [0.3, 1.2], drag: 4, opacity: 0.85, color: "#ad9a74", bright: "#f4ead2" },
  ],
});

/* ---------- Lights ----------
   These last. Beacons show the way from afar, sizes are metres */
defineEffect({
  id: "shrineLight", lasts: true,
  rows: [
    { kind: "beacon", size: 1, long: 20, color: "#22e08a", bright: "#eafff4", opacity: 0.85, light: 0.35 },
    { kind: "star", level: 1, count: 4, life: 2.4, size: [0.36, 0.12], wide: 2.6, up: [0.7, 1.4], color: "#22c55e", bright: "#f0fff6" },
    { kind: "star", level: 2, count: 5, life: 1.9, size: [0.24, 0.08], wide: 3, up: [0.9, 1.8], color: "#22c55e", bright: "#f0fff6" },
  ],
});
defineEffect({
  id: "altarLight", lasts: true,
  rows: [
    { kind: "beacon", size: 1, long: 20, color: "#36b4ff", bright: "#eefaff", opacity: 0.9, light: 0.35 },
    { kind: "star", level: 1, count: 4, life: 2.2, size: [0.36, 0.12], wide: 2.6, up: [0.8, 1.6], color: "#1d9bf0", bright: "#ffffff" },
    { kind: "star", level: 2, count: 5, life: 1.8, size: [0.24, 0.08], wide: 3, up: [1, 2], color: "#1d9bf0", bright: "#ffffff" },
  ],
});
defineEffect({
  id: "chestLight", lasts: true, // of a golden chest that costs nothing
  rows: [
    { kind: "beacon", size: 0.8, long: 16, color: "#ffc933", bright: "#fffbe0", opacity: 0.9, light: 0.3 },
    { kind: "star", level: 1, count: 3, life: 1.3, size: [0.45, 0.12], wide: 1.3, high: 0.8, up: [0.3, 0.9], color: "#ffc21a", bright: "#ffffff" },
  ],
});
defineEffect({
  id: "portalLight", lasts: true,
  rows: [
    { kind: "beacon", size: 1.9, long: 28, high: 7.2, color: "#ff3a4a", bright: "#ffe3dc", opacity: 0.8, light: 0.35 },
  ],
});
defineEffect({
  id: "eliteLight", lasts: true, // size: how tall it is
  rows: [
    { kind: "star", level: 2, count: 3, life: 1.2, size: [0.17, 0.05], wide: 0.45, up: [0.1, 0.3], color: "#ffb31a", bright: "#fffbe0" },
  ],
});
defineEffect({
  id: "heartLight", lasts: true,
  rows: [
    { kind: "glow", size: 0.85, color: "#ff5d86", opacity: 0.42, light: 0.3 },
    { kind: "star", level: 1, count: 2, life: 1.2, size: [0.3, 0.1], wide: 0.7, up: [0.4, 1], color: "#ff8fab", bright: "#ffffff" },
  ],
});
defineEffect({
  id: "powerLight", lasts: true,
  rows: [
    { kind: "glow", size: 1, color: "#38bdf8", opacity: 0.42, light: 0.3 },
    { kind: "rays", level: 1, size: 1.35, spin: 0.7, opacity: 0.5, light: 0.4, color: "#bae6fd" },
    { kind: "star", level: 2, count: 3, life: 1.1, size: [0.3, 0.1], wide: 0.8, up: [0.4, 1.1], color: "#7dd3fc", bright: "#ffffff" },
  ],
});
defineEffect({
  id: "gemLight", lasts: true, // of experience and gold
  rows: [
    { kind: "glow", level: 1, size: 0.55, color: "#5cf0a8", opacity: 0.32, light: 0.4 },
  ],
});
