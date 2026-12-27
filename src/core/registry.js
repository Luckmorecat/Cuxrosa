"use strict";

/* Checks content definitions the moment they are registered, so that a missing or misspelled field is reported with
   its file, id and field name instead of crashing the game minutes later. The formats are in game/definitions.js. */

// Everything that is wrong with the content. The game does not start while this is not empty (see main.js).
const contentProblems = [];
const contentFiles = new Map(); // definition -> file it came from

function contentProblem(kind, def, text) {
  const message = `${contentFiles.get(def)}: ${kind} "${def && def.id}": ${text}`;
  contentProblems.push(message);
  console.error(message);
  return message;
}

// Where in a file below src/content a mistake was made, as the end of a message. Nothing if the browser does not tell
function lineOf(err) {
  const found = /src\/content\/(?:[^\s?:)]*\/)?([^\s?:)/]+\.js)[^\s:)]*:(\d+)/.exec(String(err && err.stack));
  return found ? ` (${found[1]}, line ${found[2]})` : "";
}

/* ---------- Types ----------
   A type has a name for messages and a check(value, path, say) that reports what is wrong through say(). `convert`
   turns a right value into the form that the game works with. */
const typeOf = (name, ok, convert) => ({ name, ok, convert, check: (v, path, say) => { if (!ok(v)) say(`"${path}" must be ${name}, but it is ${describe(v)}`); } });
const isNumber = (v) => Number.isFinite(v);

const NUMBER = typeOf("a number", isNumber);
const POSITIVE = typeOf("a number above 0", (v) => isNumber(v) && v > 0);
const SHARE = typeOf("a number from 0 to 1", (v) => isNumber(v) && v >= 0 && v <= 1);
const TEXT = typeOf("a text", (v) => typeof v === "string" && v !== "");
const FUNCTION = typeOf("a function", (v) => typeof v === "function");
const FLAG = typeOf("true or false", (v) => typeof v === "boolean");
const isColor = (v) => /^#[0-9a-f]{6}$/i.test(v) || (Array.isArray(v) && v.length === 3 && v.every((c) => c >= 0 && c <= 1));
const COLOR = typeOf(`a colour, "#rrggbb" or [r, g, b] with parts from 0 to 1`, isColor, toRgb);
const RANGE = typeOf("a range [from, to]", (v) => Array.isArray(v) && v.length === 2 && v.every(isNumber) && v[0] <= v[1]);
const PLACE = typeOf("a place [x, y, z]", (v) => Array.isArray(v) && v.length === 3 && v.every(isNumber));
const oneOf = (...values) => typeOf(values.map((v) => `"${v}"`).join(" or "), (v) => values.includes(v));
const listOf = (type) => ({
  name: `a list, each entry ${type.name}`,
  check(v, path, say) {
    if (!Array.isArray(v)) say(`"${path}" must be ${this.name}, but it is ${describe(v)}`);
    else v.forEach((x, i) => type.check(x, `${path}[${i}]`, say));
  },
});
const tableOf = (type) => ({
  name: `an object, each value ${type.name}`,
  check(v, path, say) {
    if (!isPlainObject(v) || !Object.keys(v).length) say(`"${path}" must be ${this.name}, but it is ${describe(v)}`);
    else for (const k in v) type.check(v[k], `${path}.${k}`, say);
  },
});
const group = (format) => ({
  name: "an object",
  check(v, path, say) {
    if (!isPlainObject(v)) say(`"${path}" must be an object, but it is ${describe(v)}`);
    else checkFields(v, format, path + ".", say);
  },
});

const isPlainObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
function describe(v) {
  if (typeof v === "function") return "a function";
  if (typeof v === "number" || v === undefined) return String(v); // JSON has no NaN
  return JSON.stringify(v);
}

/* ---------- Formats ----------
   A format lists the allowed fields: `name: TYPE` for a required one, `name: [TYPE, default]` for an optional one. */
function checkFields(def, format, path, say) {
  for (const key in def) {
    if (key in format) continue;
    const near = nearest(key, Object.keys(format).filter((k) => def[k] === undefined));
    say(`unknown field "${path}${key}"` + (near ? `, did you mean "${near}"?` : ` (known: ${Object.keys(format).join(", ")})`));
  }
  for (const key in format) {
    const optional = Array.isArray(format[key]);
    const type = optional ? format[key][0] : format[key];
    if (def[key] !== undefined) {
      type.check(def[key], path + key, say);
      if (type.convert && type.ok(def[key])) def[key] = type.convert(def[key]);
    } else if (!optional) say(`missing field "${path}${key}" (${type.name})`);
    else if (format[key][1] !== undefined) def[key] = format[key][1];
  }
}

// The file that is being loaded right now.
function currentFile() {
  const script = document.currentScript;
  return script && script.src ? decodeURI(script.src.split("?")[0]).replace(decodeURI(GAME_ROOT), "") : "(not in a file)";
}

// Checks a definition, fills in the defaults and adds it to its table.
function register(kind, table, format, def) {
  contentFiles.set(def, currentFile());
  checkFields(def, format, "", (text) => contentProblem(kind, def, text));
  if (table[def.id]) contentProblem(kind, def, `this id is already taken by ${contentFiles.get(table[def.id])}`);
  else table[def.id] = def;
  return def;
}

/* ---------- Options of building blocks ----------
   The same check for what a definition passes on while the game runs. It throws; updateEnemies() reports the error
   with the foe. An object is checked only once, so one that is used every tick should be a const next to the
   definition, not written out inside update(). */
const checkedOptions = new WeakSet();

function checkOptions(block, options, format) {
  if (checkedOptions.has(options)) return options;
  if (!isPlainObject(options)) throw new Error(`${block}() needs an object { ${Object.keys(format).join(", ")} }, but it got ${describe(options)}`);
  const wrong = [];
  checkFields(options, format, "", (text) => wrong.push(text));
  if (wrong.length) throw new Error(`${block}(): ${wrong.join("; ")}`);
  checkedOptions.add(options);
  return options;
}

// For plain arguments: every value in `args` must be a number.
function checkNumbers(block, args) {
  for (const name in args) if (!isNumber(args[name])) throw new Error(`${block}(): "${name}" must be a number, but it is ${describe(args[name])}`);
}

function nearest(word, candidates) {
  let best = null, bestD = Math.max(2, Math.floor(word.length / 3)) + 1;
  for (const c of candidates) {
    const d = editDistance(word.toLowerCase(), c.toLowerCase());
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}
function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
