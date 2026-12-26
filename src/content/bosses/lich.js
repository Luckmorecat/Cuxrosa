"use strict";

{
  const DISTANCE = { near: 11, far: 19, back: 0.8, circle: 4.2, grip: 4 };

  // Hovers at a distance; throws ember fans, calls meteors and goblins.
  defineBoss({
    id: "lich", role: "mini", name: "Pyro-Lich Vex", mesh: "miniLich",
    hp: 1550, hpGrowth: 0.5, dmg: 22, speed: 6.2, radius: 1.6, xp: 190, gold: 90,
    scale: 1.25, height: 3.8, color: [0.98, 0.55, 0.15], waddle: 0, hover: { height: 1.2, sway: 0.4 },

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

    model(mb) {
      mb.addPrism(0, 1.35, 0, 1.05, 0.55, 2.5, 6, "#450a0a"); // tattered robe
      mb.addBox(0, 2.2, 0, 1.45, 0.45, 0.78, "#991b1b"); // mantle
      mb.addOcta(0, 1.95, 0.55, 0.32, 0.38, 0.22, "#fb923c"); // ember heart
      mb.addBox(0, 3.05, 0, 0.82, 0.88, 0.78, "#f8fafc"); // skull
      mb.addPyramid(-0.42, 3.68, -0.05, 0.18, 0.72, 4, "#1e293b", -0.2, 0, 0.35);
      mb.addPyramid( 0.42, 3.68, -0.05, 0.18, 0.72, 4, "#1e293b", -0.2, 0, -0.35);
      mb.addBox(-0.2, 3.08, 0.40, 0.16, 0.14, 0.06, "#fde047");
      mb.addBox( 0.2, 3.08, 0.40, 0.16, 0.14, 0.06, "#fde047");
      mb.addPrism(1.05, 2.0, 0.35, 0.09, 0.09, 3.0, 5, "#475569"); // staff
      mb.addOcta(1.05, 3.68, 0.35, 0.32, 0.42, 0.32, "#f97316"); // flame orb
    },
  });
}
