"use strict";

{
  const DISTANCE = { near: 11, far: 19, back: 0.8, circle: 4.2, grip: 4 };
  const ROBE = "#6b2a72", ROBE_DARK = "#43194f", TRIM = "#ffb02e", BONE = "#fff2d8", DARK = "#241038", EMBER = "#ff7a1f", HOT = "#ffe066", HORN = "#4a3578", HORN_TIP = "#7a5fc0";

  // Hovers at a distance; throws ember fans, calls meteors and goblins.
  defineBoss({
    id: "lich", role: "mini", name: "Pyro-Lich Vex", mesh: "miniLich",
    hp: 1550, hpGrowth: 0.5, dmg: 22, speed: 6.2, radius: 1.6, xp: 190, gold: 90,
    scale: 1.25, color: [0.98, 0.55, 0.15], waddle: 0, hover: { height: 1.2, sway: 0.4 },

    update(e, dt, aim) {
      face(e, aim);
      keepDistance(e, dt, aim, DISTANCE);
      e.atkCd -= dt;
      if (e.atkCd > 0) return;
      e.atkCd = 2.8;
      const roll = Math.random();
      if (roll < 0.45) shootFan(e, aim, 5, 0.22, { kind: "ember", from: 2.0, speed: 14, dmg: 18, life: 3.0, r: 0.65 });
      else if (roll < 0.85) meteors(3, { direct: 1, spread: 12, r: 4.2, life: 1.25, dmg: 24 });
      else summonFoes(e, "goblin", 3, 5);
    },

    model: {
      parts: {
        body: {
          at: [0, 1.55, 0],
          build(mb) {
            mb.addTurned(0, 0, 0, [[0, -0.6], [0.86, -0.75], [0.72, -0.3], [0.48, 0.18], [0.58, 0.62], [0.44, 0.95]], 9, ROBE, 0, 0, 0, 0.85);
            mb.shade(-0.75, 0.6, 0.3);
            mb.style({ line: 0.7, gloss: 0.6 });
            mb.addTurned(0, 0, 0, [[0.46, 0.1], [0.54, 0.12], [0.54, 0.26], [0.48, 0.28]], 9, TRIM, 0, 0, 0, 0.86); // sash
            mb.style({});
            mb.addTurned(0, 0.62, 0, [[0.6, -0.08, ROBE_DARK], [1.04, -0.1, TRIM], [1.1, 0.02, "#a02c50"], [0.92, 0.18], [0, 0.55]], 9, "#a02c50", 0, 0, 0, 0.78); // wide collar
            for (const side of [-1, 1]) mb.addTube([[side * 0.86, 0.68, 0], [side * 1.24, 0.92, -0.04], [side * 1.36, 1.34, -0.12]], [0.24, 0.17, 0], 5, HORN, HORN_TIP);
            mb.style({ glow: 1 });
            mb.addStone(0, 0.6, 0.8, 0.21, 0.27, 0.15, EMBER, 2, EMBER, 0.05);
            mb.addOval(0.02, 0.66, 0.955, 0.07, 0.09, HOT, 0, 0, 0, 0.01, 5);
          },
        },
        hem: { // he has no feet: the robe ends in rags
          on: "body", at: [0, -0.62, 0], loose: 0.4,
          build(mb) {
            mb.addTurned(0, 0, 0, [[0, -0.2, DARK], [0.9, -0.5, ROBE_DARK], [0.82, 0.02]], 9, ROBE_DARK, 0, 0, 0, 0.85);
            for (let i = 0; i < 9; i++) {
              const a = i / 9 * Math.PI * 2, x = Math.cos(a), z = Math.sin(a) * 0.85, color = i % 2 ? ROBE : ROBE_DARK;
              mb.addTube([[x * 0.76, -0.38, z * 0.76], [x * 0.98, -1 - (i % 2) * 0.22, z * 0.98]], [0.3, 0], 4, color, color, 1, true);
            }
          },
        },
        head: {
          on: "body", at: [0, 0.98, 0.1],
          build(mb) {
            mb.addBall(0, 0.56, 0, 0.66, 0.6, 0.62, BONE, 10, 6, 0, 0, 0, 0.08);
            mb.style({ round: 0.6 });
            mb.addBox(0, 0.06, 0.18, 0.7, 0.34, 0.62, BONE, 0, 0, 0, [1.12, 1]); // jaw
            mb.shade(-0.1, 0.5, 0.16);
            for (const side of [-1, 1]) {
              mb.style({});
              mb.addOval(side * 0.27, 0.54, 0.585, 0.225, 0.215, DARK, 0, side * 0.36, side * 0.35, 0.02, 8);
              mb.addTube([[side * 0.5, 0.78, -0.05], [side * 0.98, 0.92, -0.1], [side * 1.12, 1.34, -0.1], [side * 0.88, 1.7, -0.02]], [0.22, 0.2, 0.13, 0], 6, HORN, HORN_TIP);
              mb.style({ glow: 1 });
              mb.addOval(side * 0.255, 0.53, 0.64, 0.14, 0.11, EMBER, 0, side * 0.36, side * 0.35, 0.02, 7);
              mb.addOval(side * 0.25, 0.54, 0.67, 0.06, 0.065, HOT, 0, side * 0.36, 0, 0.01, 5);
            }
            mb.style({});
            mb.addPatch(0, 0.3, 0.625, [[-0.08, -0.06], [0.08, -0.06], [0, 0.1]], DARK);
            for (const x of [-0.21, -0.07, 0.07, 0.21]) mb.addPatch(x, 0.07, 0.5, [[-0.02, -0.09], [0.02, -0.09], [0.02, 0.09], [-0.02, 0.09]], DARK);
          },
        },
        flame: { // his hair
          on: "head", at: [0, 0.98, -0.05],
          build(mb) {
            mb.style({ glow: 1 });
            mb.addTube([[0, -0.04, 0], [0.02, 0.38, 0], [-0.05, 0.68, -0.06], [0.05, 1, -0.16]], [0.3, 0.4, 0.22, 0], 6, EMBER, HOT);
            mb.addTube([[-0.24, 0, 0], [-0.34, 0.34, 0], [-0.28, 0.7, -0.06]], [0.18, 0.18, 0], 5, "#ff5722", EMBER);
            mb.addTube([[0.24, 0, 0], [0.36, 0.3, 0], [0.32, 0.62, -0.06]], [0.18, 0.18, 0], 5, "#ff5722", EMBER);
          },
        },
        handR: { // his hands fly beside him
          on: "body", at: [-1.32, 0.1, 0.35],
          build(mb) {
            mb.addTurned(0, 0, 0, [[0, 0.12, DARK], [0.4, 0.02, TRIM], [0.36, 0.1, ROBE], [0.17, 0.62], [0, 0.66]], 7, ROBE);
            mb.addBall(0, -0.1, 0.04, 0.21, 0.2, 0.21, BONE, 7, 4);
            for (let i = -1; i <= 1; i++) mb.addTube([[i * 0.11, -0.18, 0.12], [i * 0.16, -0.38, 0.22], [i * 0.12, -0.52, 0.12]], [0.07, 0.065, 0], 4, BONE);
          },
        },
        handL: { on: "body", at: [1.32, 0.1, 0.35], same: "handR" },
        staff: {
          on: "handR", at: [-0.02, -0.16, 0.16], free: true,
          build(mb) {
            mb.addTube([[0, -1.35, 0], [0, 1.55, 0]], [0.085, 0.1], 5, "#5b4636", "#5b4636", 1, true);
            mb.style({ gloss: 0.6 });
            for (let i = 0; i < 3; i++) {
              const a = i / 3 * Math.PI * 2 + 0.5, x = Math.cos(a), z = Math.sin(a);
              mb.addTube([[x * 0.06, 1.45, z * 0.06], [x * 0.42, 1.78, z * 0.42], [x * 0.26, 2.22, z * 0.26]], [0.09, 0.09, 0], 4, TRIM);
            }
          },
        },
        orb: {
          on: "staff", at: [0, 1.95, 0],
          build(mb) {
            mb.style({ glow: 1 });
            mb.addBall(0, 0, 0, 0.29, 0.29, 0.29, EMBER, 7, 5);
            mb.addTube([[0, 0.16, 0], [0, 0.72, 0]], [0.22, 0], 5, EMBER, HOT);
          },
        },
      },

      // Everything floats, each part in its own time. When he casts, both hands go up and his fires grow
      pose(p, s) {
        const t = s.time, float = Math.sin(t * 1.8), run = Math.min(1, s.speed), ready = 1 - (1 - s.soon) ** 2, throwing = s.attack, cast = Math.max(ready, throwing);
        p.whole.rx = 0.05 + 0.08 * run - 0.16 * ready + 0.22 * throwing;
        p.body.rx = 0.06; p.body.y = 0.06 * float; p.body.squash(1 + 0.05 * ready);
        p.hem.rx = 0.14 + 0.12 * Math.sin(t * 1.8 - 0.8) + 0.25 * run; p.hem.sy = 1 + 0.06 * Math.sin(t * 4);
        p.head.rx = -0.04 + 0.03 * float - 0.2 * ready + 0.25 * throwing; p.head.rz = 0.04 * Math.sin(t * 1.1);
        p.flame.sy = 1 + 0.14 * Math.sin(t * 11) + 0.07 * Math.sin(t * 17) + 0.55 * cast; p.flame.sx = 1 - 0.06 * Math.sin(t * 11); p.flame.rz = 0.1 * Math.sin(t * 5); p.flame.rx = -0.25 * run;
        p.handR.x = -0.1 * cast; p.handR.y = 0.1 * Math.sin(t * 1.8 - 0.7) + 0.95 * ready - 0.2 * throwing; p.handR.z = 0.1 * ready + 0.7 * throwing; p.handR.rz = -0.35;
        p.handL.x = 0.15 * cast; p.handL.y = 0.1 * Math.sin(t * 1.8 - 1.3) + 0.8 * ready + 0.3 * throwing; p.handL.z = 0.35 * ready + 0.8 * throwing; p.handL.rz = 0.35 + 0.3 * ready; p.handL.rx = -1.3 * cast;
        p.staff.rx = 0.1 - 0.35 * ready + 0.9 * throwing; p.staff.rz = 0.16;
        const orb = 1 + 0.08 * Math.sin(t * 9) + 0.7 * ready - 0.4 * throwing;
        p.orb.ry = t * 2 % (2 * Math.PI); p.orb.sx = p.orb.sy = p.orb.sz = orb;
        if (s.hurt > 0) { p.whole.rx -= 0.2 * s.hurt; p.head.rx -= 0.25 * s.hurt; p.flame.sy *= 1 - 0.35 * s.hurt; p.whole.squash(1 - 0.06 * s.hurt); }
      },
    },
  });
}
