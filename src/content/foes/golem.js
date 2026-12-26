"use strict";

{
  const BULL_RUSH = { windup: 0.72, len: 14, width: 2.4, drag: 0.8, speed: 18, time: 0.65, rest: 3.6 };

  // Heavy slate brute with a glowing amber core: slow, but charges along a red lane.
  defineFoe({
    id: "golem", name: "Moss Golem",
    hp: 135, dmg: 20, speed: 5.0, radius: 1.25, xp: 30, gold: 14,
    scale: 1.15, height: 2.8, color: [0.5, 0.56, 0.62], knockback: 0.25,

    update(e, dt, aim) {
      if (runCharge(e, dt, BULL_RUSH)) return;
      chase(e, dt, aim, 4);
      face(e, aim);
      e.atkCd -= dt;
      if (e.atkCd <= 0 && aim.dist < 16 && aim.dist > 4) startCharge(e, aim, BULL_RUSH);
    },

    model(mb) {
      mb.addBox(-0.42, 0.5, 0, 0.48, 1.0, 0.52, "#475569");
      mb.addBox( 0.42, 0.5, 0, 0.48, 1.0, 0.52, "#475569");
      mb.addBox(0, 1.48, 0, 1.48, 1.28, 0.96, "#64748b"); // heavy torso
      mb.addBox(0, 2.08, 0, 1.56, 0.24, 1.02, "#4d7c0f"); // moss cap
      mb.addOcta(0, 1.46, 0.52, 0.28, 0.28, 0.22, "#f59e0b"); // amber core
      mb.addBox(-0.98, 1.22, 0.12, 0.52, 1.18, 0.54, "#475569");
      mb.addBox( 0.98, 1.22, 0.12, 0.52, 1.18, 0.54, "#475569");
      mb.addBox(0, 2.38, 0.08, 0.72, 0.54, 0.62, "#64748b"); // head
      mb.addBox(-0.18, 2.40, 0.40, 0.14, 0.10, 0.06, "#fbbf24");
      mb.addBox( 0.18, 2.40, 0.40, 0.14, 0.10, 0.06, "#fbbf24");
    },
  });
}
