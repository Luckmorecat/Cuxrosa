"use strict";

/* Models of pickups and projectiles, and shapes for effects. White ones are coloured when they are drawn. */

defineModel("gem", (mb) => {
  mb.style({ gloss: 1 });
  mb.addOcta(0, 0, 0, 0.32, 0.46, 0.32, "#ffffff");
});

defineModel("heart", (mb) => {
  mb.style({ gloss: 0.8 });
  mb.addBall(0.14, 0.1, 0, 0.19, 0.19, 0.16, "#ef4444", 8, 6);
  mb.addBall(-0.14, 0.1, 0, 0.19, 0.19, 0.16, "#ef4444", 8, 6);
  mb.addTurned(0, -0.08, 0, [[0, -0.28], [0.29, 0.1], [0, 0.16]], 8, "#ef4444");
});

defineModel("powerup", (mb) => {
  mb.style({ gloss: 1 });
  mb.addOcta(0, 0, 0, 0.42, 0.55, 0.42, "#38bdf8");
  mb.addTurned(0, 0, 0, [[0.6, -0.06], [0.8, 0], [0.6, 0.06], [0.6, -0.06]], 12, "#fde047");
});

// Fireballs, embers and falling meteors
defineModel("orb", (mb) => {
  mb.addBall(0, 0, 0, 0.4, 0.4, 0.4, "#ffffff", 8, 6);
});

defineModel("arrow", (mb) => {
  mb.addPrism(0, 0, 0, 0.06, 0.06, 1.5, 5, "#f8fafc", Math.PI / 2);
  mb.addPyramid(0, 0, 0.9, 0.18, 0.44, 4, "#ef4444", Math.PI / 2);
  mb.addBox(0, 0, -0.66, 0.34, 0.05, 0.3, "#fca5a5");
});

// Crown marker for Elite foes
defineModel("crown", (mb) => {
  mb.style({ gloss: 0.8 });
  mb.addPrism(0, 0, 0, 0.32, 0.36, 0.2, 10, "#facc15");
  for (let i = 0; i < 5; i++) mb.addPyramid(Math.sin(i * 1.2566) * 0.29, 0.22, Math.cos(i * 1.2566) * 0.29, 0.11, 0.34, 4, "#fde047");
});

// Sparks and splinters
defineModel("cube", (mb) => {
  mb.style({ round: 0 });
  mb.addBox(0, 0, 0, 1, 1, 1, "#ffffff");
});

/* For effects, see render/fx.js: there, glow is how far a corner has faded out. */

// A column of light
defineModel("beam", (mb) => {
  const sides = 12, corner = (i, y) => { const a = i / sides * Math.PI * 2; return [Math.sin(a), y, Math.cos(a)]; };
  mb.style({ glow: (x, y) => y ** 0.6 });
  for (let level = 0; level < 5; level++) {
    const low = level * level / 25, high = (level + 1) ** 2 / 25;
    for (let i = 0; i < sides; i++) mb.addQuad(corner(i, low), corner(i + 1, low), corner(i + 1, high), corner(i, high), "#ffffff");
  }
});

defineModel("dome", (mb) => {
  mb.addBall(0, 0, 0, 1, 1, 1, "#ffffff", 20, 14);
});
