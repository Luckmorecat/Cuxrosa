"use strict";

/* The settings of the player and the buttons that change them. What was chosen is kept in the browser, except in the sandbox:
   there everything starts the same for everyone, and nothing is kept. The graphics have a file of their own, graphics.js.

   One entry per setting. A new one needs nothing else, apart from a button that calls choose("id", value).
     usual()   the value for those who have not chosen one. It is not kept, so a better one can come with a later version
     valid(v)  is this a value? What a browser has kept can be damaged, or from another version of the game
     use(v)    puts it into effect and shows it on the buttons */
const SETTINGS = {
  sound: {
    usual: () => true,
    valid: (v) => typeof v === "boolean",
    use(on) {
      sfx.muted = !on;
      $("btn-sfx").innerHTML = on ? SVG_SFX_ON : SVG_SFX_OFF;
      for (const id of ["btn-start-sfx", "btn-pause-sfx"]) $(id).textContent = `Sound: ${on ? "On" : "Off"}`;
    },
  },
  // Does the camera turn with the hero? Usual on touch screens, where no hand is free for it
  autoCam: {
    usual: () => Boolean((window.matchMedia && window.matchMedia("(pointer: coarse)").matches) || (navigator.maxTouchPoints > 0)),
    valid: (v) => typeof v === "boolean",
    use(on) {
      autoCam = on;
      camManualCooldown = 0;
      $("btn-cam").textContent = on ? "AUTO" : "FREE";
      $("btn-pause-cam").textContent = `Camera: ${on ? "Auto" : "Free"}`;
    },
  },
  // How fast the mouse turns the camera, or not at all, see mouse-look.js
  mouse: {
    usual: () => MOUSE_SPEEDS[0].id,
    valid: (v) => MOUSE_SPEEDS.some(({ id }) => id === v),
    use(v) {
      mouseSpeed = MOUSE_SPEEDS.find(({ id }) => id === v);
      forgetRefusals();
    },
  },
  // Of the next run. The one that is going on keeps its own, see G.difficulty
  difficulty: {
    usual: () => DEFAULT_RUN.difficulty,
    valid: (v) => Object.keys(DIFFICULTIES).includes(v),
    use(id) {
      nextDifficulty = id;
      showDifficulty();
    },
  },
};

const SETTINGS_KEY = "cuxrosa.settings.v1"; // another number if old values can no longer be understood
let chosen = {}; // setting -> value, only what the player has chosen

// Called once at the start.
function useSettings() {
  const kept = readKept(SETTINGS_KEY);
  chosen = {};
  for (const id in SETTINGS) {
    if (SETTINGS[id].valid(kept[id])) chosen[id] = kept[id];
    SETTINGS[id].use(id in chosen ? chosen[id] : SETTINGS[id].usual());
  }
  startGraphics(kept.quality); // until the graphics got a key of their own, their setting was here
}

function choose(id, value) {
  SETTINGS[id].use(value);
  chosen[id] = value;
  keep(SETTINGS_KEY, chosen);
}

/* What the browser keeps under a key, {} if there is nothing or nothing usable. Browsers can forbid access to the storage, and
   then throw even when it is only looked at. */
function readKept(key) {
  if (IN_SANDBOX) return {};
  try { return Object(JSON.parse(localStorage.getItem(key))); } catch (_) { return {}; }
}
function keep(key, value) {
  if (!IN_SANDBOX) try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* it lasts until the page is closed */ }
}

/* ---------- Sound ---------- */
const SVG_SFX_ON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1A9 9 0 0 0 14 3.2z"/></svg>`;
const SVG_SFX_OFF = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3l3.3-3.3-1.4-1.4L15.1 10.6l-3.3-3.3-1.4 1.4 3.3 3.3-3.3 3.3 1.4 1.4 3.3-3.3 3.3 3.3 1.4-1.4L16.5 12z"/></svg>`;

function toggleMute() {
  sfx.unlock();
  choose("sound", sfx.muted);
}

/* ---------- Difficulty ----------
   The same choice above both buttons that start a run: the start screen is only seen once. Radio buttons as in the menu of the
   graphics, so Tab and the arrows work, and screen readers know them. */
function showDifficulty() {
  for (const [place, title] of [["start-difficulty", "Difficulty"], ["next-difficulty", "Difficulty of the next run"]]) {
    const box = $(place);
    if (!box.childElementCount) {
      box.innerHTML = `
        <div class="gfx-picks" role="radiogroup" aria-label="${title}" aria-describedby="${place}-help">${Object.values(DIFFICULTIES).map(({ id, name }) => (
          `<label><input type="radio" name="${place}" value="${id}"><span>${name}</span></label>`)).join("")}</div>
        <p class="gfx-help" id="${place}-help" role="status"></p>`;
      box.addEventListener("change", ({ target }) => choose("difficulty", target.value));
    }
    for (const input of box.querySelectorAll("input")) input.checked = input.value === nextDifficulty;
    $(`${place}-help`).textContent = DIFFICULTIES[nextDifficulty]?.help; // if there is none, freshState() says which there are
  }
}
