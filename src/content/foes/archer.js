"use strict";

{
  const DISTANCE = { near: 12, far: 20, back: 0.75, circle: 2.2, grip: 5 };
  const BONE_COLOR = "#fff2d4", BONE_DARK = "#d9c3a0", HOOD = "#3f3f9e", HOOD_LIGHT = "#6a6be0", DARK_INSIDE = "#1f1638", BOW = "#c9803a";

  // Skeleton in a hood: keeps its distance and shoots.
  defineFoe({
    id: "archer", name: "Bone Archer",
    hp: 40, dmg: 12, speed: 6.8, radius: 0.75, xp: 14, gold: 6,
    scale: 0.96, color: [0.92, 0.92, 0.88], waddle: 0,

    update(e, dt, aim) {
      keepDistance(e, dt, aim, DISTANCE);
      face(e, aim);
      e.atkCd -= dt;
      if (e.atkCd <= 0 && aim.dist < 30) {
        e.atkCd = 2.6 + Math.random() * 0.8;
        shoot(e, aim.nx, aim.nz, { kind: "arrow", from: 1.5, speed: 16.5, dmg: e.dmg, life: 2.3, r: 0.5 });
      }
    },

    model: {
      parts: {
        body: {
          at: [0, 0.76, 0],
          build(mb) {
            // His ribs are bands of light and dark
            mb.addTurned(0, 0, 0, [
              [0, -0.04, BONE_DARK], [0.2, -0.04, BONE_DARK], [0.23, 0.06, DARK_INSIDE], [0.24, 0.12, BONE_COLOR], [0.3, 0.21, DARK_INSIDE], [0.31, 0.27, BONE_COLOR], [0.33, 0.37, DARK_INSIDE],
              [0.32, 0.43, BONE_COLOR], [0, 0.6],
            ], 8, BONE_COLOR, 0, 0, 0, 0.78);
            mb.addTube([[0.12, 0.1, -0.3], [-0.16, 0.62, -0.38]], [0.13, 0.15], 5, "#8a4f28", "#8a4f28", 1, true); // quiver
            mb.addBox(-0.12, 0.7, -0.4, 0.09, 0.26, 0.09, "#ff5a6e", 0.1, 0, 0.45);
            mb.addBox(-0.25, 0.68, -0.37, 0.09, 0.22, 0.09, "#ffffff", 0, 0.3, 0.6);
          },
        },
        head: {
          on: "body", at: [0, 0.58, 0.04],
          build(mb) {
            mb.addBall(0, 0.34, 0.03, 0.36, 0.35, 0.36, BONE_COLOR, 9, 4, 0, 0, 0, 0.1);
            mb.style({ round: 0 });
            mb.addBox(0, 0.07, 0.14, 0.42, 0.2, 0.36, BONE_COLOR, 0, 0, 0, [1.1, 1]); // jaw
            mb.style({});
            for (const side of [-1, 1]) {
              mb.addOval(side * 0.155, 0.33, 0.375, 0.14, 0.12, DARK_INSIDE, 0, side * 0.35, side * 0.45, 0.02, 7); // slanted: he is no friend
              mb.style({ glow: 1 });
              mb.addOval(side * 0.145, 0.32, 0.41, 0.09, 0.068, "#ff9a2e", 0, side * 0.35, side * 0.45, 0.01, 6);
              mb.style({});
            }
            mb.addPatch(0, 0.19, 0.4, [[-0.05, -0.04], [0.05, -0.04], [0, 0.06]], DARK_INSIDE);
            for (const x of [-0.1, 0, 0.1]) mb.addPatch(x, 0.065, 0.335, [[-0.015, -0.05], [0.015, -0.05], [0.015, 0.05], [-0.015, 0.05]], DARK_INSIDE);
            // The hood is open in front, and its peak hangs down behind
            mb.addSheet(6, 2, (u, v) => {
              const a = (u - 0.5) * -4.5, r = v < 0.5 ? 0.5 : 0.5 - (v - 0.5) * 0.62;
              return [Math.sin(a) * r * (1 + 0.06 * Math.cos(a)), -0.02 + v * 0.86, 0.02 - Math.cos(a) * r * 0.98 - 0.16 * v * v];
            }, 0.06, HOOD, HOOD_LIGHT);
            mb.addTube([[0, 0.66, -0.08], [0, 0.98, -0.22], [0, 1.1, -0.46], [0, 1, -0.7]], [0.4, 0.23, 0.13, 0], 6, HOOD, HOOD_LIGHT, 1, true);
          },
        },
        armR: {
          on: "body", at: [-0.35, 0.44, 0.02],
          build(mb) {
            mb.addTube([[0, 0, 0], [-0.08, -0.46, 0]], [0.075, 0.075], 5, BONE_COLOR);
            mb.addBall(-0.02, 0, 0, 0.15, 0.14, 0.15, HOOD, 6, 4);
            mb.addBall(-0.09, -0.5, 0, 0.14, 0.13, 0.14, BONE_COLOR, 6, 4);
          },
        },
        armL: { on: "body", at: [0.35, 0.44, 0.02], same: "armR", turned: true },
        bow: { // upright in his fist, it shoots towards +Z
          on: "armL", at: [0.09, -0.52, 0], free: true,
          build(mb) {
            for (const up of [1, -1]) mb.addTube([[0, 0, 0.08], [0, up * 0.4, 0.1], [0, up * 0.76, -0.14], [0, up, -0.12]], [0.085, 0.1, 0.07, 0], 4, BOW, HOOD_LIGHT);
          },
        },
        string: {
          on: "bow", at: [0, 0, -0.12],
          build(mb) {
            mb.style({ line: 0.4, glow: 0.4 });
            // Pulled back by 1 metre: pose() makes it as short as it has to be
            for (const up of [1, -1]) mb.addTube([[0, up * 0.82, 0], [0, 0, -1]], [0.022, 0.022], 3, "#fffbe8");
          },
        },
        arrow: { on: "bow", build(mb) { addArrow(mb, 0.9); } },
        legR: {
          at: [-0.16, 0.78, 0],
          build(mb) {
            mb.addTube([[0, 0, 0], [0, -0.62, 0.03]], [0.09, 0.09], 5, BONE_DARK);
            mb.addBall(0, -0.68, 0.1, 0.14, 0.1, 0.25, BONE_COLOR, 6, 3, 0, 0, 0, 0.2);
          },
        },
        legL: { at: [0.16, 0.78, 0], same: "legR" },
      },

      // Walks stiffly, his skull wobbles. Before a shot he turns sideways and draws the bow
      pose(p, s) {
        const run = Math.min(1, s.speed), w = s.phase * 1.7, step = Math.sin(w) * run, breath = Math.sin(s.time * 2);
        const draw = s.distance < 30 ? 1 - (1 - s.soon) ** 3 : 0, kick = s.attack; // 0 to 1: the string is pulled, and it is let go
        p.whole.y = 0.1 * Math.abs(step); p.whole.rz = 0.05 * step;
        p.legR.rx = 0.75 * step; p.legR.y = 0.08 * Math.max(0, Math.cos(w)) * run;
        p.legL.rx = -0.75 * step; p.legL.y = 0.08 * Math.max(0, -Math.cos(w)) * run;
        p.body.rx = 0.1 + 0.04 * run; p.body.sy = 1 + 0.012 * breath;
        p.head.rx = -0.08 + 0.03 * breath; p.head.rz = 0.12 * Math.sin(w - 0.6) * run + 0.04 * Math.sin(s.time * 1.1);
        p.armR.rx = -0.2 + 0.7 * step; p.armR.rz = -0.3;
        p.armL.rx = -0.45; p.armL.rz = 0.42; p.bow.y = 0.2; p.bow.rx = 0.12 + 0.08 * run; p.bow.ry = 1.05; p.bow.rz = -0.18;
        p.string.sz = 0.02; p.arrow.hidden = true;
        if (draw > 0 || kick > 0) {
          p.body.ry = -0.55; p.body.rx = -0.04; p.head.ry = 0.5; p.head.rx = 0.02 + 0.2 * kick; p.head.rz = 0;
          p.armL.rx = -1.55; p.armL.ry = 0.55; p.armL.rz = 0.05;
          p.bow.y = p.bow.rx = p.bow.ry = 0; p.bow.rz = -0.45; p.bow.sy = 1 - 0.1 * draw + 0.12 * kick; p.bow.sz = 1 + 0.55 * draw;
          p.string.sz = 0.02 + 0.32 * draw; p.arrow.hidden = draw === 0; p.arrow.z = 0.36 - 0.42 * draw;
          p.armR.rx = -1.45; p.armR.ry = lerp(0.4, -0.25, draw); p.armR.rz = lerp(-0.1, -0.55, draw);
          p.whole.rx = -0.16 * kick;
        }
        if (s.hurt > 0) {
          p.whole.squash(1 - 0.12 * s.hurt); p.whole.rx = -0.25 * s.hurt;
          p.head.rx = -0.45 * s.hurt; p.head.y = 0.12 * s.hurt; // it nearly comes off
          p.armR.rz = -1.4; p.armL.rz = 1.2;
        }
      },
    },
  });
}
