"use strict";

/* Damage in both directions, and what happens when a foe dies. */

function findNearestEnemy(x, z, maxRange) {
  checkNumbers("findNearestEnemy", { x, z, maxRange }); // NaN would find nobody, for ever
  let best = null, bestD = maxRange;
  for (let i = 0; i < G.enemies.length; i++) {
    const e = G.enemies[i];
    if (e.dead) continue;
    const d = Math.hypot(e.x - x, e.z - z);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

function rollPlayerDamage(base, isAirborne) {
  let dmg = base * G.stats.damageMult * (isAirborne ? G.stats.aerialBonus : 1);
  let crit = false, megaCrit = false;
  const cc = G.stats.critChance;
  if (Math.random() < Math.min(1, cc)) {
    crit = true;
    dmg *= G.stats.critDmg;
    if (cc > 1 && Math.random() < (cc - 1)) {
      megaCrit = true;
      dmg *= 1.5;
    }
  }
  return { dmg: Math.max(1, Math.round(dmg)), crit, megaCrit };
}

function damageEnemy(e, rawDmg, kx, kz, knockPow, isAirborne) {
  if (e.dead) return;
  if (!isNumber(rawDmg)) throw new Error(`damageEnemy(): the damage must be a number, but it is ${describe(rawDmg)}`); // nothing could kill this foe any more
  if (e.shielded) {
    addFloat(e.x, e.y + e.hTop + 0.8, e.z, "SHIELDED", "#7dd3fc", false);
    if (e.isMainBoss) hitShield(e, G.player.x, G.player.z);
    return;
  }
  const { dmg, crit, megaCrit } = rollPlayerDamage(rawDmg, isAirborne);
  e.hp -= dmg;
  e.flash = 0.12;
  if (G.stats.lifesteal > 0) {
    G.player.hp = Math.min(G.stats.maxHp, G.player.hp + dmg * G.stats.lifesteal * 0.25);
  }
  if (knockPow > 0 && e.def.knockback > 0) {
    const res = e.def.knockback;
    const len = Math.hypot(kx, kz) || 1;
    e.vx += (kx / len) * knockPow * G.stats.knockMult * res;
    e.vz += (kz / len) * knockPow * G.stats.knockMult * res;
  }
  const col = megaCrit ? "#f97316" : crit ? "#fde047" : "#f8fafc";
  addFloat(e.x + (Math.random() - 0.5) * 0.7, e.y + e.hTop + 0.4, e.z, (megaCrit ? "!!" : "") + dmg, col, crit || megaCrit);
  if (crit) sfx.crit(); else sfx.hit();
  // On the side of the foe that the blow comes from
  const from = e.radius * 0.8 / (Math.hypot(kx, kz) || 1);
  playEffect(crit ? "crit" : "hit", e.x - kx * from, e.y + e.hTop * 0.5, e.z - kz * from, { toX: kx, toZ: kz, size: Math.min(1.6, 0.7 + e.radius * 0.35) });
  if (megaCrit && (e.elite || e.isMiniBoss || e.isMainBoss)) hitPause(SHORT_STOP);

  if (e.isMainBoss) checkBossPhase(e);

  if (e.hp <= 0) {
    killEnemy(e);
  }
}

function killEnemy(e) {
  if (e.dead) return;
  e.dead = true;
  G.kills++;
  const large = e.isMiniBoss || e.isMainBoss;
  playEffect(large ? "downfall" : "poof", e.x, e.y + e.hTop * (large ? 0.5 : 0.35), e.z, { color: e.pCol, size: large ? e.hTop * 0.6 : 0.6 + e.radius * 0.5 });

  const mult = (G.finalSwarm ? 1.5 : 1) * G.stats.rewardMult;
  dropPickup(e.x, e.z, "xp", Math.round(e.xp * mult));
  if (Math.random() < (e.elite || e.isMiniBoss ? 1 : 0.45)) {
    dropPickup(e.x + (Math.random() - 0.5), e.z + (Math.random() - 0.5), "gold", Math.round(e.gold * mult));
  }

  if (e.elite && !e.isMiniBoss && !e.isMainBoss && Math.random() < G.difficulty.eliteChests) {
    G.chests.push({ x: e.x, y: terrainHeight(e.x, e.z), z: e.z, free: true, opened: false, ry: 0, bob: 0 });
    showBanner("👑 Elite dropped a FREE Golden Chest!", "shrine", 2.0);
  }

  if (!e.isMiniBoss && !e.isMainBoss && Math.random() < 0.032) {
    const pKinds = ["magnet", "overcharge", "nuke", "meat"];
    dropPickup(e.x, e.z, "pow_" + pKinds[Math.floor(Math.random() * pKinds.length)], 1);
  }

  if (e.isMiniBoss) miniBossDefeated(e, mult);
  if (e.isMainBoss) mainBossDefeated();
}

function hurtPlayer(rawDmg) {
  if (!isNumber(rawDmg)) throw new Error(`hurtPlayer(): the damage must be a number, but it is ${describe(rawDmg)}`); // his health would be none, either
  const p = G.player;
  if (p.invuln > 0 || appMode !== "play") return;
  // Here and nowhere else, so that the difficulty counts once for everything: touches, charges, shots, waves and meteors
  const { damage, mainBossDamage, worstBlow } = G.difficulty;
  let dmg = Math.max(2, Math.round(rawDmg * grown(attacker?.isMainBoss ? mainBossDamage : damage) * (1 - G.stats.armor)));
  p.shieldDelay = 4.0;
  if (p.shield > 0) {
    const abs = Math.min(p.shield, dmg);
    p.shield -= abs;
    dmg -= abs;
  }
  if (dmg > 0) {
    dmg = Math.min(dmg, Math.round(G.stats.maxHp * worstBlow));
    p.hp -= dmg;
    addFloat(p.x, p.y + 2.6, p.z, "-" + Math.ceil(dmg), "#f87171", true);
    sfx.hurt();
    shakeAmt = Math.max(shakeAmt, 0.45);
    if (dmg >= G.stats.maxHp * 0.2) hitPause(SHORT_STOP);
  } else {
    addFloat(p.x, p.y + 2.6, p.z, "BLOCKED", "#38bdf8", false);
  }
  p.invuln = 0.55;
  p.flash = 0.16;

  // Thorns retaliation
  if (G.stats.thorns > 0) {
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e.dead && Math.hypot(e.x - p.x, e.z - p.z) < 4.5) {
        damageEnemy(e, G.stats.thorns, e.x - p.x, e.z - p.z, 6, false);
      }
    }
  }

  if (p.hp <= 0) {
    p.hp = 0;
    if (appMode !== "play") return; // the thorns have just won the run
    sfx.gameover();
    finishRun(false);
  }
}
