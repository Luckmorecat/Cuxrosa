"use strict";

/* Places the player walks up to: shrines, boss altars, chests and the boss portal. */

// Returns true when a shrine was filled and the blessing cards have opened.
function updateShrines(s, dt) {
  const p = s.player;
  for (let i = 0; i < s.shrines.length; i++) {
    const sh = s.shrines[i];
    if (sh.used) continue;
    const inRing = Math.hypot(p.x - sh.x, p.z - sh.z) <= sh.r;
    if (inRing) {
      sh.progress += dt / 3.5;
      if (sh.progress >= 1) {
        sh.used = true;
        sh.progress = 1;
        sfx.shrine();
        playEffect("blessing", sh.x, sh.y, sh.z, { color: COLORS.zone, size: sh.r });
        openUpgradeModal("shrine");
        return true;
      }
    } else if (sh.progress > 0) {
      sh.progress = Math.max(0, sh.progress - dt * 0.25);
    }
  }
  return false;
}

function updateAltars(s, dt) {
  const p = s.player;
  if (!s.altars.length) return;
  let allDone = true;
  for (let i = 0; i < s.altars.length; i++) {
    const a = s.altars[i];
    if (a.done) continue;
    allDone = false;
    if (Math.hypot(p.x - a.x, p.z - a.z) <= a.r) {
      a.progress += dt / 2.5;
      if (a.progress >= 1) {
        a.done = true;
        a.progress = 1;
        sfx.shrine();
        playEffect("blessing", a.x, a.y, a.z, { color: COLORS.altar, size: a.r });
      }
    }
  }
  if (allDone) finishBossAltars();
}

const PORTAL_REACH = 6.5; // the zone that is drawn around the portal is as large
// Chests and the portal react to standing close, or to the button that appears (s.interactTarget).
function updateInteractions(s, dt) {
  const p = s.player;
  s.interactTarget = null;
  const cost = chestCost(s);
  for (let i = 0; i < s.chests.length; i++) {
    const c = s.chests[i];
    if (c.opened) continue;
    c.bob += dt * 3;
    const d = Math.hypot(p.x - c.x, p.z - c.z);
    if (d < 5.5) s.interactTarget = { kind: "chest", obj: c, label: c.free ? "OPEN FREE CHEST" : `CHEST (${cost}g)` };
    if (d < 2.3 && (c.free || s.gold >= cost)) {
      openChest(c);
    }
  }
  if (!s.mainBossSummoned && Math.hypot(p.x - PORTAL_X, p.z - PORTAL_Z) < PORTAL_REACH) {
    s.interactTarget = { kind: "portal", label: `SUMMON ${BOSS_DEFS[MAP.mainBoss].shortName.toUpperCase()}` };
    s.portalProgress += dt / 1.5;
    if (s.portalProgress >= 1) summonMainBoss();
  } else {
    s.portalProgress = Math.max(0, s.portalProgress - dt * 0.6);
  }
}
