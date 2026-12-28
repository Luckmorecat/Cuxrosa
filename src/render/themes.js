"use strict";

/* Light and colours of the moment. A map describes them for normal play, the final swarm and the boss fight (THEME in
   game/definitions.js); from one to the next they change softly. */

// What a map leaves out. A theme takes it from the `day` of its map first, then from here.
const USUAL_THEME = {
  sky: [0.62, 0.85, 0.96], sun: [0.45, 0.8, 0.4], sunColor: [1, 0.96, 0.81], cloudColor: [1, 1, 1],
  light: [0.86, 0.83, 0.74], shade: [0.42, 0.45, 0.6], skyLight: [0.26, 0.31, 0.38], groundLight: [0.17, 0.2, 0.16], rim: [0.42, 0.44, 0.38],
  saturation: 1.06, contrast: 1.03, corners: 0.12,
};
const THEME_COLORS = ["sky", "skyTop", "sun", "sunColor", "cloudColor", "light", "shade", "skyLight", "groundLight", "rim"];
const THEME_NUMBERS = ["saturation", "contrast", "corners"];
const THEME_SIZE = THEME_COLORS.length * 3 + THEME_NUMBERS.length;

// One theme as a row of numbers, in the order of the two lists.
function packTheme(theme, day) {
  const given = (t) => Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined));
  const all = { ...USUAL_THEME, ...given(day), ...given(theme) }, row = new Float32Array(THEME_SIZE);
  if (!theme.skyTop) all.skyTop = [theme.sky[0] * 0.42, theme.sky[1] * 0.7, theme.sky[2] * 0.95]; // deeper than at the horizon
  all.sun = unit3(all.sun);
  THEME_COLORS.forEach((key, i) => row.set(all[key], i * 3));
  THEME_NUMBERS.forEach((key, i) => { row[THEME_COLORS.length * 3 + i] = all[key]; });
  return row;
}

const packedThemes = new WeakMap(); // theme -> { day, row }
const lighting = {
  now: new Float32Array(THEME_SIZE),
  sun: new Float32Array(3), // the direction to it. In `now` it is too short half-way between two themes
  version: 0,  // grows whenever `now` changes: programs only get it then
  run: null,   // the state of the last picture
  time: 0,     // and its fxTime

  // `name`: day, swarm or boss
  update(name) {
    const { themes } = MAP, theme = themes[name], { now } = this;
    let packed = packedThemes.get(theme);
    if (!packed || packed.day !== themes.day) packedThemes.set(theme, packed = { day: themes.day, row: packTheme(theme, themes.day) });
    const wanted = packed.row;
    // Most of the way within 1.5 s. A new run starts with its own light at once
    const share = this.run === G ? 1 - Math.exp(-Math.max(0, fxTime - this.time) * 2.2) : 1;
    this.run = G; this.time = fxTime;
    let furthest = 0;
    for (let i = 0; i < THEME_SIZE; i++) furthest = Math.max(furthest, Math.abs(wanted[i] - now[i]));
    if (!furthest || !share) return;
    for (let i = 0; i < THEME_SIZE; i++) now[i] = furthest < 1e-3 ? wanted[i] : now[i] + (wanted[i] - now[i]) * share;
    const at = THEME_COLORS.indexOf("sun") * 3, l = Math.hypot(now[at], now[at + 1], now[at + 2]) || 1;
    for (let k = 0; k < 3; k++) this.sun[k] = now[at + k] / l;
    this.version++;
  },
};
