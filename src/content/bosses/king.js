"use strict";

{
  const HAMMER_CHARGE = { windup: 0.78, len: 26, width: 4.5, drag: 0.8, speed: 26, time: 0.72, rest: 1.6 };

  // Three phases, each faster and denser: hammer slam, charge, ember spiral with meteors.
  defineBoss({
    id: "king", role: "main", name: "The Obsidian King", shortName: "Obsidian King", pin: "KING", mesh: "mainBoss",
    hp: 4800, dmg: 28, speed: 6.4, radius: 2.5, xp: 500, gold: 300,
    scale: 1.28, height: 5.78125 /* 7.4 when scaled */, color: [0.96, 0.52, 0.12], waddle: 0.14, contactHeight: 4.2, knockback: 1, firstAttack: 1.8,
    phases: [{ below: 0.66, mark: 0.6666, altars: 2 }, { below: 0.33, mark: 0.3333, altars: 3 }],
    shield: { y: 3.2, r: 4.8, h: 5.2 },
    escort: { foe: "goblin", max: 8, every: 3.2 },

    update(e, dt, aim) {
      face(e, aim);
      if (holdStill(e, dt)) {
        // The last shield rains meteors while the player captures the altars
        if (e.shielded && e.phase === 3 && e.stateTimer > 2.0) {
          e.stateTimer = 0;
          meteors(1, { spread: 10, r: 4.0, life: 1.35, dmg: 20 });
        }
        return;
      }

      const phase = e.phase;
      const boost = phase === 3 ? 1.45 : phase === 2 ? 1.22 : 1.0;
      const charge = runCharge(e, dt, HAMMER_CHARGE, boost);
      if (charge === "done") {
        shockwave(e, { r: 2.5, maxR: 28, speed: 15 * boost, dmg: 26, life: 1.9 });
        shakeAmt = Math.max(shakeAmt, 0.65);
      }
      if (charge) return;

      chase(e, dt, aim, 4, boost);
      e.atkCd -= dt;
      if (e.atkCd > 0) return;
      e.atkStep++;
      e.atkCd = phase === 3 ? 1.9 : phase === 2 ? 2.3 : 2.8;
      const mode = e.atkStep % 3;
      if (mode === 0) {
        // Hammer slam, one more wave per phase
        for (let w = 0; w < phase; w++) {
          shockwave(e, { r: 2.0 + w * 0.1, maxR: 34, speed: 13 + w * 3.5, dmg: 24, life: 2.6, delay: w * 0.48 });
        }
        shakeAmt = Math.max(shakeAmt, 0.55);
      } else if (mode === 1) {
        startCharge(e, aim, HAMMER_CHARGE, phase === 3 ? 0.62 : 0.78);
      } else {
        const orbs = phase === 1 ? 6 : phase === 2 ? 10 : 12;
        shootRing(e, e.bob, orbs, { kind: "ember", from: 2.4, speed: 14, dmg: 20, life: 3.0, r: 0.75 });
        meteors(phase + 1, { spread: 14, r: 4.5, life: 1.25, dmg: 25 });
      }
    },

    model(mb) {
      mb.addBox(-0.78, 1.0, 0, 0.92, 2.0, 0.96, "#1e293b");
      mb.addBox( 0.78, 1.0, 0, 0.92, 2.0, 0.96, "#1e293b");
      mb.addBox(0, 3.1, 0, 2.85, 2.45, 1.75, "#0f172a"); // obsidian chest
      mb.addOcta(0, 3.05, 0.92, 0.56, 0.62, 0.35, "#f59e0b"); // molten core
      mb.addBox(-1.62, 4.05, 0, 1.05, 0.68, 1.15, "#b45309"); // pauldron L
      mb.addBox( 1.62, 4.05, 0, 1.05, 0.68, 1.15, "#b45309"); // pauldron R
      mb.addBox(-1.95, 2.65, 0.25, 0.92, 2.25, 0.92, "#1e293b"); // arm L
      mb.addBox( 1.95, 2.65, 0.25, 0.92, 2.25, 0.92, "#1e293b"); // arm R
      mb.addBox(0, 4.95, 0.12, 1.48, 1.28, 1.32, "#0f172a"); // head
      mb.addBox(-0.36, 4.95, 0.80, 0.30, 0.18, 0.08, "#ef4444"); // eyes
      mb.addBox( 0.36, 4.95, 0.80, 0.30, 0.18, 0.08, "#ef4444");
      // Jagged golden crown
      mb.addBox(0, 5.72, 0.12, 1.62, 0.32, 1.44, "#fbbf24");
      for (let i = -2; i <= 2; i++) {
        mb.addPyramid(i * 0.34, 6.22, 0.68, 0.16, 0.68, 4, "#fde047");
      }
      mb.addPyramid(-0.85, 6.0, -0.1, 0.22, 1.1, 4, "#78350f", -0.2, 0, 0.6); // horn L
      mb.addPyramid( 0.85, 6.0, -0.1, 0.22, 1.1, 4, "#78350f", -0.2, 0, -0.6); // horn R
      // Giant Bonk Hammer in right hand
      mb.addPrism(2.15, 2.15, 1.45, 0.16, 0.16, 3.8, 5, "#78350f", 1.15, 0, 0);
      mb.addBox(2.15, 2.95, 3.15, 1.45, 1.15, 1.05, "#334155");
      mb.addBox(2.15, 2.95, 3.72, 1.18, 0.85, 0.16, "#f97316");
    },
  });
}
