"use strict";

{
  const DISTANCE = { near: 12, far: 20, back: 0.75, circle: 2.2, grip: 5 };

  // Ivory skeleton: keeps its distance and shoots.
  defineFoe({
    id: "archer", name: "Bone Archer",
    hp: 40, dmg: 12, speed: 6.8, radius: 0.75, xp: 14, gold: 6,
    scale: 0.96, height: 2, color: [0.92, 0.92, 0.88],

    update(e, dt, aim) {
      keepDistance(e, dt, aim, DISTANCE);
      face(e, aim);
      e.atkCd -= dt;
      if (e.atkCd <= 0 && aim.dist < 30) {
        e.atkCd = 2.6 + Math.random() * 0.8;
        e.flash = 0.14;
        shoot(e, aim.nx, aim.nz, { kind: "arrow", from: 1.5, speed: 16.5, dmg: e.dmg, life: 2.3, r: 0.5 });
      }
    },

    model(mb) {
      mb.addBox(-0.16, 0.42, 0, 0.14, 0.84, 0.14, "#e2e8f0");
      mb.addBox( 0.16, 0.42, 0, 0.14, 0.84, 0.14, "#e2e8f0");
      mb.addBox(0, 1.15, 0, 0.54, 0.62, 0.32, "#cbd5e1"); // ribcage
      mb.addBox(0, 1.15, 0, 0.58, 0.22, 0.36, "#475569"); // dark wrap
      mb.addBox(0, 1.72, 0, 0.48, 0.5, 0.46, "#f8fafc"); // skull
      mb.addBox(0, 1.88, -0.06, 0.6, 0.42, 0.58, "#1e293b"); // hood
      mb.addBox(-0.12, 1.72, 0.22, 0.1, 0.1, 0.06, "#f97316"); // glowing eye L
      mb.addBox( 0.12, 1.72, 0.22, 0.1, 0.1, 0.06, "#f97316"); // glowing eye R
      // Bow
      mb.addBox(-0.46, 1.25, 0.35, 0.1, 1.1, 0.12, "#7c2d12", 0.15, 0, 0);
      mb.addBox(-0.46, 1.25, 0.20, 0.04, 1.0, 0.04, "#fde68a");
    },
  });
}
