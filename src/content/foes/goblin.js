"use strict";

{
  const SKIN = "#c6f22e", LEATHER = "#6a3bb0", VEST = "#9a45ea", HAIR = "#a63df0", HAIR_TIP = "#e05cff", WOOD = "#b06a2e", BONE = "#fff3cf";
  // A blow with the club: back over the head, then down on yours
  const BLOW = {
    body: keyframes([0, 0.1], [0.3, -0.25], [0.55, 0.55], [1, 0.2]), size: keyframes([0, 1], [0.3, 1.12], [0.55, 0.82], [1, 1]),
    arm: keyframes([0, -2.2], [0.3, -2.9], [0.55, -1.05], [1, -1.4]),
    club: keyframes([0, -0.7], [0.3, -1.15], [0.55, 1.62], [0.72, 1.55], [1, 0]), clubSize: keyframes([0, 1], [0.55, 1.15], [1, 1]),
  };

  // Fast lime chaser: runs straight at the player.
  defineFoe({
    id: "goblin", name: "Goblin Bonker",
    hp: 32, dmg: 9, speed: 8.4, radius: 0.72, xp: 10, gold: 4,
    scale: 0.92, color: [0.15, 0.85, 0.35], waddle: 0,

    update(e, dt, aim) {
      chase(e, dt, aim, 6);
      face(e, aim);
    },

    model: {
      parts: {
        body: {
          at: [0, 0.36, 0],
          build(mb) {
            mb.addTurned(0, 0, 0, [[0, -0.06], [0.29, -0.06], [0.39, 0.1], [0.33, 0.33], [0, 0.52]], 8, VEST, 0, 0, 0, 0.88);
            mb.style({ line: 0.7 });
            mb.addTurned(0, 0, 0, [[0.3, -0.07], [0.4, 0], [0.4, 0.1], [0.33, 0.13]], 8, WOOD, 0, 0, 0, 0.9); // belt
            mb.shade(-0.05, 0.4, 0.15);
          },
        },
        head: {
          on: "body", at: [0, 0.42, 0.06],
          build(mb) {
            mb.addBall(0, 0.36, 0.02, 0.54, 0.42, 0.45, SKIN, 10, 5, 0, 0, 0, 0.1);
            mb.addBall(0, 0.17, 0.12, 0.43, 0.19, 0.38, SKIN, 8, 3); // jaw
            mb.shade(-0.05, 0.36, 0.18);
            mb.addTube([[0, 0.7, 0.16], [0, 0.98, 0.14], [0, 1.1, -0.12], [0, 1.02, -0.36]], [0.13, 0.17, 0.13, 0], 5, HAIR, HAIR_TIP, 0.75);
            mb.addTube([[0, 0.62, -0.18], [0, 0.8, -0.38], [0, 0.74, -0.62]], [0.14, 0.14, 0], 5, HAIR, HAIR_TIP, 0.75);
            mb.addTube([[0, 0.33, 0.4], [0, 0.31, 0.64], [0, 0.2, 0.78]], [0.115, 0.095, 0], 5, "#dcfa5c"); // nose
            for (const side of [-1, 1]) {
              mb.addEye(side * 0.225, 0.43, 0.42, 0.15, { pupil: "#2a1038", size: 0.46, look: [-side * 0.12, 0] }, 0, side * 0.42);
              mb.addBox(side * 0.21, 0.595, 0.42, 0.4, 0.125, 0.17, "#7a2fc8", 0, side * 0.42, side * 0.36); // angry brow
            }
            mb.addOval(0, 0.135, 0.505, 0.24, 0.065, "#3a0f3d", 0.2);
            mb.style({ line: 0.5 });
            for (const side of [-1, 1]) mb.addTube([[side * 0.14, 0.1, 0.49], [side * 0.15, 0.27, 0.54]], [0.06, 0], 4, BONE); // tusks
          },
        },
        earL: {
          on: "head", at: [0.45, 0.4, -0.02], loose: 0.4,
          build(mb) { // the same in front and behind, because the other one is half around
            mb.addTube([[-0.08, -0.01, 0], [0.24, 0.07, 0], [0.54, 0.22, 0], [0.84, 0.46, 0]], [0.12, 0.21, 0.14, 0], 5, SKIN, "#e4ff7a", 0.5);
            const inside = [[-0.18, -0.05], [0.02, -0.11], [0.32, 0.14], [0.03, 0.07]];
            mb.addPatch(0.28, 0.125, 0.1, inside, "#ff7fa8");
            mb.addPatch(0.28, 0.125, -0.1, inside.map(([x, y]) => [-x, y]).reverse(), "#ff7fa8", 0, Math.PI);
          },
        },
        earR: { on: "head", at: [-0.45, 0.4, -0.02], loose: 0.4, same: "earL", turned: true },
        armR: {
          on: "body", at: [-0.33, 0.33, 0.02],
          build(mb) {
            mb.addTube([[0.02, 0.05, 0], [-0.12, -0.28, 0]], [0.11, 0.1], 5, SKIN, SKIN, 1, true);
            mb.addBall(-0.14, -0.34, 0, 0.19, 0.18, 0.195, SKIN, 6, 4);
          },
        },
        armL: { on: "body", at: [0.33, 0.33, 0.02], same: "armR", turned: true },
        club: {
          on: "armR", at: [-0.14, -0.34, 0], free: true,
          build(mb) {
            mb.addTurned(0, 0, 0, [[0, -0.18], [0.075, -0.18], [0.08, 0.1], [0.25, 0.78], [0.22, 0.98], [0, 1.1]], 6, WOOD);
            mb.style({ line: 0.7, gloss: 0.8 });
            mb.addTurned(0, 0, 0, [[0.15, 0.5], [0.235, 0.53], [0.2, 0.66]], 6, "#c9d3e6");
            mb.style({ line: 0.8 });
            for (const [a, y] of [[2, 0.82], [4.1, 0.88], [6, 0.8]]) mb.addTube([[Math.sin(a) * 0.19, y, Math.cos(a) * 0.19], [Math.sin(a) * 0.4, y + 0.03, Math.cos(a) * 0.4]], [0.07, 0], 4, BONE);
          },
        },
        legR: {
          at: [-0.18, 0.36, 0],
          build(mb) {
            mb.addTube([[0, 0, 0], [0, -0.22, 0.02]], [0.12, 0.1], 5, LEATHER);
            mb.addBall(0, -0.25, 0.08, 0.16, 0.11, 0.25, LEATHER, 6, 3, 0, 0, 0, 0.2);
          },
        },
        legL: { at: [0.18, 0.36, 0], same: "legR" },
      },

      // Skips along with the club above his shoulder, and his ears flap behind
      pose(p, s) {
        const run = Math.min(1, s.speed), w = s.phase * 2.7, step = Math.sin(w) * run, breath = Math.sin(s.time * 3.2), flap = 0.34 * Math.sin(2 * w - 0.6) * run + 0.1 * Math.sin(s.time * 3.2 - 0.7) * (1 - run);
        p.whole.squash(1 + (0.1 * Math.abs(step) - 0.05) * run);
        p.whole.y = 0.2 * Math.abs(step); p.whole.rz = 0.09 * step;
        p.legR.rx = 1.05 * step; p.legR.y = 0.1 * Math.max(0, Math.cos(w)) * run;
        p.legL.rx = -1.05 * step; p.legL.y = 0.1 * Math.max(0, -Math.cos(w)) * run;
        p.body.rx = 0.14 + 0.14 * run; p.body.sy = 1 + 0.025 * breath * (1 - run);
        p.head.rx = -0.1 - 0.1 * run + 0.03 * breath; p.head.rz = -0.1 * step + 0.05 * Math.sin(s.time * 1.6) * (1 - run);
        p.earR.rz = flap; p.earL.rz = -flap; p.earR.ry = -0.2; p.earL.ry = 0.2;
        p.armR.rx = -0.85 + 0.3 * run; p.armR.rz = -0.75 - 1.2 * run; p.club.rx = 0.05 - 0.55 * run + 0.15 * Math.sin(2 * w) * run; p.club.rz = 0.7 - 0.2 * run + 0.12 * step;
        p.armL.rx = 0.9 * step; p.armL.rz = 0.55;
        if (s.attack > 0) {
          const k = 1 - s.attack;
          p.whole.squash(BLOW.size(k));
          p.body.rx = BLOW.body(k);
          p.armR.rx = BLOW.arm(k); p.armR.rz = -0.25;
          p.club.rx = BLOW.club(k); p.club.rz = 0.15;
          p.club.squash(BLOW.clubSize(k));
          p.earR.rz = -0.4; p.earL.rz = 0.4;
          p.armL.rx = 0.5; p.armL.rz = 0.8;
        }
        if (s.hurt > 0) {
          p.whole.squash(1 - 0.2 * s.hurt); p.whole.rx = -0.3 * s.hurt;
          p.earR.rz = 0.6; p.earL.rz = -0.6;
          p.armR.rz = -1.6; p.club.rz = 1.2; p.armL.rz = 1.6;
        }
      },
    },
  });
}
