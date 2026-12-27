"use strict";

{
  const BULL_RUSH = { windup: 0.72, len: 14, width: 2.4, drag: 0.8, speed: 18, time: 0.65, rest: 3.6 };
  const STONE = "#a4b1cb", STONE_DARK = "#7886a6", STONE_LOW = "#525e80", MOSS = "#5fa82f", MOSS_LIGHT = "#a4e64e", AMBER = "#ffb21a";
  // A slow, heavy blow with the right fist
  const BLOW = {
    arm: keyframes([0, -0.6], [0.3, -2.4], [0.6, -0.9], [1, -0.3]), body: keyframes([0, 0], [0.3, -0.1], [0.6, 0.3], [1, 0.1]),
    turn: keyframes([0, -0.2], [0.3, -0.4], [0.6, 0.35], [1, 0]),
  };

  // Mossy brute with a glowing amber heart: slow, but charges along a red lane.
  defineFoe({
    id: "golem", name: "Moss Golem",
    hp: 135, dmg: 20, speed: 5.0, radius: 1.25, xp: 30, gold: 14,
    scale: 1.15, color: [0.5, 0.56, 0.62], waddle: 0, knockback: 0.25,

    update(e, dt, aim) {
      if (runCharge(e, dt, BULL_RUSH)) return;
      chase(e, dt, aim, 4);
      face(e, aim);
      e.atkCd -= dt;
      if (e.atkCd <= 0 && aim.dist < 16 && aim.dist > 4) startCharge(e, aim, BULL_RUSH);
    },

    model: {
      parts: {
        body: {
          at: [0, 0.74, 0],
          build(mb) {
            mb.style({ crease: 0, round: 0.7 });
            mb.addBox(0, 0.16, 0, 1, 0.5, 0.82, STONE_LOW, 0, 0, 0, [1.12, 1.1]);
            mb.style({ crease: 0, round: 0.6 });
            mb.addBox(0, 0.8, 0, 1.36, 1.06, 1.06, STONE, 0.08, 0, 0, [1.22, 1.08]);
            mb.shade(0, 1.1, 0.2);
            // The heart in a dark hole, with cracks around it that shine
            mb.addPatch(0, 0.72, 0.555, [[0.38, 0.02], [0.3, 0.27], [0.06, 0.38], [-0.24, 0.31], [-0.39, 0.07], [-0.3, -0.24], [-0.04, -0.36], [0.27, -0.27]], "#33284f");
            mb.style({ glow: 1 });
            for (const [x, y, turn, long] of [[0.3, 0.24, -0.9, 0.34], [-0.34, 0.12, 1.2, 0.3], [-0.16, -0.32, 2.7, 0.3], [0.3, -0.24, -2.2, 0.26]]) {
              mb.addPatch(x, 0.72 + y, 0.57 + y * 0.05, [[-0.05, 0], [0.05, 0], [0.03, long * 0.5], [-0.015, long]], AMBER, 0, 0, turn);
            }
            mb.addStone(0, 0.72, 0.5, 0.285, 0.3, 0.24, AMBER, 3, AMBER, 0.06);
            mb.addOval(0.04, 0.79, 0.73, 0.1, 0.11, "#fff3b0", 0, 0, 0, 0.01, 5);
            mb.style({});
            mb.addStone(0, 1.34, -0.16, 0.84, 0.32, 0.56, MOSS, 5, MOSS_LIGHT, 0.1);
          },
        },
        head: {
          on: "body", at: [0, 1.14, 0.38],
          build(mb) {
            mb.style({ crease: 0, round: 0.6 });
            mb.addBox(0, 0.28, 0.02, 0.88, 0.66, 0.7, STONE, 0, 0, 0, 0.86);
            mb.addBox(0, 0.04, 0.12, 0.84, 0.3, 0.74, STONE_DARK); // a heavy jaw
            mb.style({});
            for (const side of [-1, 1]) mb.addEye(side * 0.2, 0.31, 0.375, 0.12, { white: AMBER, tall: 0.95, glow: 1 }, 0, side * 0.12);
            // Hair of moss, with a mushroom
            mb.addStone(0, 0.62, -0.02, 0.56, 0.21, 0.46, MOSS, 4, MOSS_LIGHT, 0.1);
            mb.addStone(-0.27, 0.5, 0.3, 0.2, 0.13, 0.15, "#4a8a2a", 2, MOSS);
            mb.addStone(0.1, 0.52, 0.34, 0.24, 0.12, 0.14, MOSS, 6, MOSS_LIGHT);
            mb.addTurned(0.17, 0.72, 0, [[0.07, 0], [0.06, 0.16]], 5, "#fff3dc", 0, 0, -0.2);
            mb.addTurned(0.2, 0.86, 0, [[0, 0], [0.21, 0], [0.17, 0.12], [0, 0.19]], 7, "#ff5d8f", 0, 0, -0.2);
            mb.addOval(0.19, 0.955, 0.165, 0.05, 0.035, "#fff3dc", -0.7, 0, 0, 0.01, 5);
            mb.addOval(0.33, 0.93, 0.09, 0.04, 0.03, "#fff3dc", -0.6, 0.9, 0, 0.01, 5);
          },
        },
        armR: { // fists that are larger than his head
          on: "body", at: [-0.86, 0.98, 0.04],
          build(mb) {
            mb.addStone(-0.12, 0.06, 0, 0.56, 0.52, 0.56, STONE, 11, STONE, 0.08);
            mb.style({ crease: 0 });
            mb.addTube([[-0.16, -0.25, 0], [-0.26, -0.85, 0]], [0.26, 0.3], 6, STONE_LOW);
            mb.style({ crease: 0, round: 0.55 });
            mb.addBox(-0.24, -1.12, 0, 0.86, 0.88, 0.94, STONE, 0, -0.12, -0.06, [0.8, 0.84]);
            mb.addStone(-0.1, 0.42, 0, 0.44, 0.22, 0.42, MOSS, 8, MOSS_LIGHT, 0.12);
          },
        },
        armL: { on: "body", at: [0.86, 0.98, 0.04], same: "armR", turned: true },
        legR: {
          at: [-0.38, 0.7, 0],
          build(mb) {
            mb.style({ crease: 0, round: 0.5 });
            mb.addBox(0, -0.35, 0.04, 0.66, 0.7, 0.74, STONE_DARK, 0, 0, 0, 0.78);
          },
        },
        legL: { at: [0.38, 0.7, 0], same: "legR" },
      },

      // Stomps like a gorilla. Before the charge he rears up with both fists over his head, then they go first
      pose(p, s) {
        const run = Math.min(1, s.speed), w = s.phase * 1.3, step = Math.sin(w) * run, breath = Math.sin(s.time * 1.7);
        p.whole.y = 0.1 * Math.abs(step); p.whole.rz = 0.09 * step;
        p.legR.rx = 0.55 * step; p.legR.y = 0.1 * Math.max(0, Math.cos(w)) * run;
        p.legL.rx = -0.55 * step; p.legL.y = 0.1 * Math.max(0, -Math.cos(w)) * run;
        p.body.rx = 0.06 + 0.12 * run; p.body.ry = 0.14 * step; p.body.sy = 1 + 0.015 * breath * (1 - run);
        p.head.rx = -0.12 * run + 0.03 * breath; p.head.ry = -0.12 * step;
        p.armR.rx = -0.12 - 0.6 * step; p.armR.rz = -0.12 - 0.02 * breath;
        p.armL.rx = -0.12 + 0.6 * step; p.armL.rz = 0.12 + 0.02 * breath;
        if (s.windup > 0) {
          const up = 1 - (1 - Math.min(1, s.windup * 1.8)) ** 3;
          p.whole.rx = -0.2 * up; p.whole.x = s.windup > 0.55 ? 0.035 * Math.sin(s.time * 60) : 0; p.whole.y = 0.1 * up; p.whole.rz = 0; p.whole.squash(1 + 0.08 * up);
          p.body.rx = -0.16 * up; p.head.rx = 0.3 * up;
          p.armR.rx = p.armL.rx = -2.75 * up; p.armR.rz = -0.34 * up; p.armL.rz = 0.34 * up;
          p.legR.rx = 0.28 * up; p.legL.rx = -0.12 * up;
        } else if (s.charging) {
          const quick = s.time * 27;
          p.whole.rx = 0.36; p.whole.y = 0.16; p.whole.rz = 0; p.whole.squash(0.92);
          p.body.rx = 0.1; p.head.rx = -0.45;
          p.armR.rx = p.armL.rx = -1.75; p.armR.rz = 0.3; p.armL.rz = -0.3;
          p.legR.rx = 0.7 * Math.sin(quick) - 0.3; p.legL.rx = -0.7 * Math.sin(quick) - 0.3;
        } else if (s.attack > 0) {
          const k = 1 - s.attack;
          p.armR.rx = BLOW.arm(k); p.body.rx = BLOW.body(k); p.body.ry = BLOW.turn(k);
        }
        p.whole.sy *= 1 - 0.06 * s.hurt; p.whole.rx -= 0.08 * s.hurt; p.head.rx -= 0.16 * s.hurt; // he hardly notices
      },
    },
  });
}
