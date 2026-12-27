"use strict";

/* The heads-up display, banners and toasts. */

const $ = (id) => document.getElementById(id);

function showBanner(text, kind = "", dur = 2.0) {
  const el = $("announce-banner");
  el.textContent = text;
  el.className = "show" + (kind ? " " + kind : "");
  bannerTimer = dur;
}
// For mistakes in content files. Stays until it is clicked.
function showNote(text) {
  const note = document.createElement("button");
  note.type = "button";
  note.className = "content-note";
  note.textContent = text;
  note.addEventListener("click", () => note.remove());
  document.body.appendChild(note);
}
function showToast(ico, title, desc) {
  $("toast-ico").textContent = ico;
  $("toast-title").textContent = title;
  $("toast-desc").textContent = desc;
  $("relic-toast").classList.add("show");
  toastTimer = 2.7;
}
// What the badges of the power-ups say, 0: not active
const buffSeconds = () => [Math.max(0, Math.ceil(G.overchargeTimer)), Math.max(0, Math.ceil(G.magnetTimer))];
let buffsShown = "";
function updateSlotsUI() {
  if (!G) return;
  const [overcharge, magnet] = buffSeconds();
  buffsShown = `${overcharge} ${magnet}`;
  const box = $("ui-slots");
  let html = "";
  for (const id in G.weapons) {
    const w = G.weapons[id];
    html += `<span class="slot-badge">${WEAPONS[id].icon} ${w.lvl}</span>`;
  }
  for (const id in G.tomes) {
    html += `<span class="slot-badge tome">${TOMES[id].icon} ${G.tomes[id]}</span>`;
  }
  if (overcharge) html += `<span class="slot-badge buff">⚡ ${overcharge}s</span>`;
  if (magnet) html += `<span class="slot-badge buff">🧲 ${magnet}s</span>`;
  box.innerHTML = html;
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(Math.abs(sec)));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return (sec < 0 ? "+" : "") + String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
}

function updateHUD(fps) {
  if (!G) return;
  const p = G.player;
  $("xp-fill").style.width = `${clamp((G.xp / G.xpNext) * 100, 0, 100)}%`;
  $("ui-lvl").textContent = `LV ${G.level}`;
  $("ui-hp-fill").style.width = `${clamp((p.hp / G.stats.maxHp) * 100, 0, 100)}%`;
  $("ui-shield-fill").style.width = G.stats.maxShield > 0 ? `${clamp((p.shield / G.stats.maxShield) * 100, 0, 100)}%` : "0%";
  $("ui-hp-text").textContent = `${Math.ceil(p.hp)} / ${G.stats.maxHp}` + (p.shield > 0.5 ? ` (+${Math.ceil(p.shield)})` : "");
  $("ui-gold").textContent = `🪙 ${G.gold}`;
  $("ui-kills-num").textContent = String(G.kills);
  $("ui-chest-cost").textContent = `📦 ${chestCost(G)}g`;
  if (buffSeconds().join(" ") !== buffsShown) updateSlotsUI(); // picked up, one second less, or over

  const tBox = $("timer-box");
  tBox.textContent = formatTime(G.timeLeft);
  tBox.className = G.finalSwarm ? "swarm" : "";
  $("wave-label").textContent = G.mainBossSummoned && !G.mainBossDefeated ? "BOSS ARENA" :
    G.finalSwarm ? "FINAL SWARM" : G.swarmWave > 0 ? `WAVE ${G.swarmWave + 1}` : MAP.label;

  // Jump pips & slide cooldown
  const pips = $("jump-pips");
  let pHtml = "";
  const shown = Math.min(6, G.stats.maxJumps);
  for (let i = 0; i < shown; i++) pHtml += `<span class="jpip ${i < p.jumpsLeft ? "" : "empty"}"></span>`;
  pips.innerHTML = pHtml;
  $("btn-slide").classList.toggle("cooling", p.slideCd > 0);

  // Contextual Interact Button
  const bi = $("btn-interact");
  if (G.interactTarget) {
    bi.textContent = G.interactTarget.label;
    bi.className = "active" + (G.interactTarget.kind === "portal" ? " portal" : "");
  } else {
    bi.className = "";
  }

  // Boss Bar (Main Boss takes priority over Mini-Boss)
  const boss = G.enemies.find(e => e.isMainBoss && !e.dead) || G.enemies.find(e => e.isMiniBoss && !e.dead);
  const bw = $("boss-bar-wrap");
  if (boss) {
    bw.classList.add("active");
    if (bw.dataset.boss !== boss.type) { // another boss than last time: marks where its phases end
      bw.dataset.boss = boss.type;
      $("boss-ticks").innerHTML = boss.def.phases.map((end) => `<div class="phase-tick" style="left:${(end.mark || end.below) * 100}%"></div>`).join("");
    }
    $("boss-name").textContent = boss.name.toUpperCase();
    $("boss-fill").style.width = `${clamp((boss.hp / boss.maxHp) * 100, 0, 100)}%`;
    $("boss-fill").classList.toggle("shielded", !!boss.shielded);
    const tag = $("boss-status-tag");
    if (boss.isMainBoss) {
      const left = G.altars.filter((a) => !a.done).length;
      if (boss.shielded) { tag.textContent = `SHIELD • ${left} ${left === 1 ? "ALTAR" : "ALTARS"}`; tag.className = "shield"; }
      else if (boss.state === "stunned") { tag.textContent = "STUNNED!"; tag.className = "stun"; }
      else { tag.textContent = `PHASE ${boss.phase}`; tag.className = ""; }
    } else {
      tag.textContent = "MINI-BOSS"; tag.className = "";
    }
  } else {
    bw.classList.remove("active");
  }

  if (fps !== undefined) $("fps-tag").textContent = `${fps} FPS`;
}
