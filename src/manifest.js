"use strict";

/* Every script of the game, in load order, and the loader for it. index.html and all other pages that run the game
   use this list, so a new file needs exactly one line here. Paths start at the folder that holds src/. */
const GAME_FILES = [
  "src/core/math.js",
  "src/core/clock.js",
  "src/core/registry.js",
  "src/audio/sound.js",
  "src/render/mesh-builder.js",
  "src/render/themes.js",
  "src/render/shaders.js",
  "src/render/looks.js",
  "src/render/effect-shaders.js",
  "src/render/engine.js",
  "src/render/auto-resolution.js",
  "src/render/terrain.js",
  "src/render/models.js",
  "src/render/marks.js",
  "src/render/fx.js",
  "src/render/particles.js",
  "src/render/smooth.js",
  "src/render/sight.js",
  "src/render/scene.js",
  "src/render/overlay.js",
  "src/render/minimap.js",
  "src/game/definitions.js",
  "src/game/check-content.js",
  "src/game/state.js",
  "src/game/world.js",
  "src/game/stats.js",
  "src/game/upgrades.js",
  "src/game/effects.js",
  "src/game/combat.js",
  "src/game/pickups.js",
  "src/game/landmarks.js",
  "src/game/weapons.js",
  "src/game/projectiles.js",
  "src/game/hazards.js",
  "src/game/behaviors.js",
  "src/game/enemies.js",
  "src/game/bosses.js",
  "src/game/spawning.js",
  "src/game/player.js",
  "src/game/step.js",
  "src/ui/hud.js",
  "src/ui/modals.js",
  "src/ui/settings.js",
  "src/ui/graphics.js",
  "src/ui/full-screen.js",
  "src/ui/mouse-look.js",
  "src/ui/input.js",
  "src/ui/interruptions.js",
  "src/ui/recorder.js",
  // Content: the formats are in src/game/definitions.js. Within a kind, the order is the order of cards and line-ups.
  "src/content/upgrades.js",
  "src/content/effects.js",
  "src/content/hazards.js",
  "src/content/shots.js",
  "src/content/models/landmarks.js",
  "src/content/models/items.js",
  "src/content/weapons/sword.js",
  "src/content/weapons/firestaff.js",
  "src/content/weapons/banana.js",
  "src/content/weapons/lightning.js",
  "src/content/weapons/aura.js",
  "src/content/heroes/sir-bonk.js",
  "src/content/foes/goblin.js",
  "src/content/foes/archer.js",
  "src/content/foes/golem.js",
  "src/content/bosses/boar.js",
  "src/content/bosses/lich.js",
  "src/content/bosses/king.js",
  "src/content/props/pine-tree.js",
  "src/content/props/rock.js",
  "src/content/maps/sunlit-valley.js",
  "src/content/difficulties.js",
  "src/main.js",
];

// The sandbox (test scenes, model viewer, benchmark), fetched only when the address ends in #sandbox. See src/sandbox/main.js.
const SANDBOX_FILES = [
  "src/sandbox/determinism.js",
  "src/sandbox/scenes.js",
  "src/sandbox/studio.js",
  "src/sandbox/probe.js",
  "src/sandbox/views.js",
  "src/sandbox/measure.js",
  "src/sandbox/compare.js",
  "src/sandbox/benchmark.js",
  "src/sandbox/panel.js",
  "src/sandbox/main.js",
];
const isSandboxAddress = () => /^#sandbox(?![\w-])/.test(location.hash);
const IN_SANDBOX = isSandboxAddress();
// Typing #sandbox behind the address of an open game would not load anything by itself.
window.addEventListener("hashchange", () => { if (isSandboxAddress() !== IN_SANDBOX) location.reload(); });

const GAME_ROOT = new URL("..", document.currentScript.src).href; // works for file:// and for any folder on a server
// "?v=..." from the page, passed on to every file: after a release a browser cannot mix new files with old ones that it
// kept. `node tests/version.js` writes it.
const GAME_VERSION = new URL(document.currentScript.src).search;

/* Loads the game, then `extra` files (relative to the page, for example more content), then calls onReady.
   The browser fetches the files side by side and runs them in order. */
function loadGame(extra = [], onReady = IN_SANDBOX ? () => { init(); Sandbox.start(); } : () => init()) {
  const own = IN_SANDBOX ? [...GAME_FILES, ...SANDBOX_FILES] : GAME_FILES;
  const files = [...own.map((f) => ({ name: f, url: GAME_ROOT + f + GAME_VERSION })), ...extra.map((f) => ({ name: f, url: new URL(f, document.baseURI).href }))];
  let done = 0, failed = false;
  const fail = (...lines) => {
    if (!failed) showFatal("Cuxrosa could not start", ...lines); // later files only trip over the first problem
    failed = true;
  };
  const notLoaded = (name) => fail(`${name} could not be loaded.`, "Reload the page. If that does not help: index.html needs the css and src folders next to it.");
  // A script reports "load" right after it ran, so an error belongs to the first file that is not done yet.
  const onError = (e) => {
    const file = files[done], hidden = !e.filename && location.protocol === "file:"; // there the browser keeps the details to itself
    if (!file || (e.filename !== file.url && !hidden)) return; // not from the game, for example a browser extension
    fail(`${file.name} has an error.`, hidden ? "The browser console says which one." : `Line ${e.lineno}: ${e.message}`);
  };
  window.addEventListener("error", onError);

  // All files share one scope, where a second function with the same name silently replaces the first.
  const browserNames = new Set(Object.keys(window)), declared = new Map(); // name -> { fn, file }
  const findReplaced = (file) => {
    for (const name of Object.keys(window)) {
      if (browserNames.has(name)) continue;
      const fn = window[name], first = declared.get(name);
      if (!first) {
        if (typeof fn !== "function") continue;
        // Only declared functions; what browser extensions assign to window is configurable
        if (!Object.getOwnPropertyDescriptor(window, name).configurable) declared.set(name, { fn, file: file.name });
      } else if (first.fn !== fn) fail(`${file.name} replaces the function ${name}() of ${first.file}.`, `Start the file with "use strict" and wrap its own functions and constants in { }.`);
    }
  };

  for (const file of files) {
    const script = document.createElement("script");
    script.src = file.url;
    script.async = false; // keep the order
    script.onerror = () => notLoaded(file.name);
    script.onload = () => {
      findReplaced(file);
      if (++done < files.length) return;
      window.removeEventListener("error", onError);
      const sheet = document.querySelector("link[data-failed]");
      if (sheet) notLoaded(sheet.getAttribute("href").split("?")[0]);
      if (!failed) onReady();
    };
    document.body.appendChild(script);
  }
}

// Covers the page with a readable message.
function showFatal(title, ...lines) {
  if (document.getElementById("fatal-error")) return; // the first problem is the cause of the others
  const box = document.createElement("div");
  box.id = "fatal-error";
  box.style.cssText = "position:fixed;inset:0;z-index:100;overflow:auto;padding:24px;color:#fff;background:#0f172a;font-family:sans-serif;user-select:text;-webkit-user-select:text";
  for (const [tag, text] of [["h2", title], ...lines.map((l) => ["p", l])]) {
    const el = document.createElement(tag);
    el.textContent = text;
    box.appendChild(el);
  }
  box.addEventListener("selectstart", (e) => e.stopPropagation()); // input.js forbids selecting, but this is worth copying
  document.body.appendChild(box);
  if (document.pointerLockElement) document.exitPointerLock(); // the camera had the mouse
}
