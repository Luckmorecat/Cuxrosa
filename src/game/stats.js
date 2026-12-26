"use strict";

/* The player's numbers, worked out from the hero, the level, tomes, relics and blessings. */

function recomputeStats(state) {
  const p = state.player;
  const base = state.hero.stats;
  const lv = state.level - 1;
  const passive = (stat) => lv * (state.hero.perLevel[stat] || 0);
  const tc = state.tomePower;
  const rc = state.relics;

  const damageMult = 1 + passive("damage") + (tc.might || 0) * 0.18;
  const atkSpeedMult = 1 + passive("attackSpeed") + (tc.haste || 0) * 0.14;
  const sizeMult = 1 + passive("size") + (tc.size || 0) * 0.16;
  const extraCount = Math.floor(tc.quantity || 0);
  const moveSpeed = base.speed * (1 + passive("speed") + (tc.agility || 0) * 0.12 + (state.shrineBonus.speed || 0));
  const jumpPower = base.jump * (1 + Math.min(0.45, (tc.agility || 0) * 0.06));
  const maxJumps = base.jumps + (rc.boots || 0) + (state.shrineBonus.jumps || 0);
  const armor = Math.min(0.75, passive("armor") + (rc.spiky || 0) * 0.12);
  const critChance = base.crit + passive("crit") + (tc.luck || 0) * 0.10 + (state.shrineBonus.crit || 0);
  const critDmg = base.critDmg + passive("critDmg") + (rc.charm || 0) * 0.20 + (state.shrineBonus.critDmg || 0);
  const luck = passive("luck") + (tc.luck || 0) * 0.18 + (rc.clover || 0) * 0.15;
  const pickupRadius = base.pickup * (1 + passive("pickup") + (rc.magnet || 0) * 0.45 + (state.shrineBonus.pickup || 0));
  const maxHp = Math.round(base.hp + passive("hp") + (tc.vitality || 0) * 25 + (state.shrineBonus.maxHp || 0));
  const maxShield = (rc.aegis || 0) * 30;
  const hpRegen = base.regen + passive("regen") + (tc.vitality || 0) * 1.2;
  const aerialBonus = 1 + (rc.boots || 0) * 0.15;
  const lifesteal = (rc.fang || 0) * 0.025;
  const knockMult = 1 + (rc.charm || 0) * 0.25;
  const rewardMult = 1 + (rc.clover || 0) * 0.20 + (state.shrineBonus.gold || 0);
  const thorns = (rc.spiky || 0) * 25;
  const slideMult = 1 + (rc.greaves || 0) * 0.20 + (state.shrineBonus.speed || 0) * 0.5;
  const slideFire = (rc.greaves || 0) > 0;

  state.stats = {
    damageMult, atkSpeedMult, sizeMult, extraCount, moveSpeed, jumpPower,
    maxJumps, armor, critChance, critDmg, luck, pickupRadius, maxHp, maxShield,
    hpRegen, aerialBonus, lifesteal, knockMult, rewardMult, thorns, slideMult, slideFire,
  };
  if (p.hp > maxHp) p.hp = maxHp;
  if (p.shield > maxShield) p.shield = maxShield;
}
