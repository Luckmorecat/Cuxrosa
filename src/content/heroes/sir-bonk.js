"use strict";

defineHero({
  id: "sir-bonk",
  name: "Sir Bonk",
  title: "Knight of the Valley",
  icon: "🛡️",
  perk: "Double Jump",
  passive: "+2% Armor & Damage / level",
  weapon: "sword",
  radius: 0.72,
  stats: { hp: 100, regen: 0.5, speed: 12.5, jump: 15.2, jumps: 2, crit: 0.08, critDmg: 1.8, pickup: 5.4 },
  perLevel: { damage: 0.02, armor: 0.02 },

  model: {
    parts: {
      body: {
        at: [0, 0.62, 0],
        build(mb) {
          mb.addTurned(0, 0, 0, [[0, -0.06], [0.42, 0], [0.47, 0.3], [0.44, 0.6], [0.28, 0.82], [0, 0.86]], 10, "#2563eb"); // tunic
          mb.style({ gloss: 0.3 });
          mb.addTurned(0, 0.12, 0, [[0, -0.05], [0.48, -0.03], [0.52, 0.03], [0.5, 0.1], [0, 0.12]], 10, "#d97706"); // belt
          mb.addBox(0, 0.15, 0.49, 0.2, 0.18, 0.1, "#fde047");
        },
      },
      head: {
        on: "body", at: [0, 0.86, 0],
        build(mb) {
          mb.style({ gloss: 1 });
          mb.addTurned(0, 0, 0, [[0, -0.05], [0.4, 0], [0.47, 0.24], [0.45, 0.5], [0.28, 0.74], [0, 0.82]], 12, "#cbd5e1"); // helmet
          mb.style({ gloss: 1, line: 0 }); // the lines of the crest and of the plume would run into each other
          mb.addBox(0, 0.66, 0.02, 0.1, 0.3, 0.8, "#fbbf24");
          mb.style({ line: 0 });
          mb.addBall(0, 0.34, 0.27, 0.35, 0.17, 0.24, "#0f172a", 10, 6); // visor
          mb.style({ line: 0, glow: 1 });
          for (const side of [-1, 1]) mb.addBall(side * 0.13, 0.35, 0.49, 0.055, 0.09, 0.04, "#fef3c7", 6, 4);
          mb.style({ line: 0.45 });
          mb.addPyramid(0, 1, -0.16, 0.17, 0.6, 7, "#dc2626", -0.5); // plume
          mb.style({ line: 0 }); // two lines so close to each other leave black slivers
          mb.addPyramid(0, 0.88, -0.38, 0.14, 0.5, 7, "#ef4444", -1.1);
        },
      },
      legL: {
        at: [0.21, 0.62, 0],
        build(mb) {
          mb.addPrism(0, -0.24, 0, 0.13, 0.17, 0.5, 7, "#334155");
          mb.style({ gloss: 0.4 });
          mb.addBall(0, -0.49, 0.07, 0.18, 0.11, 0.26, "#94a3b8", 8, 5);
        },
      },
      legR: { at: [-0.21, 0.62, 0], same: "legL" },
      armL: {
        on: "body", at: [0.46, 0.62, 0],
        build(mb) {
          mb.style({ gloss: 0.6 });
          mb.addBall(0.04, 0, 0, 0.2, 0.18, 0.2, "#cbd5e1", 8, 5);
          mb.addPrism(0.05, -0.24, 0, 0.11, 0.13, 0.4, 7, "#94a3b8");
          mb.addBall(0.05, -0.47, 0.02, 0.14, 0.13, 0.14, "#e2e8f0", 7, 5);
        },
      },
      armR: { on: "body", at: [-0.46, 0.62, 0], same: "armL", turned: true },
      shield: {
        on: "armL", at: [0.2, -0.34, 0.06],
        build(mb) { // its front is at +X
          mb.style({ gloss: 0.5 });
          mb.addPrism(0.02, 0, 0, 0.44, 0.4, 0.1, 10, "#b45309", 0, 0, -Math.PI / 2);
          mb.addPrism(0.07, 0, 0, 0.32, 0.28, 0.1, 10, "#38bdf8", 0, 0, -Math.PI / 2);
          mb.addBall(0.12, 0, 0, 0.07, 0.11, 0.11, "#fde047", 7, 5);
        },
      },
      sword: {
        on: "armR", at: [-0.05, -0.47, 0.04],
        build(mb) {
          mb.addPrism(0, 0, 0, 0.05, 0.05, 0.42, 6, "#78350f", Math.PI / 2);
          mb.style({ gloss: 0.6 });
          mb.addBox(0, 0, 0.22, 0.46, 0.14, 0.13, "#fbbf24");
          mb.style({ gloss: 1, crease: 30 });
          mb.addTurned(0, 0, 0.28, [[0, 0], [0.13, 0], [0.16, 0.95], [0, 1.25]], 4, "#e2e8f0", Math.PI / 2);
        },
      },
      cape: {
        on: "body", at: [0, 0.72, -0.38], // far enough behind the belt
        build(mb) { mb.addPrism(0, -0.45, -0.06, 0.5, 0.3, 0.95, 4, "#b91c1c", 0, 0, 0); },
      },
    },
    pose(p, s) {
      const run = Math.min(1, s.speed), swing = Math.sin(s.phase) * run;
      p.legL.rx = swing * 0.85; p.legR.rx = -swing * 0.85;
      p.body.rx = 0.12 * run; p.body.ry = swing * 0.1;
      p.head.rx = -0.08 * run;
      p.armL.rx = -swing * 0.4 - 0.25; p.armL.rz = 0.15;
      p.armR.rx = swing * 0.5 - 0.7; p.armR.rz = -0.2;
      p.cape.rx = 0.3 + 0.35 * run + Math.sin(s.time * 7) * 0.07 * (0.3 + run);
      p.cape.sz = 0.22;
      if (s.airborne) {
        p.legL.rx = 0.5; p.legR.rx = -0.7;
        p.armL.rz = 0.9; p.armR.rz = -0.8;
        p.cape.rx = s.rising ? 0.2 : 1.1;
      }
      if (s.sliding) { p.legL.rx = -1.3; p.legR.rx = -1.1; p.cape.rx = 1.35; }
      // A blow: from above the shoulder down and across
      if (s.attack > 0) {
        const k = 1 - s.attack;
        p.armR.rx = -2.4 + k * 2.2; p.armR.rz = -0.6 + k * 0.9;
        p.body.ry = 0.5 - k * 0.9;
      }
      p.whole.squash(1 - 0.12 * s.hurt);
    },
  },
});
