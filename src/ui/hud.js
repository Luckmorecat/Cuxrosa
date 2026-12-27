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

/* Writes only what has changed since the last time: the browser would lay out and paint for the rest, too.
   what: "textContent", "innerHTML", "className", or "width" for a bar. Nobody else may write these, it would go unnoticed. */
const hudShown = {}; // "id what" -> value
function setHud(id, what, value) {
  const key = `${id} ${what}`;
  if (hudShown[key] === value) return;
  hudShown[key] = value;
  if (what === "width") $(id).style.width = value; else $(id)[what] = value;
}

function updateHUD(fps) {
  if (!G) return;
  const p = G.player;
  setHud("xp-fill", "width", `${clamp((G.xp / G.xpNext) * 100, 0, 100)}%`);
  setHud("ui-lvl", "textContent", `LV ${G.level}`);
  setHud("ui-hp-fill", "width", `${clamp((p.hp / G.stats.maxHp) * 100, 0, 100)}%`);
  setHud("ui-shield-fill", "width", G.stats.maxShield > 0 ? `${clamp((p.shield / G.stats.maxShield) * 100, 0, 100)}%` : "0%");
  setHud("ui-hp-text", "textContent", `${Math.ceil(p.hp)} / ${G.stats.maxHp}` + (p.shield > 0.5 ? ` (+${Math.ceil(p.shield)})` : ""));
  setHud("ui-gold", "textContent", `🪙 ${G.gold}`);
  setHud("ui-kills-num", "textContent", String(G.kills));
  setHud("ui-chest-cost", "textContent", `📦 ${chestCost(G)}g`);
  if (buffSeconds().join(" ") !== buffsShown) updateSlotsUI(); // picked up, one second less, or over

  setHud("timer-box", "textContent", formatTime(G.timeLeft));
  setHud("timer-box", "className", G.finalSwarm ? "swarm" : "");
  setHud("wave-label", "textContent", G.mainBossSummoned && !G.mainBossDefeated ? "BOSS ARENA" :
    G.finalSwarm ? "FINAL SWARM" : G.swarmWave > 0 ? `WAVE ${G.swarmWave + 1}` : MAP.label);

  // Jump pips & slide cooldown
  let pHtml = "";
  const shown = Math.min(6, G.stats.maxJumps);
  for (let i = 0; i < shown; i++) pHtml += `<span class="jpip ${i < p.jumpsLeft ? "" : "empty"}"></span>`;
  setHud("jump-pips", "innerHTML", pHtml);
  $("btn-slide").classList.toggle("cooling", p.slideCd > 0);

  // Contextual Interact Button
  if (G.interactTarget) {
    setHud("btn-interact", "textContent", G.interactTarget.label);
    setHud("btn-interact", "className", "active" + (G.interactTarget.kind === "portal" ? " portal" : ""));
  } else {
    setHud("btn-interact", "className", "");
  }

  // Boss Bar (Main Boss takes priority over Mini-Boss)
  const boss = G.enemies.find(e => e.isMainBoss && !e.dead) || G.enemies.find(e => e.isMiniBoss && !e.dead);
  const bw = $("boss-bar-wrap");
  bw.classList.toggle("active", !!boss);
  if (boss) {
    if (bw.dataset.boss !== boss.type) { // another boss than last time: marks where its phases end
      bw.dataset.boss = boss.type;
      $("boss-ticks").innerHTML = boss.def.phases.map((end) => `<div class="phase-tick" style="left:${(end.mark || end.below) * 100}%"></div>`).join("");
    }
    setHud("boss-name", "textContent", boss.name.toUpperCase());
    setHud("boss-fill", "width", `${clamp((boss.hp / boss.maxHp) * 100, 0, 100)}%`);
    $("boss-fill").classList.toggle("shielded", !!boss.shielded);
    const left = G.altars.filter((a) => !a.done).length;
    const [tag, kind] = !boss.isMainBoss ? ["MINI-BOSS", ""]
      : boss.shielded ? [`SHIELD • ${left} ${left === 1 ? "ALTAR" : "ALTARS"}`, "shield"]
      : boss.state === "stunned" ? ["STUNNED!", "stun"] : [`PHASE ${boss.phase}`, ""];
    setHud("boss-status-tag", "textContent", tag);
    setHud("boss-status-tag", "className", kind);
  }

  if (fps !== undefined) setHud("fps-tag", "textContent", `${fps} FPS`);
}
