"use strict";

/* Things to collect: gems, hearts, power-ups, clay pots and chests. */

function chestCost(s) {
  return 25 + s.chestOpened * 20;
}

function dropPickup(x, z, kind, val) {
  if (kind === "xp" && G.gems.length > 90) {
    // Merge into nearest XP gem so mobile stays silky smooth
    for (let i = G.gems.length - 1; i >= 0; i--) {
      if (G.gems[i].kind === "xp") { G.gems[i].val += val; return; }
    }
  }
  const y = terrainHeight(x, z) + 0.6;
  G.gems.push({ kind, val, x, y, z, vy: 5.5, bob: Math.random() * 6.28, magneted: false });
}

function breakPot(pot) {
  if (!pot.alive) return;
  pot.alive = false;
  sfx.potBreak();
  spawnParticles(pot.x, pot.y + 0.5, pot.z, [0.85, 0.48, 0.12], 7, 7, 0.4, 0.24);
  const r = Math.random();
  if (r < 0.42) dropPickup(pot.x, pot.z, "gold", 8 + Math.floor(Math.random() * 10));
  else if (r < 0.82) dropPickup(pot.x, pot.z, "xp", 18);
  else dropPickup(pot.x, pot.z, "heart", 22);
}

function touchPots(s) {
  const p = s.player;
  for (let i = 0; i < s.pots.length; i++) {
    const pot = s.pots[i];
    if (pot.alive && Math.hypot(pot.x - p.x, pot.z - p.z) < 1.55) breakPot(pot);
  }
}

function grantRelic(isGolden) {
  const rel = RELICS[Math.floor(Math.random() * RELICS.length)];
  G.relics[rel.id] = (G.relics[rel.id] || 0) + 1;
  recomputeStats(G);
  if (rel.id === "aegis") G.player.shield = Math.min(G.stats.maxShield, G.player.shield + 30);
  if (rel.id === "boots") G.player.jumpsLeft = Math.min(G.stats.maxJumps, G.player.jumpsLeft + 1);
  sfx.chest();
  showToast(rel.icon, (isGolden ? "GOLDEN: " : "") + rel.name, rel.desc);
  updateSlotsUI();
}

function openChest(c) {
  if (c.opened) return;
  const cost = chestCost(G);
  if (!c.free) {
    if (G.gold < cost) { showBanner(`Need ${cost} Gold!`, "danger", 1.2); return; }
    G.gold -= cost;
    G.chestOpened++;
  }
  c.opened = true;
  playEffect("treasure", c.x, c.y + 1, c.z);
  grantRelic(c.free);
}

const NUKE_REACH = 38;
function updateGems(dt) {
  const p = G.player;
  const pullR = G.magnetTimer > 0 ? 150 : G.stats.pickupRadius;
  for (let i = G.gems.length - 1; i >= 0; i--) {
    const g = G.gems[i];
    g.bob += dt * 4;
    const gy = terrainHeight(g.x, g.z) + 0.55;
    if (g.y > gy || g.vy > 0) {
      g.vy -= 18 * dt;
      g.y += g.vy * dt;
      if (g.y <= gy) { g.y = gy; g.vy = 0; }
    } else {
      g.y = gy + Math.sin(g.bob) * 0.15;
    }
    const dx = p.x - g.x, dz = p.z - g.z;
    const d = Math.hypot(dx, dz) || 0.001;
    if (d < pullR) g.magneted = true;
    if (g.magneted) {
      const sp = 22 + (pullR < 20 ? 6 : 16);
      g.x += (dx / d) * sp * dt;
      g.z += (dz / d) * sp * dt;
    }
    if (d < 1.35) {
      if (g.kind === "xp") {
        G.xp += g.val;
        sfx.xp();
        while (G.xp >= G.xpNext) {
          G.xp -= G.xpNext;
          G.level++;
          G.xpNext = Math.round(G.xpNext * 1.32 + 16);
          G.pendingLevelUps++;
          recomputeStats(G);
          sfx.levelup();
          playEffect("levelUp", p.x, p.y, p.z);
          addFloat(p.x, p.y + 3.0, p.z, "LEVEL UP!", "#4ade80", true);
        }
      } else if (g.kind === "gold") {
        G.gold += g.val;
        sfx.xp();
        addFloat(p.x, p.y + 2.4, p.z, "+" + g.val + "g", "#fcd34d", false);
      } else if (g.kind === "heart" || g.kind === "pow_meat") {
        const heal = g.kind === "pow_meat" ? 40 : g.val;
        p.hp = Math.min(G.stats.maxHp, p.hp + heal);
        sfx.shrine();
        playEffect("heal", p.x, p.y, p.z);
        addFloat(p.x, p.y + 2.5, p.z, "+" + heal + " HP", "#4ade80", true);
      } else if (g.kind === "pow_magnet") {
        G.magnetTimer = 6;
        playEffect("powerUp", p.x, p.y, p.z);
        showBanner("🧲 MAGNET ACTIVE!", "shrine", 1.8);
      } else if (g.kind === "pow_overcharge") {
        G.overchargeTimer = 8;
        playEffect("powerUp", p.x, p.y, p.z);
        showBanner("⚡ OVERCHARGE (2× ATK SPEED)!", "shrine", 1.8);
      } else if (g.kind === "pow_nuke") {
        shakeAmt = 0.85;
        sfx.bossRoar();
        showBanner("💥 MEGA BONK NUKE!", "danger", 1.8);
        playEffect("nuke", p.x, p.y, p.z, { size: NUKE_REACH });
        for (let j = 0; j < G.enemies.length; j++) {
          const e = G.enemies[j];
          if (!e.dead && !e.isMiniBoss && !e.isMainBoss && Math.hypot(e.x - p.x, e.z - p.z) < NUKE_REACH) {
            killEnemy(e);
          }
        }
      }
      G.gems.splice(i, 1);
    }
  }
}
