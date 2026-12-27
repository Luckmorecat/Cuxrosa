"use strict";

{
  const STEEL = "#cbd8ea", STEEL_DARK = "#93a6c4", TUNIC = "#2f6df6", TROUSERS = "#2a3a78", GOLD = "#ffc52e", RED = "#f0353f", RED_DARK = "#b91f38";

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
          at: [0, 0.5, 0],
          build(mb) {
            mb.addTurned(0, 0, 0, [[0, -0.06], [0.47, -0.06], [0.48, 0.03], [0.41, 0.2], [0.42, 0.42], [0.3, 0.6]], 10, TUNIC, 0, 0, 0, 0.82);
            mb.style({ line: 0.7, gloss: 0.8 });
            mb.addTurned(0, 0, 0, [[0.4, 0.11], [0.46, 0.14], [0.46, 0.25], [0.4, 0.28]], 10, GOLD, 0, 0, 0, 0.84); // belt
            mb.shade(-0.06, 0.5, 0.18);
          },
        },
        head: { // a bucket helmet. From behind it is all that one sees of him, so it has a gold ring and a crest
          on: "body", at: [0, 0.56, 0],
          build(mb) {
            mb.style({ gloss: 1 });
            mb.addTurned(0, 0, 0, [[0, 0], [0.4, 0], [0.52, 0.09], [0.57, 0.34], [0.55, 0.62], [0.42, 0.88], [0, 1.04]], 10, STEEL, 0, 0, 0, 0.96);
            mb.shade(0, 0.5, 0.22);
            mb.style({});
            mb.addBall(0, 0.36, 0.13, 0.49, 0.27, 0.475, "#171030", 10, 5, 0, 0, 0, 0.12); // the dark behind the visor
            mb.style({ line: 0.7, gloss: 0.8 });
            mb.addTurned(0, 0, 0, [[0.5, 0.62], [0.61, 0.64], [0.6, 0.73], [0.45, 0.78]], 10, GOLD, 0, 0, 0, 0.97);
            mb.addTube([[0, 0.6, 0.6], [0, 0.9, 0.47], [0, 1.06, 0.1]], [0.12, 0.1, 0.08], 4, GOLD, GOLD, 1, true);
            for (const side of [-1, 1]) {
              mb.addEye(side * 0.19, 0.375, 0.585, 0.135, { white: "#fdf6dc", pupil: "#1f5fe8", socket: false, tall: 1.35, size: 0.52, look: [-side * 0.16, 0], glow: 0.9 }, 0, side * 0.34);
              mb.style({ line: 0.6, gloss: 0.6 });
              mb.addBox(side * 0.18, 0.565, 0.565, 0.36, 0.125, 0.15, STEEL_DARK, 0, side * 0.34, side * 0.24); // half closed lids: he means it
            }
          },
        },
        plume: {
          on: "head", at: [0, 1.02, -0.02], loose: 0.45,
          build(mb) {
            mb.addTube([[0, -0.06, 0.04], [0, 0.17, 0.05], [0, 0.38, -0.1], [0, 0.44, -0.4], [0, 0.26, -0.7], [0, 0.02, -0.84]], [0.07, 0.17, 0.24, 0.25, 0.18, 0], 6, RED, RED_DARK, 0.8);
          },
        },
        cape: {
          on: "body", at: [0, 0.54, -0.26], loose: 0.6,
          build(mb) {
            const folds = (side) => Math.cos(side * 9.4); // three of them, side: -1 to 1
            mb.addSheet(6, 2, (u, v) => {
              const side = 1 - u * 2, down = 1 - v;
              return [
                side * (0.42 + 0.3 * down),
                0.06 - down * (0.98 + 0.06 * folds(side)),
                -0.1 - 0.26 * down ** 1.3 + 0.17 * side * side * (1 - 0.3 * down) - 0.07 * down * folds(side),
              ];
            }, 0.07, RED, RED_DARK);
            mb.shade(-1, -0.5, 0.15);
            mb.style({ glow: 0.6 }); // in the shade gold would look olive
            mb.addPatch(0, -0.42, -0.27, starOutline(5, 0.25), GOLD, 0.24, Math.PI, 0, 0.03);
          },
        },
        armR: {
          on: "body", at: [-0.47, 0.44, 0],
          build(mb) {
            mb.addTube([[0, 0, 0], [-0.12, -0.32, 0]], [0.14, 0.14], 6, TUNIC);
            mb.style({ gloss: 1 });
            mb.addBall(-0.03, 0.04, 0, 0.27, 0.22, 0.28, STEEL, 8, 4);
            mb.style({ gloss: 0.6 });
            mb.addBall(-0.14, -0.4, 0, 0.21, 0.2, 0.22, STEEL_DARK, 7, 4, 0, 0, 0, 0.15);
          },
        },
        armL: { on: "body", at: [0.47, 0.44, 0], same: "armR", turned: true },
        sword: { // as wide as his arm
          on: "armR", at: [-0.14, -0.4, 0], free: true,
          build(mb) {
            mb.addTube([[0, -0.24, 0], [0, 0.18, 0]], [0.07, 0.07], 5, "#7a4320");
            mb.style({ gloss: 0.8 });
            mb.addBall(0, -0.27, 0, 0.11, 0.11, 0.11, GOLD, 6, 3);
            mb.style({ gloss: 0.8, round: 0.7 });
            mb.addBox(0, 0.2, 0, 0.6, 0.14, 0.18, GOLD);
            mb.style({ gloss: 1 });
            mb.addPlate(0, 0.86, 0, [[-0.14, -0.62], [0.14, -0.62], [0.22, 0.36], [0, 0.72], [-0.22, 0.36]], 0.13, 0.11, "#ffffff", "#b5c8e4");
          },
        },
        shield: { // its front is at +X
          on: "armL", at: [0.32, -0.3, 0],
          build(mb) {
            mb.style({ gloss: 0.6 });
            mb.addPlate(0, 0, 0, [[-0.42, 0.34], [-0.4, -0.12], [0, -0.58], [0.4, -0.12], [0.42, 0.34], [0, 0.46]], 0.15, 0.12, "#38a8ff", GOLD, 0, Math.PI / 2);
            mb.addPatch(0.08, 0, 0, starOutline(5, 0.25), "#ffffff", 0, Math.PI / 2, 0, 0.01);
          },
        },
        legR: {
          at: [-0.23, 0.5, 0],
          build(mb) {
            mb.addTube([[0, 0.02, 0], [0, -0.26, 0]], [0.17, 0.16], 6, TROUSERS);
            mb.style({ gloss: 0.6, round: 0.7 });
            mb.addBox(0, -0.35, 0.07, 0.4, 0.3, 0.58, STEEL_DARK, 0, 0, 0, [0.86, 0.8]);
          },
        },
        legL: { at: [0.23, 0.5, 0], same: "legR" },
      },

      pose(p, s) {
        const t = s.time, breath = Math.sin(t * 2.4), w = s.phase, run = Math.min(1, s.speed * 1.15), step = Math.sin(w) * run, still = 1 - run;
        // Legs, and what the body does with them. From behind the cape hides much, so everything swings far
        p.legR.rx = 1.1 * step; p.legR.y = 0.1 * Math.max(0, Math.cos(w)) * run;
        p.legL.rx = -1.1 * step; p.legL.y = 0.1 * Math.max(0, -Math.cos(w)) * run;
        p.whole.y = 0.24 * Math.abs(step) + 0.08 * Math.abs(s.turn) * run; p.whole.rz = 0.09 * step - 0.2 * s.turn * run; // leans into a turn
        p.body.rx = 0.2 * run; p.body.ry = 0.28 * step; p.body.sy = 1 + 0.015 * breath * still;
        p.head.rx = -0.14 * run + 0.03 * breath * still; p.head.ry = -0.24 * step + 0.3 * s.turn; p.head.rz = 0.04 * step;
        // Plume and cape come a little later
        p.plume.rx = (-0.22 + 0.16 * Math.sin(2 * w - 0.5)) * run + 0.1 * Math.sin(t * 2.4 - 0.8) * still; p.plume.rz = 0.4 * s.turn;
        p.cape.rx = (1 + 0.22 * Math.sin(2 * w - 0.3)) * run + (0.1 + 0.05 * Math.sin(t * 2.4 - 0.6)) * still; p.cape.rz = 0.24 * Math.sin(w - 0.8) * run + 0.35 * s.turn;
        // The sword low and out to the side, the shield in front of him
        p.armR.rx = lerp(-0.35 + 0.05 * breath, 0.3 + 0.7 * Math.sin(w), run); p.armR.rz = -0.5;
        p.sword.rx = lerp(0.45 + 0.04 * breath, -0.45, run); p.sword.rz = lerp(0.55, 0.75, run);
        p.armL.rx = lerp(-0.3 - 0.04 * breath, -0.55 + 0.3 * Math.sin(w), run); p.armL.rz = 0.3; p.armL.ry = -0.33;

        if (s.sliding) {
          p.whole.rx = -0.42; p.whole.y = 0.08; p.whole.rz = -0.15 * s.turn;
          p.legR.rx = -1.15; p.legL.rx = -0.65; p.legR.y = p.legL.y = 0;
          p.body.rx = 0.25; p.body.ry = 0; p.head.rx = 0.22;
          p.cape.rx = 1.05 + 0.1 * Math.sin(t * 20); p.plume.rx = -0.45;
          p.armR.rx = 0.9; p.armR.rz = -0.7; p.sword.rx = -1.25; p.sword.rz = 0.35;
          p.armL.rx = -1.05; p.armL.rz = 0.15; p.armL.ry = -0.7;
        } else if (s.airborne) {
          p.whole.y = 0; p.whole.squash(s.rising ? 1.12 : 1); p.whole.rz = 0;
          p.legR.rx = s.rising ? -0.85 : -0.35; p.legL.rx = s.rising ? 0.45 : 0.25; p.legR.y = s.rising ? 0.14 : 0; p.legL.y = 0;
          p.body.rx = s.rising ? 0.05 : 0.1; p.head.rx = s.rising ? -0.18 : 0.22;
          // Up: everything hangs behind. Down: the cape flies up like a parachute
          p.cape.rx = s.rising ? 0.05 : 1.75 + 0.1 * Math.sin(t * 14); p.plume.rx = s.rising ? 0.3 : -0.55;
          p.armR.rx = s.rising ? -0.6 : 0; p.armR.rz = s.rising ? -1.5 : -1.9; p.sword.rx = s.rising ? 0.1 : -0.2; p.sword.rz = s.rising ? 0.45 : 0.9;
          p.armL.rx = s.rising ? -0.4 : 0; p.armL.rz = s.rising ? 0.9 : 1.8; p.armL.ry = 0;
          if (s.flip > 0) { // a somersault around his middle
            const turn = (1 - s.flip) * 2 * Math.PI, middle = 1.15;
            p.whole.rx = turn; p.whole.y = middle - middle * Math.cos(turn); p.whole.z = -middle * Math.sin(turn);
            p.legR.rx = p.legL.rx = -1.2; p.armR.rz = -0.8; p.armL.rz = 0.8; p.cape.rx = 0.7;
          }
        } else if (s.landed > 0) {
          const k = 1 - s.landed;
          p.whole.squash(keyed(k, [0, 0.76], [0.45, 1.06], [1, 1]));
          p.legR.rz = -0.25 * s.landed; p.legL.rz = 0.25 * s.landed;
          p.cape.rx = lerp(p.cape.rx, 1.2, s.landed); p.head.rx += 0.25 * s.landed;
          p.armR.rz = lerp(p.armR.rz, -0.9, s.landed); p.armL.rz = lerp(p.armL.rz, 0.9, s.landed);
        }

        if (s.attack > 0) { // it hits at once, so the blade is on its way already. The legs run on
          const k = 1 - s.attack, over = keyed(k, [0, -1.5], [0.45, 1.35], [0.62, 1.5], [1, 0.4]), up = keyed(k, [0, 1.35], [0.45, 1.55], [0.62, 1.55], [1, 0.6]);
          const aim = clamp(s.aim, -1.9, 1.9) * Math.min(1, s.attack * 3);
          p.whole.squash(keyed(k, [0, 1.06], [0.3, 0.92], [1, 1]));
          p.body.ry = aim + over * 0.55; p.body.rx = 0.16; p.head.ry = -over * 0.4;
          p.cape.rz = -over * 0.22; p.plume.rz = -over * 0.25;
          p.armR.rx = -1.25 * up; p.armR.ry = over * 0.4; p.armR.rz = -0.5 + 0.25 * over;
          p.sword.rx = up; p.sword.ry = aim + over; p.sword.rz = 0; p.sword.sx = p.sword.sy = p.sword.sz = 1.12;
          p.armL.rx = 0.35; p.armL.rz = 0.55;
        }
        if (s.hurt > 0 && !s.sliding) {
          p.whole.squash(1 - 0.14 * s.hurt); p.whole.rx -= 0.22 * s.hurt; p.cape.rx += 0.4 * s.hurt;
          p.head.rx = -0.35 * s.hurt; p.head.rz = 0.2 * s.hurt; p.plume.rx = 0.4;
          p.armR.rz = -1.3; p.sword.rx = -0.2; p.sword.rz = 1.1; p.armL.rz = 1.2;
        }
        if (s.fallen > 0) { // on his back with one bounce, all fours stretched out. The plume sinks last
          const k = s.fallen, down = keyed(k, [0, 0], [0.45, 1], [0.62, 0.9], [0.8, 1]);
          p.whole.squash(1); p.whole.rx = -1.42 * down; p.whole.rz = 0;
          p.whole.y = keyed(k, [0, 0], [0.25, 0.7], [0.45, 0.5], [0.62, 0.68], [0.8, 0.5]); p.whole.z = 0.9 * down;
          p.body.rx = p.body.ry = 0; p.head.rx = -0.1; p.head.ry = 0.3 * down; p.head.rz = 0.25 * down;
          p.plume.rx = keyed(k, [0, 0.5], [0.6, 0.6], [1, -0.2]); p.cape.rx = 0.05; p.cape.rz = 0;
          p.legR.rx = keyed(k, [0, 0], [0.45, -1.1], [1, -0.35]); p.legR.rz = -0.35 * down; p.legR.y = 0;
          p.legL.rx = keyed(k, [0, 0], [0.45, -0.8], [1, -0.1]); p.legL.rz = 0.35 * down; p.legL.y = 0;
          p.armR.rx = p.armR.ry = 0; p.armR.rz = -1.5 * down; p.armL.rx = p.armL.ry = 0; p.armL.rz = 1.5 * down;
          p.sword.rx = p.sword.ry = 0; p.sword.rz = 1.2; p.sword.sx = p.sword.sy = p.sword.sz = 1;
        }
      },
    },
  });
}
