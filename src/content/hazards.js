"use strict";

/* Places on the ground that hurt. The format is in game/definitions.js, the attacks of the foes that leave them there are in
   game/behaviors.js. */

// A ring that runs outwards. The hero can jump over it
defineHazard({
  id: "shockwave", hurts: "hero", mark: "shockwave", color: "#ff4d0d", bright: "#ffcc29",
  update(h, dt) {
    h.r += h.speed * dt;
    if (!h.hit && Math.abs(heroFrom(h) - h.r) < WAVE_REACH && heroAbove() < 1.5) {
      h.hit = true;
      hurtPlayer(h.dmg);
    }
    return h.r >= h.maxR || h.life <= 0;
  },
});

// Where a foe is about to charge. The foe hurts, not the lane
defineHazard({ id: "lane", hurts: "hero", mark: "lane" });

// A rock falls on it when its time is over
defineHazard({
  id: "meteor", hurts: "hero", mark: "meteor", falls: 26,
  look: [
    { kind: "trail", size: [0.65, 0.2], long: 4, color: "#ff7a26", bright: "#ffc04a", opacity: 0.8 }, // three rocks at once must not be a flash
    { kind: "flame", size: 0.8, color: "#ff4412", bright: "#ffe08a" },
  ],
  update(h) {
    if (h.life > 0) return false;
    playEffect("impact", h.x, h.y, h.z, { size: h.r });
    shakeAmt = Math.max(shakeAmt, 0.25);
    if (heroFrom(h) < h.r && heroAbove() < 3.0) hurtPlayer(h.dmg);
    return true;
  },
});

// Burning ground that the hero leaves behind when he slides with the Turbo Greaves
defineHazard({
  id: "firepatch", hurts: "foes", mark: "fire",
  look: [
    // Only sparks: flames that stand up would hide the marks behind them, which can hurt the hero
    { kind: "star", level: 1, count: 2, life: 0.6, size: [0.15, 0.04], wide: 0.7, up: [0.7, 1.4], color: "#7c3aed", bright: "#fff7d6" },
    { kind: "star", level: 2, count: 3, life: 0.7, size: [0.11, 0.03], wide: 0.7, up: [0.8, 1.5], color: "#a78bfa", bright: "#fff7d6" },
  ],
  update(h, dt) {
    h.tick -= dt;
    if (h.tick <= 0) {
      h.tick = 0.28;
      for (let j = 0; j < G.enemies.length; j++) {
        const e = G.enemies[j];
        if (!e.dead && Math.hypot(e.x - h.x, e.z - h.z) < h.r + e.radius) damageEnemy(e, 14, 0, 0, 0, false);
      }
    }
    return h.life <= 0;
  },
});

// How far the explosion of a fireball reached. The damage is already done
defineHazard({ id: "blast", hurts: "foes", mark: "blast" });
