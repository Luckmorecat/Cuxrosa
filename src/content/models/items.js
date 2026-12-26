"use strict";

/* Models of pickups, projectiles and plain shapes for effects. White ones are coloured when they are drawn. */

defineModel("gem", (mb) => {
  mb.addOcta(0, 0, 0, 0.32, 0.46, 0.32, "#ffffff");
});

defineModel("heart", (mb) => {
  mb.addBox(0, 0, 0, 0.35, 0.35, 0.35, "#ef4444", 0, 0, Math.PI/4);
});

defineModel("powerup", (mb) => {
  mb.addOcta(0, 0, 0, 0.55, 0.55, 0.55, "#38bdf8");
  mb.addRing(0, 0, 0, 0.62, 0.82, 8, "#fde047");
});

// Fireballs, embers and falling meteors
defineModel("orb", (mb) => {
  mb.addOcta(0, 0, 0, 0.42, 0.42, 0.42, "#ffffff");
});

defineModel("arrow", (mb) => {
  mb.addPrism(0, 0, 0, 0.08, 0.08, 1.6, 4, "#f8fafc", Math.PI/2, 0, 0);
  mb.addPyramid(0, 0, 0.9, 0.16, 0.38, 4, "#ef4444", Math.PI/2, 0, 0);
});

// Crown marker for Elite foes
defineModel("crown", (mb) => {
  mb.addRing(0, 0, 0, 0.35, 0.5, 6, "#facc15");
  mb.addPyramid(0, 0.28, 0, 0.25, 0.45, 4, "#fde047");
});

defineModel("shadowDisc", (mb) => {
  mb.addDisc(0, 0, 0, 1, 10, "#0f172a");
});

defineModel("ring", (mb) => {
  mb.addRing(0, 0, 0, 0.84, 1.0, 20, "#ffffff");
});

defineModel("disc", (mb) => {
  mb.addDisc(0, 0, 0, 1.0, 16, "#ffffff");
});

defineModel("cube", (mb) => {
  mb.addBox(0, 0, 0, 1, 1, 1, "#ffffff");
});

defineModel("beam", (mb) => {
  mb.addPrism(0, 0.5, 0, 1, 1, 1, 8, "#ffffff");
});

defineModel("dome", (mb) => {
  mb.addOcta(0, 0, 0, 1, 1, 1, "#38bdf8");
});
