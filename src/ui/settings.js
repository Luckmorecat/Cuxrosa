"use strict";

/* The settings of the player and the buttons that change them. What was chosen is kept in the browser, except in the sandbox:
   there everything starts the same for everyone, and nothing is kept.

   One entry per setting. A new one needs nothing else, apart from a button that calls choose("id", value).
     usual()   the value for those who have not chosen one. It is not kept, so a better one can come with a later version
     valid(v)  is this a value? What a browser has kept can be damaged, or from another version of the game
     use(v)    puts it into effect and shows it on the buttons */
const SETTINGS = {
  quality: {
    usual: () => "high",
    valid: (v) => Object.keys(QUALITIES).includes(v),
    use: useQuality,
  },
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
    },
  },
};

const SETTINGS_KEY = "cuxrosa.settings.v1"; // another number if old values can no longer be understood
let chosen = {}; // setting -> value, only what the player has chosen

// Called once at the start. Browsers can forbid access to the storage, and then throw even when it is only looked at.
function useSettings() {
  let kept = null;
  if (!IN_SANDBOX) try { kept = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch (_) { /* start with the usual values */ }
  chosen = {};
  for (const id in SETTINGS) {
    if (kept && SETTINGS[id].valid(kept[id])) chosen[id] = kept[id];
    SETTINGS[id].use(id in chosen ? chosen[id] : SETTINGS[id].usual());
  }
}

function choose(id, value) {
  SETTINGS[id].use(value);
  chosen[id] = value;
  if (!IN_SANDBOX) try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(chosen)); } catch (_) { /* it lasts until the page is closed */ }
}

/* ---------- Graphics ---------- */
// In the order in which the buttons step through them. The sandbox and the benchmark offer every entry.
const QUALITIES = {
  high: { label: "High", short: "HI" },
  low: { label: "Low", short: "LO" },
};

function toggleQuality() {
  const ids = Object.keys(QUALITIES);
  choose("quality", ids[(ids.indexOf(engine.quality) + 1) % ids.length]);
}

function useQuality(id) {
  engine.setQuality(id);
  resizeFx();
  const { label, short } = QUALITIES[id];
  $("btn-gfx").textContent = short;
  $("btn-start-gfx").textContent = `Graphics: ${label}`;
  $("btn-pause-gfx").textContent = `Graphics: ${label}`;
}

/* ---------- Sound ---------- */
const SVG_SFX_ON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1A9 9 0 0 0 14 3.2z"/></svg>`;
const SVG_SFX_OFF = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3l3.3-3.3-1.4-1.4L15.1 10.6l-3.3-3.3-1.4 1.4 3.3 3.3-3.3 3.3 1.4 1.4 3.3-3.3 3.3 3.3 1.4-1.4L16.5 12z"/></svg>`;

function toggleMute() {
  sfx.unlock();
  choose("sound", sfx.muted);
}
