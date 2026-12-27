"use strict";

/* The graphics settings of the player: which ones are in use, what the browser keeps of them, the first choice for a new device,
   and the menu. What there is to choose stands in render/looks.js. */

const autoResolution = new AutoResolution((scale) => engine.setScale(scale));

/* What the browser keeps, once the player has chosen something:
     { v: 1, preset: "low" | "medium" | "high" | "custom", res, aa, shade... }
   The options are the player's own mix. They stay when a preset is chosen, so that there is a way back to them; before the first
   own mix they are missing. */
const GRAPHICS_KEY = "cuxrosa.gfx";
let ownGraphics = null;

function useGraphics(values) {
  const before = engine.graphics;
  engine.setGraphics(values);
  if (engine.quality === "custom") ownGraphics = values;
  // A new resolution shows as it is. After other changes the size that was found goes on, else the picture would jump each time
  autoResolution.restart(values.auto && !IN_SANDBOX, Boolean(before) && before.res === values.res);
  showGraphics();
}
function chooseGraphics(values) {
  useGraphics(values);
  keep(GRAPHICS_KEY, { v: 1, preset: engine.quality, ...ownGraphics });
}
const chooseOption = (id, value) => chooseGraphics({ ...engine.graphics, [id]: value });

// earlier: "high" or "low", what players of older versions have chosen
function startGraphics(earlier) {
  const kept = readKept(GRAPHICS_KEY), known = (q) => Object.keys(QUALITIES).includes(q);
  const own = Object.keys(GRAPHICS).filter((id) => isGraphicsValue(id, kept[id]));
  let usual = null; // only asked for when it is needed
  const presetFor = (q) => QUALITIES[known(q) ? q : usual || (usual = IN_SANDBOX ? "high" : suitableQuality())].values;
  let mix = null;
  if (own.length) {
    mix = { ...presetFor(kept.preset) }; // what is missing or damaged is as in the preset
    for (const id of own) mix[id] = kept[id];
  }
  ownGraphics = mix && qualityOf(mix) === "custom" ? mix : null;
  if (known(kept.preset)) useGraphics(presetFor(kept.preset));
  else if (mix) useGraphics(mix);
  else if (known(earlier)) chooseGraphics(presetFor(earlier));
  else useGraphics(presetFor()); // not kept, so a better first choice can come with a later version
}

/* ---------- First launch ----------
   Which preset a device can probably draw. It has a context of its own for the questions, because the one of the game cannot be
   opened before it is known whether it needs smooth edges. */
function suitableQuality() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
  if (!gl) return "low"; // the engine will tell the player
  try {
    const fine = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT); // null if the context is lost already
    let card = String(gl.getParameter(gl.RENDERER));
    if (card === "WebKit WebGL") { // Chrome and Safari hide the name there. Firefox does not, and warns about the extension
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      if (info) card = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    }
    if (/swiftshader|llvmpipe|software|basic render/i.test(card) || !fine || !fine.precision || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return "low";
  } finally {
    const away = gl.getExtension("WEBGL_lose_context"); // browsers allow only some contexts, and phones have little memory
    if (away) away.loseContext();
  }
  if (!isTouchDevice()) return "high";
  // Only Chrome tells the memory, in GB, and only over https. An iPhone starts with Medium
  const { deviceMemory: memory, hardwareConcurrency: cores } = navigator;
  return memory !== undefined && (memory <= 3 || (cores || 8) <= 4) ? "low" : "medium";
}

/* ---------- Buttons ---------- */
// The one in the game: through the presets, and the player's own mix if there is one
function nextQuality() {
  const all = [...Object.keys(QUALITIES), ...(ownGraphics ? ["custom"] : [])];
  choosePreset(all[(all.indexOf(engine.quality) + 1) % all.length]);
}
function choosePreset(q) { chooseGraphics(q === "custom" ? ownGraphics : QUALITIES[q].values); }

