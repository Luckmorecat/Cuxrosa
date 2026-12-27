"use strict";

{
  const TUSK_CHARGE = { windup: 0.78, len: 21, width: 3.4, drag: 0.85, speed: 26, time: 0.8, rest: 2.4 };
  const HIDE = "#b5403c", HIDE_DARK = "#7d2636", IRON = "#66739a", IRON_LIGHT = "#9aa8cc", GOLD = "#ffc52e", IVORY = "#fff0c4", MANE = "#4a1f3d", DARK = "#2b1838";

  // Charges, and stomps shockwaves that can be jumped.
  defineBoss({
    id: "boar", role: "mini", name: "Grommash the Iron Boar", mesh: "miniBoar",
    hp: 1050, hpGrowth: 0.5, dmg: 24, speed: 7.4, radius: 1.9, xp: 140, gold: 65,
    scale: 1.25, color: [0.85, 0.25, 0.2], waddle: 0,

    update(e, dt, aim) {
      face(e, aim);
      const charge = runCharge(e, dt, TUSK_CHARGE);
      if (charge === "done") shockwave(e, { maxR: 22, speed: 15, dmg: 22, life: 1.5 });
      if (charge) return;
      chase(e, dt, aim, 4);
      e.atkCd -= dt;
      if (e.atkCd > 0) return;
      if (Math.random() < 0.6) startCharge(e, aim, TUSK_CHARGE);
      else {
        e.atkCd = 2.8;
        shockwave(e, { maxR: 24, speed: 14, dmg: 22, life: 1.6 });
        shakeAmt = Math.max(shakeAmt, 0.35);
      }
    },

    model: {
      parts: {
        body: { // all his weight is in front
          at: [0, 1.3, 0],
          build(mb) {
            mb.addBall(0, 0.1, -0.45, 0.88, 0.8, 1.12, HIDE, 9, 5, 0, 0, 0, 0.12);
            mb.addBall(0, 0.32, 0.38, 1, 0.92, 0.86, HIDE, 9, 5, 0.1, 0, 0, 0.12);
            mb.shade(-0.7, 0.6, 0.28);
            // An iron saddle with spikes and golden rivets
            mb.style({ gloss: 0.7 });
            mb.addBall(0, 0.56, 0.22, 1.06, 0.8, 0.64, IRON, 9, 5, 0.1, 0, 0, 0.2);
            mb.style({ gloss: 0.8, line: 0.7 });
            for (const side of [-1, 1]) mb.addBall(side * 0.62, 1.08, 0.52, 0.1, 0.1, 0.1, GOLD, 5, 3);
            mb.style({ gloss: 0.8 });
            mb.addTube([[0, 1.22, 0.3], [0, 1.72, 0.12]], [0.24, 0], 5, IRON_LIGHT);
            for (const side of [-1, 1]) mb.addTube([[side * 0.62, 1.06, 0.18], [side * 0.98, 1.5, 0.02]], [0.22, 0], 5, IRON_LIGHT);
            mb.style({});
            for (let i = 0; i < 4; i++) mb.addTube([[0, 0.72 - i * 0.1, -0.4 - i * 0.3], [0, 1.24 - i * 0.16, -0.72 - i * 0.32]], [0.21 - i * 0.02, 0], 4, MANE, MANE, 0.6);
          },
        },
        head: {
          on: "body", at: [0, 0.1, 0.98],
          build(mb) {
            mb.addBall(0, 0.1, 0.32, 0.76, 0.72, 0.74, HIDE, 9, 5, 0, 0, 0, 0.1);
            mb.style({ round: 0.65 });
            mb.addBox(0, -0.14, 0.98, 0.84, 0.62, 0.62, HIDE, 0, 0, 0, [0.86, 0.9]);
            mb.style({ round: 0.9 });
            mb.addBox(0, -0.1, 1.34, 0.76, 0.54, 0.24, "#f29a92", 0, 0, 0, [0.9, 1]);
            mb.shade(-0.5, 0.4, 0.2);
            mb.style({ gloss: 0.7, round: 0.7 });
            mb.addBox(0, 0.62, 0.62, 0.86, 0.34, 0.62, IRON, 0.55, 0, 0, 0.8); // forehead
            for (const side of [-1, 1]) {
              mb.style({});
              mb.addOval(side * 0.17, -0.08, 1.472, 0.085, 0.13, DARK, 0, 0, 0, 0, 6);
              mb.addEye(side * 0.36, 0.36, 0.985, 0.17, { white: "#ffe14a", pupil: DARK, look: [-side * 0.2, -0.1], tall: 0.95 }, -0.15, side * 0.42);
              mb.addTube([[side * 0.5, 0.52, 0.22], [side * 0.78, 0.84, 0.12], [side * 1.12, 1, 0.02]], [0.18, 0.2, 0], 5, HIDE_DARK, HIDE_DARK, 0.6); // ears
              mb.style({ gloss: 0.3, round: 0 });
              mb.addBox(side * 0.33, 0.54, 0.93, 0.42, 0.13, 0.3, IRON, 0, side * 0.55, side * 0.36); // brows
              mb.style({ gloss: 0.5 });
              mb.addTube([[side * 0.36, -0.3, 0.94], [side * 0.78, -0.4, 1.24], [side * 1.02, -0.06, 1.52], [side * 0.94, 0.44, 1.66]], [0.19, 0.21, 0.15, 0], 6, IVORY, IVORY, 1, true); // tusks
            }
            mb.style({ gloss: 0.8, line: 0.7 });
            mb.addTurned(0, -0.36, 1.45, [[0.1, -0.03], [0.15, -0.03], [0.15, 0.03], [0.1, 0.03]], 8, GOLD, Math.PI / 2); // nose ring
          },
        },
        tail: {
          on: "body", at: [0, 0.35, -1.5], loose: 0.3,
          build(mb) { mb.addTube([[0, 0, 0.06], [0, 0.18, -0.2], [0, 0.46, -0.24], [0, 0.66, -0.1]], [0.09, 0.08, 0.14, 0], 5, HIDE_DARK, MANE); },
        },
        legFR: {
          at: [-0.62, 0.74, 0.62],
          build(mb) {
            mb.addTube([[0, 0.1, 0], [0, -0.42, 0.02]], [0.32, 0.22], 6, HIDE_DARK, HIDE_DARK, 1, true);
            mb.style({ round: 0.55 });
            mb.addBox(0, -0.56, 0.04, 0.5, 0.36, 0.56, DARK, 0, 0, 0, 0.84);
          },
        },
        legFL: { at: [0.62, 0.74, 0.62], same: "legFR" },
        legBR: { at: [-0.56, 0.74, -0.86], same: "legFR" },
        legBL: { at: [0.56, 0.74, -0.86], same: "legFR" },
      },

      /* Rears up when an attack is near. Then he comes down with a stomp, or lowers his head and paws the ground: the rules
         throw dice at that moment, so both have to begin in the same way. */
      pose(p, s) {
        const run = Math.min(1, s.speed), w = s.phase * 1.3, breath = Math.sin(s.time * 2);
        const trot = (turn, wide) => {
          p.legFR.rx = wide * Math.sin(turn); p.legFL.rx = -p.legFR.rx;
          p.legBL.rx = wide * Math.sin(turn + 0.5); p.legBR.rx = -p.legBL.rx;
        };
        trot(w, 0.75 * run);
        p.whole.y = (0.04 + 0.12 * Math.abs(Math.sin(w))) * run; p.whole.rx = 0.05 * Math.sin(2 * w) * run;
        p.body.rz = 0.05 * Math.sin(w) * run; p.body.sy = 1 + 0.015 * breath;
        p.head.rx = 0.06 + 0.04 * breath + 0.1 * Math.sin(2 * w - 0.7) * run;
        p.tail.rz = 0.45 * Math.sin(s.time * 3 + 2 * w * run);
        if (s.windup > 0) {
          const low = 1 - (1 - Math.min(1, s.windup * 2)) ** 3;
          p.whole.z = -0.45 * low; p.whole.rx = 0.2 * low; p.whole.y = 0.18 * low; p.whole.rz = 0; p.whole.squash(1 - 0.12 * low);
          p.head.rx = 0.4 * low; p.head.z = -0.1 * low;
          p.legFR.rx = (-0.55 + 0.7 * Math.sin(s.time * 22)) * low; p.legFL.rx = -0.45 * low; p.legBR.rx = p.legBL.rx = 0.3 * low;
          p.legFR.rz = p.legBR.rz = -0.35 * low; p.legFL.rz = p.legBL.rz = 0.35 * low; // on broad legs
          p.tail.rx = -0.6 * low; p.tail.rz = 0.3 * Math.sin(s.time * 30);
        } else if (s.charging) {
          trot(s.time * 25, 1);
          p.whole.y = 0.14 + 0.1 * Math.abs(Math.sin(s.time * 25)); p.whole.rx = 0.12; p.whole.squash(0.92);
          p.head.rx = 0.34; p.head.z = 0.1; p.tail.rx = -0.9; p.tail.rz = 0;
        } else if (s.touch) { // tosses his head. He only stomps when a wave starts
          const k = 1 - s.attack;
          p.head.rx = keyed(k, [0, 0.1], [0.3, 0.45], [0.6, -0.5], [1, 0]); p.head.z = 0.12 * s.attack; p.whole.rx = keyed(k, [0, 0], [0.3, 0.1], [0.6, -0.08], [1, 0]);
        } else {
          const k = 1 - s.attack, down = s.attack > 0;
          const up = down ? keyed(k, [0, 0.75], [0.3, -0.12], [1, 0]) : 0.75 * s.soon * s.soon;
          if (up !== 0) {
            const reared = Math.max(0, up);
            p.whole.rx = -0.5 * up; p.whole.y = 0.48 * reared; p.head.rx = -0.25 * up; p.body.rz = 0;
            p.legFR.rx = -1.1 * reared; p.legFL.rx = -0.8 * reared; p.legBR.rx = p.legBL.rx = 0.5 * reared;
            if (down) p.whole.squash(keyed(k, [0, 1.05], [0.3, 0.8], [0.6, 1.04], [1, 1]));
            if (up < 0) p.whole.y = -up;
          }
        }
        p.whole.sy *= 1 - 0.05 * s.hurt; p.head.rx -= 0.15 * s.hurt; p.head.rz = 0.1 * s.hurt;
      },
    },
  });
}
