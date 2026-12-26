"use strict";

/* Level-up and shrine cards: rolling them and applying the chosen one. */

function rollRarity(luck) {
  const weights = RARITIES.map((r, i) => r.weight * (i === 0 ? 1 : 1 + luck * (0.45 * i)));
  const total = weights.reduce((a, b) => a + b, 0);
  let pick = Math.random() * total;
  for (let i = 0; i < RARITIES.length; i++) {
    pick -= weights[i];
    if (pick <= 0) return RARITIES[i];
  }
  return RARITIES[0];
}

function rollUpgradeChoices(state) {
  const pool = [];
  const wCount = Object.keys(state.weapons).length;
  const tCount = Object.keys(state.tomes).length;

  // Equipped weapon upgrades
  for (const id in state.weapons) {
    const def = WEAPONS[id];
    const lv = state.weapons[id].lvl;
    pool.push({
      kind: "weapon", id, name: def.name, icon: def.icon,
      isNew: false, curLvl: lv,
      makeDesc: (r) => `Lv ${lv} → ${lv + 1}: +${Math.round(24 * r.mult)}% Dmg, +${Math.round(10 * r.mult)}% Speed/Size`,
    });
  }
  // New weapons if slot open
  if (wCount < 4) {
    for (const id in WEAPONS) {
      if (!state.weapons[id]) {
        const def = WEAPONS[id];
        pool.push({
          kind: "weapon", id, name: def.name, icon: def.icon,
          isNew: true, curLvl: 0,
          makeDesc: () => "NEW! " + def.desc.replace("{hero}", state.hero.name),
        });
      }
    }
  }
  // Equipped tomes
  for (const id in state.tomes) {
    const def = TOMES[id];
    const lv = state.tomes[id];
    pool.push({
      kind: "tome", id, name: def.name, icon: def.icon,
      isNew: false, curLvl: lv,
      makeDesc: (r) => `Lv ${lv} → ${lv + 1}: ${def.desc} (${r.mult.toFixed(2).replace(/\.00$/, "")}×)`,
    });
  }
  // New tomes if slot open
  if (tCount < 4) {
    for (const id in TOMES) {
      if (!state.tomes[id]) {
        const def = TOMES[id];
        pool.push({
          kind: "tome", id, name: def.name, icon: def.icon,
          isNew: true, curLvl: 0,
          makeDesc: (r) => `NEW! ${def.desc} (${r.mult.toFixed(2).replace(/\.00$/, "")}×)`,
        });
      }
    }
  }

  // Shuffle & pick 3 unique choices
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picks = pool.slice(0, Math.min(3, pool.length));
  return picks.map((p) => {
    const r = p.isNew ? RARITIES[Math.random() < 0.25 ? 1 : 0] : rollRarity(state.stats.luck);
    return {
      kind: p.kind, id: p.id, name: p.name, icon: p.icon,
      isNew: p.isNew, rarity: r, desc: p.makeDesc(r),
    };
  });
}

function rollShrineChoices() {
  const arr = SHRINE_BLESSINGS.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, 3).map((b) => ({
    kind: "shrine", id: b.id, name: b.name, icon: b.icon,
    isNew: false, rarity: RARITIES[2], desc: b.desc,
  }));
}

function applyUpgrade(state, choice) {
  const mult = choice.rarity ? choice.rarity.mult : 1;
  if (choice.kind === "weapon") {
    if (!state.weapons[choice.id]) {
      state.weapons[choice.id] = { id: choice.id, lvl: 1, dmgMult: 1, spdMult: 1, sizeMult: 1, cdTimer: 0.15 };
    } else {
      const w = state.weapons[choice.id];
      w.lvl++;
      w.dmgMult *= 1 + 0.24 * mult;
      w.spdMult *= 1 + 0.10 * mult;
      w.sizeMult *= 1 + 0.10 * mult;
    }
  } else if (choice.kind === "tome") {
    state.tomes[choice.id] = (state.tomes[choice.id] || 0) + 1;
    state.tomePower[choice.id] = (state.tomePower[choice.id] || 0) + (choice.id === "quantity" ? 1 : mult);
    recomputeStats(state);
    if (choice.id === "vitality") {
      state.player.hp = Math.min(state.stats.maxHp, state.player.hp + Math.round(25 * mult));
    }
  } else if (choice.kind === "shrine") {
    const sb = state.shrineBonus;
    if (choice.id === "s_jump") { sb.jumps = (sb.jumps || 0) + 1; sb.speed = (sb.speed || 0) + 0.10; }
    else if (choice.id === "s_heal") { sb.maxHp = (sb.maxHp || 0) + 20; recomputeStats(state); state.player.hp = Math.min(state.stats.maxHp, state.player.hp + state.stats.maxHp * 0.45); }
    else if (choice.id === "s_speed") { sb.speed = (sb.speed || 0) + 0.20; }
    else if (choice.id === "s_crit") { sb.crit = (sb.crit || 0) + 0.15; sb.critDmg = (sb.critDmg || 0) + 0.25; }
    else if (choice.id === "s_magnet") { sb.pickup = (sb.pickup || 0) + 0.35; sb.gold = (sb.gold || 0) + 0.20; }
    else if (choice.id === "s_weapon") {
      const ids = Object.keys(state.weapons);
      const wid = ids[Math.floor(Math.random() * ids.length)];
      if (wid) {
        const w = state.weapons[wid];
        w.lvl++; w.dmgMult *= 1.32; w.spdMult *= 1.12; w.sizeMult *= 1.12;
        showBanner(`${WEAPONS[wid].icon} ${WEAPONS[wid].name} Lv ${w.lvl}!`, "shrine", 1.8);
      }
    }
  }
  recomputeStats(state);
  updateSlotsUI();
}
