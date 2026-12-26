"use strict";

// Fast emerald chaser: runs straight at the player.
defineFoe({
  id: "goblin", name: "Goblin Bonker",
  hp: 32, dmg: 9, speed: 8.4, radius: 0.72, xp: 10, gold: 4,
  scale: 0.92, height: 2, color: [0.15, 0.85, 0.35],

  update(e, dt, aim) {
    chase(e, dt, aim, 6);
    face(e, aim);
  },

  model: {
    parts: {
      body: {
        at: [0, 0.4, 0],
        build(mb) {
          mb.addBall(0, 0.3, 0, 0.36, 0.38, 0.3, "#16a34a", 8, 5);
          mb.addPrism(0, 0.1, 0, 0.36, 0.33, 0.24, 8, "#78350f"); // loincloth
          mb.addBox(0, -0.02, 0.27, 0.24, 0.3, 0.12, "#92400e");
        },
      },
      head: {
        on: "body", at: [0, 0.62, 0.04],
        build(mb) {
          mb.addBall(0, 0.32, 0.02, 0.4, 0.36, 0.37, "#22c55e", 9, 6);
          mb.addPyramid(0.56, 0.36, -0.02, 0.15, 0.58, 5, "#22c55e", 0, 0, -1.2); // ears
          mb.addPyramid(-0.56, 0.36, -0.02, 0.15, 0.58, 5, "#22c55e", 0, 0, 1.2);
          mb.addPyramid(0, 0.24, 0.46, 0.09, 0.26, 5, "#15803d", 1.5); // nose
          mb.style({ line: 0, glow: 0.7 });
          for (const side of [-1, 1]) mb.addBall(side * 0.16, 0.38, 0.33, 0.1, 0.12, 0.07, "#facc15", 6, 4);
          mb.style({ line: 0 });
          for (const side of [-1, 1]) mb.addBall(side * 0.145, 0.37, 0.39, 0.045, 0.07, 0.03, "#3b2305", 5, 3);
        },
      },
      legL: {
        at: [0.18, 0.44, 0],
        build(mb) {
          mb.addPrism(0, -0.16, 0, 0.1, 0.12, 0.34, 6, "#15803d");
          mb.addBall(0, -0.33, 0.06, 0.14, 0.09, 0.2, "#14532d", 6, 4);
        },
      },
      legR: { at: [-0.18, 0.44, 0], same: "legL" },
      armL: {
        on: "body", at: [0.34, 0.46, 0],
        build(mb) {
          mb.addPrism(0.03, -0.17, 0, 0.08, 0.1, 0.36, 6, "#22c55e");
          mb.addBall(0.03, -0.38, 0.02, 0.11, 0.11, 0.11, "#16a34a", 6, 4);
        },
      },
      armR: { on: "body", at: [-0.34, 0.46, 0], same: "armL", turned: true },
      club: {
        on: "armR", at: [-0.03, -0.38, 0.04],
        build(mb) {
          mb.addPrism(0, 0, 0.36, 0.07, 0.19, 0.95, 6, "#92400e", Math.PI / 2);
          mb.style({ gloss: 0.6 });
          for (const [x, y] of [[0.17, 0], [-0.17, 0], [0, 0.17]]) mb.addPyramid(x, y, 0.62, 0.05, 0.14, 4, "#e5e7eb", 0, 0, -Math.sign(x) * Math.PI / 2);
        },
      },
    },
    pose(p, s) {
      const run = Math.min(1, s.speed), swing = Math.sin(s.phase * 2) * run;
      p.legL.rx = swing * 0.9; p.legR.rx = -swing * 0.9;
      p.body.rx = 0.22 * run; // leans into it
      p.body.ry = swing * 0.12;
      p.head.rx = -0.18 * run; p.head.rz = Math.sin(s.phase * 2 + 0.6) * 0.08;
      p.armL.rx = -swing * 0.8; p.armL.rz = 0.25;
      // The club is held up, ready to bonk
      p.armR.rx = -1.5 + swing * 0.35 + Math.sin(s.time * 3) * 0.05; p.armR.rz = -0.2;
      p.club.rx = -0.7;
      if (s.attack > 0) { // a blow: back over the head, then down in front
        const k = 1 - s.attack, down = Math.min(1, k * 2.2);
        p.armR.rx = -2.3 + down * 2; p.club.rx = -0.7 + down * 0.7;
        p.body.rx += 0.4 * down * (1 - k);
      }
      p.whole.squash(1 - 0.2 * s.hurt);
    },
  },
});
