"use strict";

/* Models of the places and containers that every map has. Their poses use s.time, and s.open or s.used: see scene.js. */

defineModel("clayPot", (mb) => {
  const CLAY = "#d9743a", CLAY_DARK = "#a94f2c";
  mb.addTurned(0, 0, 0, [[0.3, 0, CLAY_DARK], [0.56, 0.28, CLAY], [0.6, 0.5, "#ffe2a8"], [0.57, 0.64, CLAY], [0.4, 0.88], [0.3, 0.96]], 9, CLAY);
  mb.shade(0, 0.6, 0.18);
  mb.addTurned(0, 0.96, 0, [[0.3, -0.03], [0.42, 0.02], [0.42, 0.13], [0.33, 0.16, "#3a1a2c"], [0, 0.1]], 9, CLAY);
});

defineModel("shrine", {
  parts: {
    stone: {
      build(mb) {
        const STONE = "#c9d2e6", STONE_DARK = "#8f9cbd", GOLD = "#ffc52e";
        mb.style({ crease: 0 });
        mb.addTurned(0, 0, 0, [[1.85, 0], [1.75, 0.34, STONE], [1.35, 0.36], [1.25, 0.66], [0, 0.67]], 8, STONE_DARK);
        mb.addTurned(0, 0.66, 0, [[0.78, 0], [0.52, 0.35], [0.46, 1.35], [0.74, 1.66], [0.74, 1.86], [0, 1.88]], 8, STONE);
        mb.style({ line: 0.8, gloss: 0.8 });
        mb.addTurned(0, 1.55, 0, [[0.46, -0.1], [0.6, -0.08], [0.6, 0.08], [0.47, 0.1]], 8, GOLD);
        for (let i = 0; i < 4; i++) { // claws around the gem
          const a = i / 4 * Math.PI * 2 + Math.PI / 4, x = Math.cos(a), z = Math.sin(a);
          mb.addTube([[x * 0.62, 2.42, z * 0.62], [x * 0.86, 2.8, z * 0.86], [x * 0.6, 3.26, z * 0.6]], [0.15, 0.14, 0], 4, GOLD);
        }
      },
    },
    gem: {
      at: [0, 3.35, 0],
      build(mb) {
        mb.style({ crease: 0, glow: 0.75 });
        mb.addTurned(0, 0, 0, [[0, -0.85], [0.52, -0.05, "#3ff0a4"], [0.52, 0.12, "#8dffd0"], [0, 0.8]], 6, "#17c98a");
      },
    },
  },
  pose(p, s) {
    p.gem.hidden = s.used; p.gem.y = 0.09 * Math.sin(s.time * 2); p.gem.ry = s.time * 0.8;
  },
});

defineModel("altar", {
  parts: {
    stone: {
      build(mb) {
        const STONE = "#6b6fa8", STONE_DARK = "#474a80";
        mb.style({ crease: 0 });
        mb.addTurned(0, 0, 0, [[1.7, 0], [1.55, 0.42, STONE], [1.1, 0.44], [1, 0.82], [0, 0.83]], 6, STONE_DARK);
        mb.style({ crease: 0, round: 0.38 });
        mb.addBox(0, 1.75, 0, 0.95, 2, 0.95, STONE, 0, 0, 0, 0.72);
        mb.style({ glow: 1 });
        for (let i = 0; i < 4; i++) for (const [y, w] of [[1.35, 0.16], [1.8, 0.22], [2.22, 0.13]]) { // runes
          const a = i * Math.PI / 2, r = 0.49 - (y - 0.75) * 0.062;
          mb.addPatch(Math.sin(a) * r, y, Math.cos(a) * r, [[-w, 0], [0, -0.13], [w, 0], [0, 0.13]], "#4cd6ff", -0.065, a);
        }
      },
    },
    gem: {
      at: [0, 3.75, 0],
      build(mb) {
        mb.style({ crease: 0, glow: 0.75 });
        mb.addTurned(0, 0, 0, [[0, -0.9], [0.5, 0, "#4cd6ff"], [0, 0.9]], 5, "#1f8fe8");
      },
    },
    shards: { // around the gem, the other way
      at: [0, 3, 0],
      build(mb) {
        mb.style({ crease: 0, round: 0 });
        for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; mb.addBox(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95, 0.26, 0.6, 0.26, "#8f93d6", 0, a, 0.3, 0.4); }
      },
    },
  },
  pose(p, s) {
    if (s.used) { p.gem.hidden = true; p.shards.y = -1.92; return; } // they have fallen down
    p.gem.y = 0.1 * Math.sin(s.time * 2); p.gem.ry = s.time * 0.9;
    p.shards.y = 0.08 * Math.sin(s.time * 1.4); p.shards.ry = -s.time * 0.6;
  },
});

