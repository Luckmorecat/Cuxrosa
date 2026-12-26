"use strict";

// Fast emerald chaser: runs straight at the player.
defineFoe({
  id: "goblin", name: "Goblin Bonker",
  hp: 32, dmg: 9, speed: 8.4, radius: 0.72, xp: 10, gold: 4,
  scale: 0.92, height: 2, color: [0.15, 0.85, 0.35],

  update(e, dt, aim) {
    chase(e, dt, aim, 6);
    face(e, aim);
  },

  model(mb) {
    mb.addBox(-0.18, 0.25, 0, 0.2, 0.5, 0.2, "#15803d");
    mb.addBox( 0.18, 0.25, 0, 0.2, 0.5, 0.2, "#15803d");
    mb.addBox(0, 0.72, 0, 0.62, 0.56, 0.46, "#16a34a");
    mb.addBox(0, 0.52, 0, 0.66, 0.18, 0.5, "#78350f"); // loincloth
    mb.addBox(0, 1.24, 0.05, 0.58, 0.48, 0.52, "#22c55e"); // head
    mb.addPyramid(-0.46, 1.28, 0.02, 0.14, 0.42, 4, "#22c55e", 0, 0, 1.2); // ear L
    mb.addPyramid( 0.46, 1.28, 0.02, 0.14, 0.42, 4, "#22c55e", 0, 0, -1.2); // ear R
    mb.addBox(-0.14, 1.28, 0.30, 0.12, 0.10, 0.08, "#facc15"); // eye L
    mb.addBox( 0.14, 1.28, 0.30, 0.12, 0.10, 0.08, "#facc15"); // eye R
    mb.addPrism(0.46, 0.96, 0.42, 0.09, 0.16, 0.85, 5, "#92400e", 0.9, 0, 0); // club
  },
});
