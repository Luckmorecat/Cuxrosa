"use strict";

/* Fires the player's weapons by themselves. What each one does is in src/content/weapons. */

// A weapon's size grows with its own upgrades and with the Size Tome.
const weaponSize = (w, base) => base * w.sizeMult * G.stats.sizeMult;
const SLASH_ANGLE = 1.35; // radians to both sides that a blade reaches. It is drawn as wide, see putEffects()

function updateWeapons(dt) {
  const p = G.player;
  const over = G.overchargeTimer > 0 ? 2.0 : 1.0;
  for (const id in G.weapons) {
    const w = G.weapons[id];
    const def = WEAPONS[id];
    w.cdTimer -= dt;
    if (w.cdTimer > 0) continue;
    const effCd = def.cd / (w.spdMult * G.stats.atkSpeedMult * over);
    const shot = { p, count: 1 + G.stats.extraCount, dmg: def.baseDmg * w.dmgMult, airborne: !p.grounded };
    let fired = true;
    try { fired = def.fire(w, shot); } catch (err) { reportMistake("weapon", def, "fire()", err); }
    w.cdTimer = fired === false ? 0.2 : effCd;
  }
}