{
  const chest = (WOOD, WOOD_DARK, BAND, LOCK) => ({
    parts: {
      box: {
        build(mb) {
          mb.addBox(0, 0.4, 0, 1.52, 0.78, 1.06, WOOD_DARK, 0, 0, 0, 1.05);
          mb.shade(0, 0.7, 0.2);
          mb.style({ line: 0.8, gloss: 0.7, round: 0 });
          for (const x of [-0.52, 0.52]) mb.addBox(x, 0.41, 0, 0.2, 0.84, 1.18, BAND, 0, 0, 0, [1, 1.05]);
          mb.style({ line: 0, glow: 0.8, round: 0 });
          mb.addBox(0, 0.785, 0, 1.4, 0.04, 0.95, "#ffe884"); // full of gold
        },
      },
      lid: { // it turns around its back edge
        on: "box", at: [0, 0.8, -0.55],
        build(mb) {
          mb.addTurned(-0.8, 0, 0.55, [[0, 0], [0.56, 0], [0.56, 1.6], [0, 1.6]], 10, WOOD, 0, 0, -Math.PI / 2);
          mb.style({ line: 0.8, gloss: 0.7 });
          for (const x of [-0.52, 0.52]) mb.addTurned(x - 0.1, 0, 0.55, [[0.56, 0], [0.63, 0], [0.63, 0.2], [0.56, 0.2]], 10, BAND, 0, 0, -Math.PI / 2);
          mb.addBox(0, -0.05, 1.14, 0.34, 0.4, 0.16, BAND);
          mb.addOval(0, -0.04, 1.225, 0.085, 0.1, LOCK, 0, 0, 0, 0.02, 6);
        },
      },
    },
    pose(p, s) {
      if (!(s.open > 0)) return;
      const k = s.open;
      p.lid.rx = keyed(k, [0, 0], [0.35, -2.15], [0.5, -1.9], [1, -1.9]);
      p.whole.squash(keyed(k, [0, 0.88], [0.2, 1.1], [0.4, 1], [1, 1]));
      if (k > 0.6) { const left = Math.max(0.02, 1 - (k - 0.6) * 2.5); p.whole.sx *= left; p.whole.sy *= left; p.whole.sz *= left; }
    },
  });
  defineModel("chest", chest("#b86a35", "#8a4728", "#ffc52e", "#4a2a5e"));
  defineModel("goldenChest", chest("#ffc53a", "#e8962a", "#fff0a8", "#ff3f6e"));
}

// Between its pillars is the swirl of render/fx.js: 4.4 wide, from 0.8 to 6.5 above the ground
defineModel("bossPortal", (mb) => {
  const STONE = "#5f6796", STONE_DARK = "#3f4574", BONE = "#fff2d8", DARK = "#241038";
  const block = (...box) => { mb.style({ crease: 0, round: 0.28 }); mb.addBox(...box); };
  block(0, 0.4, 0, 9, 0.85, 5.6, STONE_DARK);
  block(0, 0.68, 0.2, 7.4, 0.4, 4.2, STONE);
  for (const side of [-1, 1]) {
    block(side * 3.1, 1.95, 0, 1.75, 2.3, 1.9, STONE, 0, 0, side * 0.03, 0.94);
    block(side * 3.05, 3.95, 0, 1.6, 2.1, 1.7, STONE_DARK, 0, 0.06, 0, 0.94);
    block(side * 2.98, 5.8, 0, 1.65, 2, 1.8, STONE, 0, -0.05, side * 0.05);
    mb.style({});
    mb.addTube([[side * 3.5, 6.55, 0], [side * 4.7, 7.25, 0], [side * 5, 8.65, 0], [side * 4.3, 9.85, 0]], [0.62, 0.58, 0.36, 0], 6, "#e0b98a", BONE);
  }
  block(0, 7.1, 0, 7.6, 1.25, 2.1, STONE_DARK, 0, 0, 0, 0.9);
  // A skull with horns sits on it
  mb.style({});
  mb.addBall(0, 8.6, 0.35, 1.45, 1.3, 1.25, BONE, 10, 6, 0, 0, 0, 0.1);
  mb.addBox(0, 7.5, 0.75, 1.75, 0.8, 1.2, BONE);
  for (const side of [-1, 1]) {
    mb.style({});
    mb.addOval(side * 0.56, 8.6, 1.5, 0.44, 0.46, DARK, 0, side * 0.34, side * 0.3, 0.05, 8);
    mb.style({ glow: 1 });
    mb.addOval(side * 0.54, 8.58, 1.6, 0.24, 0.25, "#ff4a2a", 0, side * 0.34, 0, 0.04, 8);
  }
  mb.style({});
  mb.addPatch(0, 8, 1.6, [[-0.17, -0.12], [0.17, -0.12], [0, 0.22]], DARK);
  for (const x of [-0.5, -0.17, 0.17, 0.5]) mb.addPatch(x, 7.45, 1.365, [[-0.05, -0.22], [0.05, -0.22], [0.05, 0.22], [-0.05, 0.22]], DARK);
});
