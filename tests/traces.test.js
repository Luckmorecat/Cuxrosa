/* Golden traces: runs the recorded scenarios (lib/scenarios.js) and compares them with golden/*.json.
   Three files per trace, so that an intended change of one kind leaves the others as proof:
     sim  gameplay state      fx  visuals and sounds      ui  texts, cards, banners */
"use strict";
const fs = require("fs");
const path = require("path");
const { launch, openGame } = require("./lib/game.js");

const DIR = path.join(__dirname, "golden");
const goldenFile = (name, kind) => path.join(DIR, `${name}.${kind}.json`);

async function record(browser, game, name, tickWindow) {
  const g = await openGame(browser, game, { frozen: true });
  try {
    const out = await g.page.evaluate(([n, w]) => window.__T.runTrace(n, w), [name, tickWindow]);
    if (g.errors.length) throw new Error("the page reported errors:\n" + g.errors.slice(0, 5).join("\n"));
    return out;
  } finally { await g.close(); }
}

// The part of a recording that goes into one golden file.
function pickKind(rec, kind) {
  const parts = rec.parts.map((p) => ({ name: p.name, ...p[kind] }));
  if (parts.every((p) => !p.cp.length && !p.map)) return null;
  return kind === "ui" ? { parts } : { sections: rec.sectionNames[kind], fields: rec.fields[kind], parts };
}

// JSON with one checkpoint, second or event per line, to keep git diffs readable.
function format(v) {
  const lines = (list, pad) => list.length ? "[\n" + list.map((x) => pad + JSON.stringify(x)).join(",\n") + "]" : "[]";
  const part = (p) => "{" + Object.entries(p).map(([k, x]) => `${JSON.stringify(k)}: ${Array.isArray(x) ? lines(x, "  ") : JSON.stringify(x)}`).join(",\n ") + "}";
  const obj = (o) => "{\n" + Object.entries(o).map(([k, x]) => `  ${JSON.stringify(k)}: ${JSON.stringify(x)}`).join(",\n") + "\n }";
  const head = v.sections ? ` "sections": ${JSON.stringify(v.sections)},\n "fields": ${obj(v.fields)},\n` : "";
  return `{\n${head} "parts": [\n${v.parts.map(part).join(",\n")}\n ]\n}\n`;
}

/* ---------- Finding the first difference ---------- */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const quote = (v) => v === undefined ? "nothing" : typeof v === "string" ? `"${v}"` : JSON.stringify(v);

// Differences between two checkpoints, as "foes[2].x: golden 1.5, now 1.7".
function diffRows(a, b, fields, label = "golden") {
  const out = [];
  for (const sec of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (sec === "t" || sec === "tick" || same(a[sec], b[sec])) continue;
    const ra = a[sec] || [], rb = b[sec] || [];
    if (!Array.isArray(ra) || !Array.isArray(rb)) { out.push(`${sec}: ${label} ${quote(a[sec])}, now ${quote(b[sec])}`); continue; }
    if (ra.length !== rb.length) out.push(`${sec}: ${label} has ${ra.length}, now ${rb.length}`);
    for (let i = 0; i < Math.min(ra.length, rb.length); i++) {
      if (same(ra[i], rb[i])) continue;
      if (typeof ra[i][0] === "string" && fields[sec].join() === "k,v") { // name/value pairs
        out.push(ra[i][0] === rb[i][0] ? `${sec}.${ra[i][0]}: ${label} ${quote(ra[i][1] || 0)}, now ${quote(rb[i][1] || 0)}`
          : `${sec}[${i}]: ${label} ${quote(ra[i][0])}, now ${quote(rb[i][0])}`);
        continue;
      }
      const who = typeof ra[i][0] === "string" && ra.length > 1 ? ` (${ra[i][0]})` : "";
      fields[sec].forEach((f, k) => {
        const x = ra[i][k] ?? 0, y = rb[i][k] ?? 0;
        if (x !== y) out.push(`${sec}[${i}].${f}${who}: ${label} ${quote(x)}, now ${quote(y)}`);
      });
    }
  }
  return out;
}

// Checkpoints store "=" for a section that did not change; put the values back.
function expand(cps) {
  const last = {};
  return cps.map((cp) => {
    const out = {};
    for (const k in cp) out[k] = cp[k] === "=" ? last[k] : (last[k] = cp[k]);
    return out;
  });
}

const some = (list, n = 6) => list.slice(0, n).map((l) => "  " + l).join("\n") + (list.length > n ? `\n  ... and ${list.length - n} more` : "");

