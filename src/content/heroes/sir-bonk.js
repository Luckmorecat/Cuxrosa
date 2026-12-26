"use strict";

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

  model(mb) {
    mb.addBox(-0.24, 0.35, 0, 0.28, 0.7, 0.28, "#334155"); // left leg
    mb.addBox( 0.24, 0.35, 0, 0.28, 0.7, 0.28, "#334155"); // right leg
    mb.addBox(0, 1.05, 0, 0.86, 0.82, 0.56, "#2563eb"); // cobalt tunic
    mb.addBox(0, 0.72, 0, 0.90, 0.16, 0.60, "#d97706"); // belt
    mb.addBox(-0.56, 1.08, 0.04, 0.28, 0.64, 0.28, "#94a3b8"); // arm L
    mb.addBox( 0.56, 1.08, 0.04, 0.28, 0.64, 0.28, "#94a3b8"); // arm R
    mb.addBox(0, 1.78, 0, 0.72, 0.68, 0.68, "#cbd5e1"); // helmet
    mb.addBox(0, 1.78, 0.33, 0.54, 0.16, 0.12, "#0f172a"); // visor
    mb.addPyramid(0, 2.34, -0.08, 0.18, 0.52, 4, "#dc2626", -0.35, 0, 0); // red plume
    // Shield on left arm
    mb.addBox(-0.74, 1.05, 0.18, 0.14, 0.78, 0.58, "#b45309");
    mb.addBox(-0.80, 1.05, 0.18, 0.06, 0.58, 0.40, "#38bdf8");
    // Broadsword on right side
    mb.addBox(0.68, 1.18, 0.35, 0.12, 0.12, 0.38, "#78350f");
    mb.addBox(0.68, 1.22, 0.55, 0.42, 0.10, 0.10, "#fbbf24");
    mb.addBox(0.68, 1.24, 1.12, 0.16, 0.07, 1.10, "#e2e8f0");
    // Cape
    mb.addBox(0, 1.02, -0.36, 0.76, 0.92, 0.08, "#b91c1c", 0.18, 0, 0);
  },
});
