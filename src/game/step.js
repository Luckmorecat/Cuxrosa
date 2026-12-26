"use strict";

/* One tick of the game. The order of the calls matters: it is part of how the game plays (see tests/README.md). */

function stepGameplay(dt) {
  const s = G;
  if (hitstopTimer > 0) { hitstopTimer -= dt; return; }

  turnCamera(s, dt);
  updateTimers(s, dt);
  updateTimeline(s);
  movePlayer(s, dt);
  inputWasRead();
  touchPots(s);
  if (updateShrines(s, dt)) return;
  updateAltars(s, dt);
  updateInteractions(s, dt);
  updateWeapons(dt);
  updateSpawner(s, dt);
  updateEnemies(dt);
  updateProjectiles(dt);
  updateHazards(dt);
  updateGems(dt);
  updateEffects(dt);

  // Pending level up modal
  if (s.pendingLevelUps > 0 && appMode === "play") {
    s.pendingLevelUps--;
    openUpgradeModal("level");
  }
}

// Camera keyboard orbit (Q/E) & optional auto-follow
function turnCamera(s, dt) {
  const p = s.player;
  if (keys.KeyQ) { camYaw += 2.2 * dt; camManualCooldown = 1.6; }
  if (keys.KeyE) { camYaw -= 2.2 * dt; camManualCooldown = 1.6; }
  if (camManualCooldown > 0) camManualCooldown = Math.max(0, camManualCooldown - dt);
  if (autoCam && camPtrId === null && camManualCooldown <= 0) {
    const jMag = Math.hypot(inputState.joyX, inputState.joyY);
    if (jMag > 0.18 && inputState.joyY < 0.72) {
      camYaw -= inputState.joyX * 1.45 * dt;
    } else if (jMag <= 0.18 && Math.hypot(p.vx, p.vz) > 2.0) {
      const tgtCamYaw = Math.atan2(-p.vx, -p.vz);
      camYaw += angDiff(camYaw, tgtCamYaw) * Math.min(1, 1.4 * dt);
    }
  }
}

function updateTimers(s, dt) {
  const p = s.player;
  s.elapsed += dt;
  s.timeLeft -= dt;
  if (s.overchargeTimer > 0) s.overchargeTimer -= dt;
  if (s.magnetTimer > 0) s.magnetTimer -= dt;
  if (s.auraPulse > 0) s.auraPulse = Math.max(0, s.auraPulse - dt * 2.5);
  if (p.invuln > 0) p.invuln -= dt;
  if (p.flash > 0) p.flash -= dt;
  if (p.slideCd > 0) p.slideCd -= dt;
  if (shakeAmt > 0) shakeAmt = Math.max(0, shakeAmt - dt * 2.6);

  // Passive HP regen & Aegis shield regen
  if (p.hp < s.stats.maxHp) p.hp = Math.min(s.stats.maxHp, p.hp + s.stats.hpRegen * dt);
  if (s.stats.maxShield > 0) {
    if (p.shieldDelay > 0) p.shieldDelay -= dt;
    else p.shield = Math.min(s.stats.maxShield, p.shield + 8 * dt);
  }
}