// Returns null when equal, else { text, part, second } about the first difference.
function compare(gold, now, kind) {
  if (kind !== "ui" && (!same(gold.sections, now.sections) || !same(gold.fields, now.fields))) {
    return { text: "The list of recorded fields changed (tests/lib/harness.js). Check the change with the old list first, then --update." };
  }
  const names = (x) => x.parts.map((p) => p.name).join(", ");
  if (names(gold) !== names(now)) return { text: `parts differ: golden [${names(gold)}], now [${names(now)}]` };
  for (let i = 0; i < gold.parts.length; i++) {
    const g = gold.parts[i], n = now.parts[i];
    if (same(g, n)) continue;
    const lines = [], where = { part: g.name };
    if (!same(g.map, n.map)) {
      if (Array.isArray(g.map)) {
        const k = g.map.findIndex((l, j) => l !== n.map[j]);
        lines.push(`map: line ${k + 1}: golden "${g.map[k]}", now "${n.map[k]}"`);
      } else lines.push("the generated map differs (the `world` trace shows where)");
    }
    if (g.hash) {
      let s = g.hash.findIndex((h, j) => h !== n.hash[j]);
      if (s < 0 && g.hash.length < n.hash.length) s = g.hash.length;
      if (s >= 0) {
        where.second = s + 1;
        const a = g.hash[s] && g.hash[s].split(" "), b = n.hash[s] && n.hash[s].split(" ");
        lines.push(a && b ? `first differs between t=${s} s and t=${s + 1} s, in: ${gold.sections.filter((_, j) => a[j] !== b[j]).join(", ")}`
          : `${a ? "ends earlier" : "runs longer"} than the golden (at t=${s} s)`);
      }
    }
    if (g.log) {
      const k = [...g.log, null].findIndex((l, j) => l !== (n.log[j] ?? null));
      if (k >= 0) lines.push(`event ${k + 1}:\n  golden ${g.log[k] ?? "(none)"}\n  now    ${n.log[k] ?? "(none)"}`);
    }
    const ga = expand(g.cp), na = expand(n.cp);
    const c = ga.findIndex((cp, j) => !na[j] || !same(cp, na[j]));
    if (c >= 0) {
      if (!na[c] || na[c].t !== ga[c].t) lines.push(`checkpoint ${c + 1}: golden at t=${ga[c].t.toFixed(2)} s, now ${na[c] ? "at t=" + na[c].t.toFixed(2) + " s" : "missing"}`);
      if (na[c]) lines.push(`first differing checkpoint, t=${ga[c].t.toFixed(2)} s:\n${some(diffRows(ga[c], na[c], gold.fields || {}))}`);
    } else if (where.second) lines.push("all readable checkpoint values agree, only the per-tick hash differs");
    return { ...where, text: `part "${g.name}": ${lines.join("\n")}` };
  }
  return null;
}

// With --ref: run both games again and compare every tick of the second in which they part.
async function exactTick(browser, { game, ref }, name, kind, diff) {
  const w = { part: diff.part, from: (diff.second - 1) * 60, to: diff.second * 60 };
  const [a, b] = [await record(browser, ref, name, w), await record(browser, game, name, w)];
  for (let i = 0; i < Math.max(a.ticks.length, b.ticks.length); i++) {
    if (!a.ticks[i] || !b.ticks[i]) return `tick ${w.from + i + 1}: only one of the two games is still running`;
    const d = diffRows(a.ticks[i][kind], b.ticks[i][kind], a.fullFields[kind], "ref");
    if (d.length) return `compared with ${ref}:\nfirst differing tick ${a.ticks[i].tick} (t=${(a.ticks[i].tick / 60).toFixed(3)} s):\n${some(d, 10)}`;
  }
  return `${ref} behaves the same in this second, so it does not match the golden either`;
}

async function list(env) {
  const { game, opt } = env;
  const probe = await launch();
  let names;
  try {
    const { page } = await openGame(probe, game, { frozen: true });
    names = await page.evaluate(() => Object.keys(window.__T.traces));
  } catch (err) {
    return [{ name: "trace:load", async run() { throw err; } }];
  } finally { await probe.close(); }
  return names.map((name) => ({
    name: "trace:" + name,
    async run({ browser }) {
      const rec = await record(browser, game, name);
      const report = [], updated = [];
      for (const kind of opt.kinds) {
        const now = pickKind(rec, kind);
        if (!now) continue;
        const file = goldenFile(name, kind);
        const gold = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
        const diff = gold ? compare(gold, JSON.parse(JSON.stringify(now)), kind) : { text: "no golden file yet, create it with --update" };
        if (!diff) continue;
        if (opt.update) {
          fs.mkdirSync(DIR, { recursive: true });
          fs.writeFileSync(file, format(now));
          updated.push(gold ? `${kind}: ${diff.text}` : `${kind}: new`);
          continue;
        }
        let text = `[${kind}] ${diff.text}`;
        if (diff.second) text += "\n" + (env.ref ? await exactTick(browser, env, name, kind, diff) : "exact tick and field: add --ref <path to a good copy of the game>");
        report.push(text);
      }
      if (report.length) throw new Error(report.join("\n"));
      if (updated.length) return "UPDATED\n" + updated.join("\n").replace(/^/gm, "        ");
      return "";
    },
  }));
}

module.exports = { list };
