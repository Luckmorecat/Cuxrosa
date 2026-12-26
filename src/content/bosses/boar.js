"use strict";

{
  const TUSK_CHARGE = { windup: 0.78, len: 21, width: 3.4, drag: 0.85, speed: 26, time: 0.8, rest: 2.4 };

  // Charges, and stomps shockwaves that can be jumped.
  defineBoss({
    id: "boar", role: "mini", name: "Grommash the Iron Boar", mesh: "miniBoar",
    hp: 1050, hpGrowth: 0.5, dmg: 24, speed: 7.4, radius: 1.9, xp: 140, gold: 65,
    scale: 1.25, height: 3.8, color: [0.85, 0.25, 0.2],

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

    model(mb) {
      mb.addBox(-0.62, 0.5,  0.75, 0.44, 1.0, 0.44, "#334155");
      mb.addBox( 0.62, 0.5,  0.75, 0.44, 1.0, 0.44, "#334155");
      mb.addBox(-0.62, 0.5, -0.75, 0.44, 1.0, 0.44, "#334155");
      mb.addBox( 0.62, 0.5, -0.75, 0.44, 1.0, 0.44, "#334155");
      mb.addBox(0, 1.48, 0, 1.72, 1.38, 2.4, "#991b1b"); // crimson armor torso
      mb.addBox(0, 1.98, 0.1, 1.88, 0.48, 1.2, "#475569"); // iron saddle plate
      mb.addPyramid(-0.65, 2.45, 0.3, 0.22, 0.62, 4, "#e2e8f0"); // shoulder spike
      mb.addPyramid( 0.65, 2.45, 0.3, 0.22, 0.62, 4, "#e2e8f0");
      mb.addPyramid(0, 2.45, -0.45, 0.22, 0.58, 4, "#f59e0b");
      mb.addBox(0, 1.38, 1.52, 1.36, 1.05, 1.0, "#7f1d1d"); // head
      mb.addBox(0, 1.15, 2.08, 0.72, 0.46, 0.32, "#475569"); // snout
      mb.addPyramid(-0.62, 1.18, 2.25, 0.20, 1.15, 4, "#fef3c7", 1.15, -0.25, 0); // tusk L
      mb.addPyramid( 0.62, 1.18, 2.25, 0.20, 1.15, 4, "#fef3c7", 1.15,  0.25, 0); // tusk R
      mb.addBox(-0.34, 1.62, 2.02, 0.22, 0.14, 0.08, "#fde047"); // eye
      mb.addBox( 0.34, 1.62, 2.02, 0.22, 0.14, 0.08, "#fde047");
    },
  });
}
