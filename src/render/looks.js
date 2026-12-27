"use strict";

/* The graphics settings: what can be chosen, the presets, and what a choice means for the renderer. The menu, the storage
   (both in ui/graphics.js), the sandbox and the tests go through these tables, so a new option or preset needs one entry here.

   They only change the picture. Fog, foes, hit areas and everything that warns of danger are the same in all of them.

   An option:
     title, help   for the menu. help: one short line that everybody understands, with what it costs
     values        [value, title] each. Browsers keep the values, so an old one must not get another meaning
     use(look, v)  writes what the renderer reads for it, see lookOf(). Without it, somebody else looks at the value */
const isTouchDevice = () => Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
const LINES_END = 55; // metres away, there dark outlines have faded
const GRAPHICS = {
  res: {
    title: "Resolution", help: "Sharper picture. Costs the most.",
    values: [[1, "1×"], [1.5, "1.5×"], [2, "2×"]],
    // Pixels of the canvas per pixel of the page, and on the whole canvas. The second one is for tablets and large windows. On a
    // computer 1x has more, because a large monitor shows how blurred it is, and it has the power
    use(look, v) { look.pixelRatio = v; look.mostPixels = { 1: isTouchDevice() ? 1e6 : 1.4e6, 1.5: 1.6e6, 2: 2.6e6 }[v]; },
  },
  fx: {
    title: "Effects", help: "Richer hits and blasts. Costs a little.",
    values: [["basic", "Basic"], ["rich", "Rich"], ["max", "Max"]],
    use(look, v) { look.effects = ["basic", "rich", "max"].indexOf(v); },
  },
  aa: {
    title: "Smooth edges", help: "No jagged edges. Costs a lot on some phones.",
    values: [[false, "Off"], [true, "On"]],
    use(look, v) { look.antialias = v; },
  },
  shade: {
    title: "Shading", help: "Rich colours, fine ground and clouds. Costs a lot.",
    values: [["simple", "Simple"], ["full", "Full"]],
    use(look, v) { look.defines = v === "full" ? ["FANCY", "GRADE", "CLOUDS"] : []; }, // switches of the programs, see shaders.js
  },
  /* lines, shadows: for characters (with shots and pickups) and for things that stand around, up to that many metres away.
     Outlines that say something, like that of an elite, are there at any distance and also without the others, see scene.js */
  outline: {
    title: "Outlines", help: "Dark lines around things. Costs little.",
    values: [["off", "Off"], ["characters", "Figures"], ["all", "All"]],
    use(look, v) { look.lines = { character: v === "off" ? 0 : LINES_END, thing: v === "all" ? LINES_END : 0 }; },
  },
  shadow: {
    title: "Shadows", help: "Below figures or everything. Costs little.",
    values: [["characters", "Figures"], ["all", "All"]],
    use(look, v) { look.shadows = { character: Infinity, thing: v === "all" ? 60 : 0 }; },
  },
  auto: { // see auto-resolution.js
    title: "Automatic resolution", help: "Fewer pixels while the game stutters.",
    values: [[false, "Off"], [true, "On"]],
  },
};

// The presets, in the order in which the button in the game goes through them. short: for that button
const QUALITIES = {
  low: {
    label: "Low", short: "LOW", help: "For older phones.",
    values: { res: 1, aa: false, shade: "simple", outline: "characters", shadow: "characters", fx: "basic", auto: true },
  },
  medium: {
    label: "Medium", short: "MED", help: "For most phones and tablets.",
    values: { res: 1.5, aa: true, shade: "full", outline: "characters", shadow: "all", fx: "rich", auto: true },
  },
  high: {
    label: "High", short: "HIGH", help: "For computers and strong phones.",
    values: { res: 2, aa: true, shade: "full", outline: "all", shadow: "all", fx: "max", auto: true },
  },
};
const CUSTOM = { label: "Custom", short: "OWN", help: "Your own mix. A preset sets everything back." };

const isGraphicsValue = (id, v) => GRAPHICS[id].values.some(([known]) => known === v);

// The preset that has exactly these values, else "custom"
const qualityOf = (values) => Object.keys(QUALITIES).find((q) => Object.keys(GRAPHICS).every((id) => QUALITIES[q].values[id] === values[id])) || "custom";

/* What the renderer reads for every picture:
     pixelRatio, mostPixels   the size of the canvas          antialias   smooth edges, needs a new canvas
     defines                  switches of the programs        lines, shadows   { character, thing } in metres
     effects                  0 basic, 1 rich, 2 max */
function lookOf(values) {
  const look = {};
  for (const id in GRAPHICS) if (GRAPHICS[id].use) GRAPHICS[id].use(look, values[id]);
  return look;
}