function showGraphics() {
  const { label, short } = QUALITIES[engine.quality] || CUSTOM;
  $("btn-gfx").textContent = short;
  $("btn-gfx").setAttribute("aria-label", `Graphics: ${label}`);
  for (const id of ["btn-start-gfx", "btn-pause-gfx"]) $(id).textContent = `Graphics: ${label}`;
  showCanvasSize();
}

/* ---------- Menu ----------
   It lies beside or below the picture, which goes on behind it and shows every change at once. Radio buttons, because browsers
   and screen readers know how to work with them: Tab goes from option to option, the arrows change it. */
const graphicsMenuIsOpen = () => document.body.classList.contains("graphics-open");
let graphicsOpener = null; // gets the focus back

function openGraphicsMenu(e) {
  graphicsOpener = e.currentTarget;
  if (!$("graphics-list").childElementCount) buildGraphicsMenu();
  document.body.classList.add("graphics-open"); // css/game.css hides everything else
  $("graphics-tip").hidden = appMode !== "start";
  refreshGraphicsMenu();
  $("graphics-list").scrollTop = 0;
  $("graphics-list").querySelector("input:checked").focus({ preventScroll: true });
}
function closeGraphicsMenu() {
  if (!graphicsMenuIsOpen()) return;
  document.body.classList.remove("graphics-open");
  if (graphicsOpener) graphicsOpener.focus({ preventScroll: true });
}

const PRESET_CHOICES = Object.entries({ ...QUALITIES, custom: CUSTOM }).map(([q, { label }]) => [q, label]);

function buildGraphicsMenu() {
  // One row. The value of a button is its number in the list
  const row = (id, title, help, values) => `
    <div class="gfx-row" id="gfx-${id}" role="radiogroup" aria-labelledby="gfx-${id}-title" aria-describedby="gfx-${id}-help">
      <span class="gfx-title" id="gfx-${id}-title">${title}</span>
      <div class="gfx-picks">${values.map(([, text], i) => `<label><input type="radio" name="gfx-${id}" value="${i}"><span>${text}</span></label>`).join("")}</div>
      <p class="gfx-help" id="gfx-${id}-help">${help}</p>
    </div>`;
  $("graphics-list").innerHTML = row("preset", "Preset", "", PRESET_CHOICES)
    + `<p class="gfx-help" id="graphics-tip">Easier to judge in a run, from the pause screen.</p>`
    + Object.entries(GRAPHICS).map(([id, { title, help, values }]) => row(id, title, help, values)).join("");
  $("gfx-preset-help").setAttribute("role", "status"); // read out when another option makes it Custom
  $("graphics-list").addEventListener("change", ({ target }) => {
    const id = target.name.replace("gfx-", ""), i = Number(target.value);
    if (id === "preset") choosePreset(PRESET_CHOICES[i][0]); else chooseOption(id, GRAPHICS[id].values[i][0]);
  });
}

// Also after the window was resized or the phone was turned
function showCanvasSize() { if (graphicsMenuIsOpen()) refreshGraphicsMenu(); }
function refreshGraphicsMenu() {
  const { quality, graphics, canvas, look, smooth } = engine;
  const check = (id, values, value) => values.forEach(([v], i) => {
    const input = $(`gfx-${id}`).querySelectorAll("input")[i];
    input.checked = v === value;
    if (v === "custom") input.disabled = !ownGraphics;
  });
  check("preset", PRESET_CHOICES, quality);
  for (const id in GRAPHICS) check(id, GRAPHICS[id].values, graphics[id]);
  $("gfx-preset-help").textContent = (QUALITIES[quality] || CUSTOM).help;
  const all = canvas.width >= Math.floor(window.innerWidth * (window.devicePixelRatio || 1));
  $("gfx-res-help").textContent = `${GRAPHICS.res.help} Now ${canvas.width} × ${canvas.height}${all ? ", full size" : ""}.`;
  $("gfx-aa-help").textContent = smooth === look.antialias ? GRAPHICS.aa.help : "The browser cannot change this now. It will when you open the game again.";
}
