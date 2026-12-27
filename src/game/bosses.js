"use strict";

/* What mini-bosses and main bosses have in common: entrance, rewards, and the shield phases with their altars. */

// which: the id of a boss, or a number for the debug hook and the tests (see MINIBOSS_DEFS).
function spawnMiniBoss(which) {
  const d = MINIBOSS_DEFS[which] || BOSS_DEFS[which];
  if (!d) return;
  const ang = camYaw + (Math.random() - 0.5) * 1.1;
  const dist = 24;
  const x = clamp(G.player.x - Math.sin(ang) * dist, -ARENA_RADIUS + 8, ARENA_RADIUS - 8);
  const z = clamp(G.player.z - Math.cos(ang) * dist, -ARENA_RADIUS + 8, ARENA_RADIUS - 8);
  addBoss(d, x, z);
  sfx.bossRoar();
  shakeAmt = 0.6;
  showBanner(d.intro || `⚠ MINI-BOSS: ${d.name.toUpperCase()}!`, "danger", 3.0);
}

function summonMainBoss() {
  if (G.mainBossSummoned) return;
  G.mainBossSummoned = true;
  const d = BOSS_DEFS[MAP.mainBoss];
  addBoss(d, PORTAL_X + Math.sin(PORTAL_YAW) * 4, PORTAL_Z + Math.cos(PORTAL_YAW) * 4, { phase: 1, shielded: false, stunTimer: 0 });
  // Gently pull player inside the boss arena if far
  const dx = G.player.x - PORTAL_X, dz = G.player.z - PORTAL_Z;
  if (Math.hypot(dx, dz) > BOSS_ARENA_R - 4) {
    // Towards the middle of the map, there is always ground. A portal in the middle: to its front
    const yaw = Math.hypot(PORTAL_X, PORTAL_Z) > 1 ? Math.atan2(-PORTAL_X, -PORTAL_Z) : PORTAL_YAW;
    const d = Math.min(18, BOSS_ARENA_R - 4);
    G.player.x = PORTAL_X + Math.sin(yaw) * d;
    G.player.z = PORTAL_Z + Math.cos(yaw) * d;
    G.player.y = terrainHeight(G.player.x, G.player.z);
  }
  sfx.bossRoar();
  shakeAmt = 1.0;
  showBanner(d.intro || `👑 ${d.name.toUpperCase()} AWAKENS!`, "danger", 3.2);
}

function addBoss(d, x, z, own) {
  const hp = Math.round(d.hp * (1 + (G.elapsed / MAP.duration) * d.hpGrowth) * grown(G.difficulty.bossHp));
  return addEnemy(d, x, z, { hp, maxHp: hp, atkCd: d.firstAttack, ...own });
}

function miniBossDefeated(e, rewardMult) {
  G.miniBossesDefeated++;
  G.chests.push({ x: e.x, y: terrainHeight(e.x, e.z), z: e.z, free: true, opened: false, ry: 0, bob: 0 });
  dropPickup(e.x + 1.2, e.z, "gold", Math.round(e.gold * rewardMult));
  sfx.chest();
  shakeAmt = Math.max(shakeAmt, 0.7);
  hitPause(LONG_STOP, true);
  showBanner(`☠ ${e.name} Defeated! FREE Golden Chest!`, "shrine", 2.8);
}

function mainBossDefeated() {
  if (appMode === "end") return; // the hero fell in the same tick, by an earlier blow
  G.mainBossDefeated = true;
  G.altars = [];
  G.hazards = [];
  shakeAmt = 1.2;
  sfx.victory();
  finishRun(true);
}

/* ---------- Shield phases ----------
   The boss is in phase 1, 2, ... and its definition lists what ends each of them: { below: share of hp, altars }. */
function checkBossPhase(e) {
  const end = e.def.phases[e.phase - 1];
  if (!end || e.hp > e.maxHp * end.below) return;
  e.hp = Math.max(e.hp, e.maxHp * end.below); // one hit never skips a phase
  enterBossShieldPhase(e, end.altars);
}

// Where altar i of `count` stands: half-way to the edge of the boss arena.
function altarPlace(portal, i, count) {
  const a = (i / count) * Math.PI * 2 + 0.5;
  return { x: portal.x + Math.cos(a) * portal.arena * 0.5, z: portal.z + Math.sin(a) * portal.arena * 0.5 };
}

function enterBossShieldPhase(boss, count) {
  boss.phase++;
  boss.shielded = true;
  boss.state = "shielded";
  boss.stateTimer = 0;
  boss.x = PORTAL_X + Math.sin(PORTAL_YAW) * 2;
  boss.z = PORTAL_Z + Math.cos(PORTAL_YAW) * 2;
  boss.y = terrainHeight(boss.x, boss.z);
  G.altars = [];
  for (let i = 0; i < count; i++) {
    const { x, z } = altarPlace(MAP.portal, i, count);
    G.altars.push({ x, y: terrainHeight(x, z), z, progress: 0, done: false, r: 4.5 });
  }
  raiseShield();
  sfx.bossRoar();
  shakeAmt = 0.85;
  hitPause(LONG_STOP, true); // his death needs none, it ends the run
  showBanner(`⚡ CAPTURE ${count} RUNIC ${count === 1 ? "ALTAR" : "ALTARS"} TO SHATTER SHIELD!`, "danger", 3.6);
}

function finishBossAltars() {
  const boss = G.enemies.find(e => e.isMainBoss && !e.dead);
  if (!boss) return;
  boss.shielded = false;
  boss.state = "stunned";
  boss.stunTimer = 2.6;
  boss.atkCd = 1.4;
  G.altars = [];
  sfx.shieldBreak();
  shakeAmt = 0.9;
  playEffect("shatter", boss.x, boss.y + boss.def.shield.y, boss.z, { size: boss.def.shield.r });
  showBanner("💥 SHIELD SHATTERED! ATTACK NOW!", "shrine", 2.2);
}

// For update() of a main boss: true while the shield is up or the boss is stunned, it then stands still.
// While shielded, e.stateTimer counts up from 0.
function holdStill(e, dt) {
  if (e.shielded) {
    e.vx = 0; e.vz = 0;
    e.stateTimer += dt;
    return true;
  }
  if (e.state === "stunned") {
    e.vx = 0; e.vz = 0;
    e.stunTimer -= dt;
    if (e.stunTimer <= 0) e.state = "chase";
    return true;
  }
  return false;
}
