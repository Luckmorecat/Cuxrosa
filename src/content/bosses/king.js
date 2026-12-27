"use strict";

{
  const HAMMER_CHARGE = { windup: 0.78, len: 26, width: 4.5, drag: 0.8, speed: 26, time: 0.72, rest: 1.6 };
  const OBSIDIAN = "#4a3f80", SHARD = "#6d5fb5", SHARD_TIP = "#a898ee", DEEP = "#2d2558", GOLD = "#ffc52e", MOLTEN = "#ff7a1a", HOT = "#ffd75a", RUBY = "#ff2f55";

  // Three phases, each faster and denser: hammer slam, charge, ember spiral with meteors.
  defineBoss({
    id: "king", role: "main", name: "The Obsidian King", shortName: "Obsidian King", pin: "KING", mesh: "mainBoss",
    hp: 4800, dmg: 28, speed: 6.4, radius: 2.5, xp: 500, gold: 300,
    scale: 1.28, color: [0.96, 0.52, 0.12], waddle: 0, contactHeight: 4.2, harmless: 1, knockback: 1, firstAttack: 1.8,
    phases: [{ below: 0.66, mark: 0.6666, altars: 2 }, { below: 0.33, mark: 0.3333, altars: 3 }],
    shield: { y: 4, r: 5.7, h: 5.5 },
    escort: { foe: "goblin", max: 8, every: 3.2 },

    update(e, dt, aim) {
      face(e, aim);
      if (holdStill(e, dt)) {
        // The last shield rains meteors while the player captures the altars
        if (e.shielded && e.phase === 3 && e.stateTimer > 2.0) {
          e.stateTimer = 0;
          meteors(1, { spread: 10, r: 4.0, life: 1.35, dmg: 20 });
        }
        return;
      }

      const phase = e.phase;
      const boost = phase === 3 ? 1.45 : phase === 2 ? 1.22 : 1.0;
      const charge = runCharge(e, dt, HAMMER_CHARGE, boost);
      if (charge === "done") {
        shockwave(e, { r: 2.5, maxR: 28, speed: 15 * boost, dmg: 26, life: 1.9 });
        shakeAmt = Math.max(shakeAmt, 0.65);
      }
      if (charge) return;

      chase(e, dt, aim, 4, boost);
      e.atkCd -= dt;
      if (e.atkCd > 0) return;
      e.atkStep++;
      e.atkCd = phase === 3 ? 1.9 : phase === 2 ? 2.3 : 2.8;
      const mode = e.atkStep % 3;
      if (mode === 0) {
        // Hammer slam, one more wave per phase
        for (let w = 0; w < phase; w++) {
          shockwave(e, { r: 2.0 + w * 0.1, maxR: 34, speed: 13 + w * 3.5, dmg: 24, life: 2.6, delay: w * 0.48 });
        }
        shakeAmt = Math.max(shakeAmt, 0.55);
      } else if (mode === 1) {
        startCharge(e, aim, HAMMER_CHARGE, phase === 3 ? 0.62 : 0.78, boost);
      } else {
        const orbs = phase === 1 ? 6 : phase === 2 ? 10 : 12;
        shootRing(e, e.bob, orbs, { kind: "ember", from: 2.4, speed: 14, dmg: 20, life: 3.0, r: 0.75 });
        meteors(phase + 1, { spread: 14, r: 4.5, life: 1.25, dmg: 25 });
      }
    },

    model: { // violet stone with flat faces. Never black, so that his own shape stays visible
      parts: {
        body: {
          at: [0, 1.55, 0],
          build(mb) {
            mb.style({ crease: 0, round: 0.55, gloss: 0.25 });
            mb.addBox(0, 0.28, 0, 1.6, 0.9, 1.2, DEEP, 0, 0, 0, [1.1, 1.05]);
            mb.addBox(0, 1.55, 0, 2.2, 2.05, 1.66, OBSIDIAN, 0.05, 0, 0, [1.28, 1.05]);
            mb.shade(-0.2, 2.2, 0.22);
            // His molten heart in a dark hole, with cracks around it
            mb.style({});
            mb.addPatch(0, 1.55, 0.86, [[0.62, 0.06], [0.46, 0.46], [0.08, 0.64], [-0.4, 0.5], [-0.64, 0.1], [-0.48, -0.42], [-0.04, -0.62], [0.44, -0.46]], "#1f1238", 0, 0, 0, 0.03);
            mb.style({ glow: 1 });
            for (const [x, y, turn, long] of [[0.46, 0.42, -0.9, 0.62], [-0.56, 0.24, 1.2, 0.56], [-0.3, -0.5, 2.7, 0.6], [0.46, -0.42, -2.2, 0.56], [0, 0.62, 0.1, 0.42]]) {
              mb.addPatch(x, 1.55 + y, 0.885 + y * 0.04, [[-0.09, 0], [0.09, 0], [0.05, long * 0.5], [-0.03, long]], MOLTEN, 0, 0, turn);
            }
            mb.addStone(0, 1.55, 0.8, 0.52, 0.58, 0.36, MOLTEN, 3, MOLTEN, 0.06);
            mb.addOval(0.06, 1.68, 1.12, 0.17, 0.2, HOT, 0, 0, 0, 0.02, 6);
            mb.style({ line: 0.8, gloss: 0.3, round: 0 });
            mb.addBox(0, 0.52, 0, 1.92, 0.3, 1.42, GOLD); // belt
            mb.addBox(0, 0.5, 0.74, 0.54, 0.5, 0.16, RUBY);
          },
        },
        head: {
          on: "body", at: [0, 2.46, 0.34],
          build(mb) {
            const STONE = { crease: 0, round: 0.5, gloss: 0.25 };
            mb.style(STONE);
            mb.addBox(0, 0.62, 0, 1.36, 1.1, 1.16, OBSIDIAN, 0, 0, 0, 0.94);
            mb.addBox(0, 0.28, 0.16, 1.24, 0.44, 1.16, DEEP);
            mb.style({ crease: 0, gloss: 0.5 });
            for (const [x, long] of [[-0.4, 0.55], [0, 0.85], [0.4, 0.55]]) mb.addTube([[x, 0.26, 0.62], [x * 0.9, 0.12 - long, 0.86]], [0.25, 0], 4, SHARD, SHARD_TIP, 1, true); // beard
            for (const side of [-1, 1]) {
              mb.style({});
              mb.addOval(side * 0.34, 0.72, 0.585, 0.32, 0.22, "#160c2b", 0, side * 0.12, side * 0.3, 0.02, 8);
              mb.style({ glow: 1 });
              mb.addOval(side * 0.33, 0.71, 0.615, 0.24, 0.15, "#ff4a2a", 0, side * 0.12, side * 0.3, 0.03, 8);
              mb.addOval(side * 0.27, 0.71, 0.655, 0.09, 0.09, HOT, 0, side * 0.12, 0, 0.01, 5);
              mb.style({ crease: 0, round: 0 });
              mb.addBox(side * 0.34, 0.99, 0.56, 0.68, 0.2, 0.3, SHARD, 0, side * 0.12, side * 0.34); // brows
              mb.style({ gloss: 0.4 });
              mb.addTube([[side * 0.56, 0.98, 0], [side * 1.1, 1.14, -0.02], [side * 1.36, 1.62, 0.04], [side * 1.18, 2.08, 0.14]], [0.26, 0.24, 0.17, 0], 6, "#e08a1e", "#fff0c4");
            }
            // The crown, with its highest point in front
            mb.style({ line: 0.9, gloss: 0.8 });
            mb.addTurned(0, 1.1, 0, [[0.74, 0], [0.8, 0.04], [0.86, 0.36], [0.72, 0.36], [0, 0.3]], 8, GOLD, 0, 0, 0, 0.88);
            for (let i = 0; i < 6; i++) {
              const a = Math.PI / 2 + i / 6 * Math.PI * 2, x = Math.cos(a), z = Math.sin(a) * 0.88, high = i === 0 ? 0.9 : 0.6;
              mb.addTube([[x * 0.76, 1.36, z * 0.76], [x * 0.96, 1.4 + high, z * 0.96]], [0.27, 0], 4, GOLD, "#fff0a0");
            }
            mb.style({ line: 0.9, glow: 0.5 });
            mb.addBall(0, 1.34, 0.76, 0.15, 0.17, 0.1, RUBY, 6, 4);
          },
        },
        stars: { // before his eyes, when he is stunned
          on: "head", at: [0, 2.1, 0],
          build(mb) {
            mb.style({ glow: 0.8 });
            for (let i = 0; i < 3; i++) {
              const a = i / 3 * Math.PI * 2, x = Math.sin(a) * 1.5, z = Math.cos(a) * 1.5;
              for (const [w, h, d] of [[0.6, 0.18, 0.18], [0.18, 0.6, 0.18], [0.18, 0.18, 0.6]]) mb.addOcta(x, 0, z, w, h, d, HOT);
            }
          },
        },
        armR: {
          on: "body", at: [-1.62, 2.1, 0],
          build(mb) {
            mb.style({ crease: 0, round: 0.5, gloss: 0.25 });
            mb.addTube([[-0.16, -0.2, 0], [-0.36, -1.35, 0]], [0.44, 0.4], 6, DEEP);
            mb.addBall(-0.14, 0.1, 0, 0.92, 0.8, 0.9, OBSIDIAN, 8, 5, 0, 0, 0.25, 0.2);
            mb.addBox(-0.42, -1.75, 0, 1.16, 1.2, 1.2, OBSIDIAN, 0, 0, -0.08, 0.86); // fist
            mb.style({ crease: 0, gloss: 0.5 });
            mb.addTube([[-0.1, 0.62, 0], [-0.34, 1.72, 0]], [0.34, 0], 4, SHARD, SHARD_TIP);
            mb.addTube([[-0.62, 0.46, 0], [-1.18, 1.2, 0]], [0.28, 0], 4, SHARD, SHARD_TIP);
            mb.style({ line: 0.8, gloss: 0.8 });
            mb.addTurned(-0.18, -0.02, 0, [[0.84, -0.26], [1.02, -0.22], [0.98, 0.06], [0.84, 0.08]], 8, GOLD, 0, 0, 0.25, 0.96);
          },
        },
        armL: { on: "body", at: [1.62, 2.1, 0], same: "armR", turned: true },
        hammer: {
          on: "armR", at: [-0.44, -1.8, 0], free: true,
          build(mb) {
            mb.addTube([[0, -1, 0], [0, 2.5, 0]], [0.15, 0.17], 6, "#6b3f2a");
            mb.style({ gloss: 0.8 });
            mb.addBall(0, -1.05, 0, 0.26, 0.24, 0.26, GOLD, 5, 3);
            mb.style({ crease: 0, round: 0.4, gloss: 0.5 });
            mb.addBox(0, 3, 0, 1.36, 1.36, 2.3, SHARD);
            mb.style({ line: 0.8, gloss: 0.8, round: 0 });
            for (const z of [-0.72, 0.72]) mb.addBox(0, 3, z, 1.5, 1.5, 0.3, GOLD);
            mb.style({ glow: 1 });
            mb.addPatch(0, 3, 1.16, starOutline(4, 0.48, 0.42), MOLTEN);
            mb.addPatch(0, 3, -1.16, starOutline(4, 0.48, 0.42), MOLTEN, 0, Math.PI);
          },
        },
        legR: {
          at: [-0.72, 1.55, 0],
          build(mb) {
            mb.style({ crease: 0, round: 0.45, gloss: 0.25 });
            mb.addBox(0, -0.62, 0, 1, 1.3, 1.06, OBSIDIAN, 0, 0, 0, 0.92);
            mb.addBox(0, -1.24, 0.14, 1.24, 0.56, 1.42, DEEP, 0, 0, 0, [0.82, 0.78]);
            mb.style({ line: 0.7, gloss: 0.8, round: 0 });
            mb.addBox(0, -0.9, 0.02, 1.12, 0.18, 1.18, GOLD);
          },
        },
        legL: { at: [0.72, 1.55, 0], same: "legR" },
      },

      /* Heavy steps, the hammer on his shoulder. What he will do next is known beforehand (atkStep counts his attacks), so he
         announces it: the hammer goes up before a slam, and his arms spread before he throws embers. */
      pose(p, s) {
        const t = s.time, breath = Math.sin(t * 1.4), run = Math.min(1, s.speed), w = s.phase * 0.85, step = Math.sin(w) * run;
        p.whole.y = 0.24 * Math.abs(step); p.whole.rz = 0.07 * step;
        p.legR.rx = 0.5 * step; p.legR.y = 0.12 * Math.max(0, Math.cos(w)) * run;
        p.legL.rx = -0.5 * step; p.legL.y = 0.12 * Math.max(0, -Math.cos(w)) * run;
        p.body.rx = 0.05 + 0.07 * run; p.body.ry = 0.12 * step; p.body.sy = 1 + 0.01 * breath;
        p.head.rx = 0.03 * breath - 0.08 * run; p.head.ry = -0.1 * step;
        p.armR.rx = -0.55; p.armR.rz = -0.24; p.hammer.rx = 0.1 - 0.4 * run; p.hammer.rz = 0.4;
        p.armL.rx = -0.12 + 0.45 * step; p.armL.rz = 0.22 + 0.02 * breath;

        const slam = (up, down) => { // both 0 to 1: the hammer behind his head, the hammer in the ground
          p.whole.rx = -0.16 * up + 0.14 * down; p.whole.rz = 0; p.whole.squash(1 + 0.07 * up - 0.12 * down); p.whole.y = 0.1 * up + 0.06 * down;
          p.body.rx = -0.12 * up + 0.38 * down; p.body.ry = 0; p.head.rx = -0.15 * down;
          p.armR.rx = p.armL.rx = -2.6 * up - down; p.armR.rz = 0.2; p.armL.rz = -0.35;
          p.hammer.rx = -0.75 * up + 1.68 * down; p.hammer.rz = 0;
        };
        p.stars.hidden = !s.stunned;
        if (s.shielded) { // floats with open arms: this is no attack
          p.whole.y = 0.55 + 0.12 * breath; p.whole.rz = 0;
          p.body.rx = -0.1; p.body.ry = 0; p.head.rx = -0.12;
          p.legR.rx = 0.25; p.legR.rz = -0.06; p.legL.rx = 0.1; p.legL.rz = 0.06;
          p.armR.rx = 0; p.armR.rz = -1.05 - 0.05 * breath; p.hammer.rx = 0.1; p.hammer.rz = -0.45; // inside of the dome
          p.armL.rx = 0; p.armL.rz = 1.05 + 0.05 * breath;
        } else if (s.stunned) { // now is the time to hit him
          const sway = Math.sin(t * 2.2);
          p.whole.rz = 0.06 * sway; p.whole.y = 0.03;
          p.body.rx = 0.42 + 0.03 * sway; p.head.rx = 0.35; p.head.rz = 0.22 * Math.sin(t * 2.2 - 0.6);
          p.armR.rx = -0.45; p.armR.rz = -0.12; p.hammer.rx = 1.77 - 0.07 * sway; p.hammer.rz = 0.3; // its head stays on the ground
          p.armL.rx = -0.45 + 0.05 * sway; p.armL.rz = 0.1;
          p.stars.ry = t * 3; p.stars.rx = -0.5; p.stars.y = 0.15 * Math.sin(t * 5);
        } else if (s.windup > 0) {
          const back = 1 - (1 - Math.min(1, s.windup * 1.7)) ** 3;
          p.whole.rx = -0.14 * back; p.whole.y = 0.12 * back; p.whole.rz = 0; p.whole.squash(1 + 0.05 * back);
          p.body.rx = 0.05; p.body.ry = -0.55 * back; p.head.ry = 0.5 * back; p.head.rx = 0.12 * back;
          p.armR.rx = lerp(-0.55, 0.9, back); p.armR.rz = lerp(-0.24, -0.75, back); p.hammer.rx = lerp(0.1, -1.25, back); p.hammer.rz = 0.45;
          p.armL.rx = -1.35 * back; p.armL.rz = 0.15; p.legR.rx = 0.35 * back; p.legL.rx = -0.2 * back; p.legR.y = p.legL.y = 0;
        } else if (s.charging) {
          const quick = Math.sin(t * 18);
          p.whole.rx = 0.3; p.whole.y = 0.22; p.whole.rz = 0; p.whole.squash(0.94);
          p.legR.rx = 0.7 * quick - 0.2; p.legL.rx = -0.7 * quick - 0.2; p.legR.y = p.legL.y = 0;
          p.body.rx = 0.05; p.body.ry = -0.3; p.head.rx = -0.35; p.head.ry = 0.3;
          p.armR.rx = 0.7; p.armR.rz = -0.7; p.hammer.rx = -1.1; p.hammer.rz = 0.5; p.armL.rx = -1.5; p.armL.rz = -0.1;
          s.memory.charged = t;
        } else {
          // The hammer only hits the ground when a wave starts, after a charge or as the third attack: one has to jump then
          const count = s.e ? s.e.atkStep : 0, attack = s.touch ? 0 : s.attack, since = t - s.memory.charged;
          const wave = since >= 0 && since < 0.4 ? 1 - since / 0.4 : count > 0 && count % 3 === 0 ? attack : 0;
          if (wave > 0) slam(0, keyed(1 - wave, [0, 1], [0.5, 0.95], [1, 0.25]));
          else if (s.touch) { // bends down and pushes the hero away with his empty fist
            const k = 1 - s.attack;
            p.body.rx = keyed(k, [0, 0], [0.25, -0.05], [0.55, 0.42], [1, 0.05]); p.body.ry = keyed(k, [0, 0], [0.25, 0.4], [0.55, -0.5], [1, 0]);
            p.head.ry = -0.6 * p.body.ry; p.whole.rz = 0;
            p.armL.rx = keyed(k, [0, -0.5], [0.25, 0.3], [0.55, -1.25], [1, -0.4]); p.armL.rz = 0.1;
          } else if (attack > 0 && count % 3 === 2) {
            p.whole.rx = 0.12 * s.attack; p.whole.y = 0.08 * s.attack; p.whole.squash(1 - 0.08 * s.attack); p.body.rx = 0.2 * s.attack;
            p.armR.rz = -0.24 - 1.5 * s.attack; p.armL.rz = 0.22 + 1.5 * s.attack; p.hammer.rz = 0.2; p.head.rx = 0.2 * s.attack;
          } else if (s.soon > 0 && (count + 1) % 3 === 0) {
            const k = s.soon;
            slam(keyed(k, [0, 0], [0.55, 1], [0.86, 1], [1, 0.35]), keyed(k, [0, 0], [0.86, 0], [1, 0.75]));
            p.hammer.rx += 0.1 * (1 - k); p.hammer.rz = 0.4 * (1 - Math.min(1, k * 3));
          } else if (s.soon > 0 && (count + 1) % 3 === 2) {
            const k = 1 - (1 - s.soon) ** 2;
            p.whole.rx = -0.12 * k; p.whole.squash(1 + 0.05 * k); p.body.rx = -0.12 * k; p.head.rx = -0.25 * k;
            p.armR.rx = lerp(-0.55, 0, k); p.armR.rz = lerp(-0.24, -1.25, k); p.hammer.rx = -0.1; p.hammer.rz = lerp(0.4, 0.15, k);
            p.armL.rx *= 1 - k; p.armL.rz = lerp(0.22, 1.25, k);
          }
        }
        p.whole.sy *= 1 - 0.03 * s.hurt; p.head.rx -= 0.12 * s.hurt;
      },
    },
  });
}
