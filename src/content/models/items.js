"use strict";

/* Models of pickups and projectiles. White ones are coloured when they are drawn. */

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
