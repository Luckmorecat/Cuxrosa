"use strict";

/* Screens: start, upgrade cards, pause and the end of a run. */

let pendingChoices = []; // the cards on screen
let upgradeReadyAt = 0, clicksRest = 0; // the cards ignore clicks until then, and until there was none for so many ms

function openUpgradeModal(kind) {
  pendingChoices = kind === "shrine" ? rollShrineChoices() : rollUpgradeChoices(G);
  if (!pendingChoices.length) return;
  $("upgrade-title").textContent = kind === "shrine" ? "SHRINE BLESSING!" : `LEVEL ${G.level} UP!`;
  $("upgrade-sub").textContent = kind === "shrine" ? `Pick 1 free blessing from the ${MAP.place} shrine` : `Pick 1 upgrade to power up ${G.hero.name}`;
  const grid = $("upgrade-grid");
  grid.innerHTML = pendingChoices.map((c, idx) => `
    <button type="button" class="upg-card r-${c.rarity.id}" data-idx="${idx}">
      <div class="upg-top">
        <span class="upg-ico">${c.icon}</span>
        <span class="upg-tag">${c.rarity.label}</span>
      </div>
      <div class="upg-name">${c.name}</div>
      <div class="upg-kind">${c.kind === "weapon" ? "Weapon" : c.kind === "tome" ? "Tome" : "Blessing"}</div>
      <div class="upg-desc">${c.desc}</div>
      <div class="upg-key">Key [${idx + 1}]</div>
    </button>
  `).join("");
  grid.querySelectorAll(".upg-card").forEach(btn => {
    btn.addEventListener("click", () => pickUpgrade(Number(btn.dataset.idx)));
  });
  clicksRest = mouseIsHeld() ? 450 : 160; // whoever steers with the mouse may be clicking, and the pointer comes back above a card
  upgradeReadyAt = performance.now() + clicksRest;
  $("screen-upgrade").scrollTop = 0;
  setModeUI("upgrade");
}

function pickUpgrade(idx, force = false) {
  if (appMode !== "upgrade" || !pendingChoices[idx]) return;
  if (!force && performance.now() < upgradeReadyAt) { upgradeReadyAt = performance.now() + clicksRest; return; }
  applyUpgrade(G, pendingChoices[idx]);
  setModeUI("play");
  updateHUD();
}

function setModeUI(mode) {
  appMode = mode;
  closeGraphicsMenu();
  if (mode !== "play") resetActiveInputs();
  $("screen-start").classList.toggle("active", mode === "start");
  $("screen-upgrade").classList.toggle("active", mode === "upgrade");
  $("screen-pause").classList.toggle("active", mode === "pause");
  $("screen-end").classList.toggle("active", mode === "end" && summaryIn <= 0);
  const playing = mode === "play" || mode === "upgrade" || mode === "pause";
  $("hud").classList.toggle("active", playing);
  $("touch-controls").classList.toggle("active", mode === "play");
  touchDebugEl.classList.toggle("active", touchDebug && mode === "play");
  if (mode === "play") takeMouse(); else giveMouseBack();
}

// choice: { hero: id, map: id, difficulty: id }, all optional: the usual hero and map, and the difficulty that the player has chosen
function startRun(choice) {
  sfx.unlock();
  G = freshState({ difficulty: nextDifficulty, ...choice });
  camYaw = 0; camPitch = 0.44; ahead = 0; hitstopTimer = 0;
  resetActiveInputs();
  autoResolution.startRun();
  updateSlotsUI();
  setModeUI("play");
  showRunTexts();
  showBanner(MAP.intro, "", 2.6);
  updateHUD();
}

// The same hero and map once more. difficulty: an id, if not the one that the player has chosen
function restartRun(difficulty = nextDifficulty) {
  try { startRun({ hero: G.hero.id, map: G.map.id, difficulty }); } catch (err) {
    console.error(err);
    showFatal("The run could not start", describeError(err));
  }
}

// Names and numbers of the current hero, map and difficulty on the start, pause and end screens.
function showRunTexts() {
  const hero = G.hero, boss = BOSS_DEFS[MAP.mainBoss];
  const foes = new Set(MAP.waves.flatMap((w) => Object.keys(w.foes)));
  $("hero-icon").textContent = hero.icon;
  $("hero-name").textContent = `${hero.name} — ${hero.title}`;
  $("hero-weapon").textContent = WEAPONS[hero.weapon].name;
  $("hero-perk").textContent = ` • ${hero.perk} • Passive: `;
  $("hero-passive").textContent = hero.passive;
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  $("map-chips").innerHTML = [
    `1 ${MAP.place[0].toUpperCase() + MAP.place.slice(1)} Map`,
    count(foes.size, "Unique Foe", "Unique Foes"),
    count(MAP.miniBosses.length, "Mini-Boss", "Mini-Bosses"),
    `1 ${boss.phases.length + 1}-Phase Boss`,
  ].map((chip) => `<span class="info-chip">${chip}</span>`).join("");
  $("pause-sub").textContent = `Catch your breath, ${hero.name}.`;
  for (const el of document.querySelectorAll(".run-difficulty")) el.textContent = `Difficulty: ${G.difficulty.name}`; // in the pause and at the end
  $("end-boss-name").textContent = boss.shortName;
}

/* The run is over at once, but one sees the hero fall before the summary covers him. The rules stand still meanwhile. */
const FALL_SHOWN = 0.9; // seconds
let summaryIn = 0;      // so many seconds until the summary comes
function passEnd(dt) {
  if (summaryIn <= 0) return;
  summaryIn -= dt;
  if (summaryIn <= 0) $("screen-end").classList.add("active");
}

function finishRun(won) {
  summaryIn = won ? 0 : FALL_SHOWN;
  $("end-title").textContent = won ? "👑 VICTORY!" : "💀 BONKED!";
  $("end-sub").textContent = won ? `You vanquished ${BOSS_DEFS[MAP.mainBoss].name} and saved ${MAP.name}!` : `${G.hero.name} fell in battle — try another build!`;
  $("end-time").textContent = formatTime(G.elapsed);
  $("end-lvl").textContent = String(G.level);
  $("end-kills").textContent = String(G.kills);
  $("end-gold").textContent = String(G.gold);
  $("end-mini").textContent = `${G.miniBossesDefeated} / ${MAP.miniBosses.length}`;
  $("end-boss").textContent = G.mainBossDefeated ? "Slain!" : G.mainBossSummoned ? "Alive" : "Unchallenged";
  setModeUI("end");
}
