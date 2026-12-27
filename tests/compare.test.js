/* The maths of the benchmark with made-up measurements (compare:*). Needs no browser. See src/sandbox/measure.js and compare.js. */
"use strict";
const assert = require("assert");
const { summarize, mergeResults, readResult, compare, benchText, METRICS, FORMAT, VERSION } = require("./lib/results.js");

const TIMES = Object.keys(METRICS).filter((id) => !METRICS[id].count && !METRICS[id].shown);

function random(seed) { // 0 to 1, always the same row for a seed
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.about = (v, spread) => v * (1 + spread * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())); // bell curve
  return next;
}

/* A run as the benchmark would measure it. o: hz, late (share of frames that miss a picture of the display), step, render, gpu (ms),
   clock (its smallest step in ms), visits, frames. The computer is a little faster or slower in every run, visit and frame. */
function madeUpRun(seed, o = {}) {
  const { hz = 60, late = 0.1, step = 0.4, render = 1.2, gpu = 3, clock = 0.1, visits = 3, frames = 50, scenes = 14 } = o;
  const r = random(seed), display = 1000 / hz, machine = Math.max(0.5, r.about(1, 0.04));
  let now = 0;
  const read = () => Math.floor(now / clock) * clock;
  const timed = (ms) => { const a = read(); now += ms; const b = read(); now += r() * clock; return b - a; };
  const cells = Array.from({ length: scenes }, (_, i) => {
    const list = Array.from({ length: visits }, () => {
      const pace = machine * Math.max(0.5, r.about(1, 0.03)), visit = { frames: [], step: 0, render: 0, full: 0, waits: 0 };
      for (let k = 0; k < frames; k++) {
        visit.frames.push(display * (r() < late * pace ? 2 : 1) + (r() - 0.5) * 0.2);
        visit.step += timed(r.about(step * pace, 0.2));
        visit.render += timed(r.about(render * pace, 0.2));
      }
      visit.waits = Math.max(8, Math.ceil(40 / gpu));
      visit.full = timed(gpu * pace * visit.waits);
      return visit;
    });
    const counts = { draws: { median: 100 + i, max: 100 + i }, calls: { median: 900, max: 900 } };
    return { quality: "high", scene: `s${i}`, title: `Scene ${i}`, canvas: [1280, 720], ...summarize(list, display, clock), counts, objects: {} };
  });
  return {
    format: FORMAT, v: VERSION, date: "2026-01-02T03:04:05.000Z", game: "0", length: "full", load: 1, pace: "display", disturbed: [], foes: ["a", "b"],
    presets: { high: { res: 2, aa: true, shade: "full" } },
    device: { gpu: "Some card", software: false, browser: "Chrome/1", cores: 8, window: [1280, 720], pixelRatio: 1, clockStep: clock, display },
    cells,
  };
}
const copy = (x) => JSON.parse(JSON.stringify(x));
// How many marks of these kinds there are: { better, worse }
function marks(now, old, ids = Object.keys(METRICS)) {
  const all = compare(now, old).rows.flatMap((row) => ids.map((id) => row.metrics[id].verdict));
  return { better: all.filter((v) => v === "better").length, worse: all.filter((v) => v === "worse").length };
}
const total = ({ better, worse }) => better + worse;

module.exports = [
  {
    name: "compare:same-game-is-not-marked",
    run() {
      const kinds = {
        "full run": {}, "short run": { visits: 2, frames: 25 }, "clock of 1 ms": { clock: 1, step: 0.3, render: 0.8, gpu: 2 },
        "90 Hz with many late frames": { hz: 90, late: 0.45 }, "120 Hz": { hz: 120, late: 0.02 }, "no late frames": { late: 0 },
      };
      const told = [];
      for (const [name, o] of Object.entries(kinds)) {
        let wrong = 0, overall = 0;
        const pairs = 40;
        for (let i = 0; i < pairs; i++) {
          const [now, old] = [madeUpRun(i * 2 + 1, o), madeUpRun(i * 2 + 2, o)];
          wrong += total(marks(now, old));
          overall += (compare(now, old).summary.match(/\((WORSE|better)\)/g) || []).length;
        }
        const chances = pairs * 14 * TIMES.length;
        assert(wrong <= chances * 0.006, `${name}: ${wrong} of ${chances} times are marked although it is the same game`);
        assert(overall <= 1, `${name}: ${overall} wrong marks over all scenes in ${pairs} pairs`);
        told.push(`${wrong}`);
      }
      return `${told.join(", ")} wrong marks in 40 pairs of runs each`;
    },
  },
  {
    name: "compare:finds-differences",
    run() {
      const slower = { step: 0.4 * 1.25, render: 1.2 * 1.25, gpu: 3 * 1.25 };
      let found = 0, overall = 0;
      for (let i = 0; i < 40; i++) {
        const now = madeUpRun(100 + i, slower), old = madeUpRun(200 + i);
        const { worse, better } = marks(now, old, ["step", "render", "full"]);
        assert.strictEqual(better, 0);
        found += worse / (3 * 14 * 40);
        overall += (compare(now, old).summary.match(/\(WORSE\)/g) || []).length / (3 * 40);
      }
      assert(found > 0.6, `25% slower is found in only ${(found * 100).toFixed(0)}% of the scenes`);
      assert(overall > 0.75, `25% slower is found over all scenes in only ${(overall * 100).toFixed(0)}% of the runs`);
      // A large share of next to nothing is not a difference: 0.01 ms
      const tiny = { step: 0.04, clock: 0.001 };
      assert(!/CPU step [^,.]*\((WORSE|better)\)/.test(compare(madeUpRun(1, { ...tiny, step: 0.05 }), madeUpRun(2, tiny)).summary));
      // From 5% to 35% late frames
      assert.deepStrictEqual(marks(madeUpRun(1, { late: 0.35 }), madeUpRun(2, { late: 0.05 }), ["dropped", "over16"]), { better: 0, worse: 28 });
      assert.deepStrictEqual(marks(madeUpRun(1, { late: 0.05 }), madeUpRun(2, { late: 0.6 }), ["frame", "dropped"]), { better: 28, worse: 0 });
      // A single draw call more, and nothing else
      const more = madeUpRun(3), [cell] = more.cells;
      const old = copy(more);
      cell.counts.draws.max++;
      assert.deepStrictEqual(marks(more, old), { better: 0, worse: 1 });
      assert(/Times: no clear difference\. Counts: 1 worse\./.test(benchText(more, old)));
      return `25% slower is found in ${(found * 100).toFixed(0)}% of the scenes, over all scenes in ${(overall * 100).toFixed(0)}% of the runs`;
    },
  },
  {
    name: "compare:dropped-frames-show",
    run() {
      // A display with 90 Hz, 28 of 100 frames take two pictures
      const ms = 1000 / 90, frames = Array.from({ length: 100 }, (_, i) => i % 25 < 7 ? 2 * ms : ms);
      const visit = { frames, step: 10, render: 20, full: 24, waits: 8 }, r = summarize([visit, visit, visit], ms, 0.1);
      const near = (a, b, what) => assert(Math.abs(a - b) < 1e-9, `${what}: ${a}, not ${b}`);
      near(r.values.frame.value, ms * 1.28, "average");
      near(r.values.dropped.value, 28 / 128, "dropped");
      near(r.values.over16.value, 0.28, "over 16.7 ms");
      near(r.values.over33.value, 0, "over 33 ms");
      near(r.values.full.value, 3, "Draw+GPU");
      near(r.values.step.value, 0.1, "step");
      assert.strictEqual(r.capped, false, "that is not the limit of the display");
      const smooth = summarize([{ ...visit, frames: frames.map(() => ms + 0.05) }], ms, 0.1);
      assert.deepStrictEqual([smooth.capped, smooth.values.dropped.value], [true, 0]);
    },
  },
  {
    name: "compare:needs-the-same-conditions",
    run() {
      const old = madeUpRun(1), slow = () => madeUpRun(2, { render: 6, gpu: 12 });
      assert(marks(slow(), old, TIMES).worse > 20);
      const changes = {
        length: (r) => { r.length = "short"; }, disturbed: (r) => { r.disturbed = ["the page was hidden"]; }, hidden: (r) => { r.device.display = 33.3; },
        browser: (r) => { r.device.browser = "Firefox/1"; }, gpu: (r) => { r.device.gpu = "Another card"; }, load: (r) => { r.load = 4; },
        window: (r) => { r.device.window = [720, 1280]; }, foes: (r) => { r.foes = ["a", "b", "c"]; },
      };
      for (const [name, change] of Object.entries(changes)) {
        const now = slow();
        change(now);
        now.cells[0].counts.draws.max += 5;
        const { obstacles, summary } = compare(now, old), counts = !["window", "foes"].includes(name);
        assert.strictEqual(total(marks(now, old, TIMES)), 0, `${name}: times are marked`);
        assert.strictEqual(marks(now, old, ["draws"]).worse, counts ? 1 : 0, `${name}: draw calls`);
        assert.strictEqual(obstacles.times.length, 1, `${name}: ${obstacles.times}`);
        assert(/Times: not comparable/.test(summary) && benchText(now, old).includes(obstacles.times[0]), name);
      }
      // Seen only once: nothing is known about the noise
      assert.strictEqual(total(marks(madeUpRun(2, { render: 6, visits: 1 }), old, ["render"])), 0);
    },
  },
  {
    name: "compare:other-presets", // a graphics setting that is not what it was before: only that one is left out, and the text says why
    run() {
      const both = (seed, o) => { // with a second setting
        const r = madeUpRun(seed, o);
        r.cells = r.cells.flatMap((cell) => [cell, { ...copy(cell), quality: "low", canvas: [640, 360] }]);
        r.presets.low = { res: 1, aa: false, shade: "simple" };
        for (const cell of r.cells) cell.counts.draws.max += seed; // so that a comparison would show
        return r;
      };
      const old = both(1), now = (change) => { const r = both(2, { render: 6, gpu: 12 }); change(r); return r; };
      const seen = (r, before = old) => {
        const { rows, changed } = compare(r, before), of = (q, id) => rows.some((row) => row.cell.quality === q && row.metrics[id].verdict);
        assert(changed.every((text) => benchText(r, before).includes(text)));
        return [changed, of("high", "render"), of("high", "draws"), of("low", "render"), of("low", "draws")];
      };
      assert.deepStrictEqual(seen(now(() => {})), [[], true, true, true, true]);
      assert.deepStrictEqual(seen(now((r) => { r.presets.high.shade = "simple"; })),
        [["Graphics high: nothing is comparable, shade full before, simple now"], false, false, true, true]);
      assert.deepStrictEqual(seen(now((r) => { delete r.presets.high.aa; })),
        [["Graphics high: nothing is comparable, aa true before, unknown now"], false, false, true, true]);
      // Another resolution costs time and nothing else. It counts what the canvas is, for a small display may not notice
      assert.deepStrictEqual(seen(now((r) => { r.presets.high.res = 3; })), [[], true, true, true, true]);
      assert.deepStrictEqual(seen(now((r) => { for (const c of r.cells) if (c.quality === "high") c.canvas = [1920, 1080]; })),
        [["Graphics high: times are not comparable, canvas 1280 x 720 before, 1920 x 1080 now"], false, true, true, true]);
      // Results from before the presets were noted
      const older = copy(old);
      delete older.presets;
      assert.deepStrictEqual(seen(now(() => {}), readResult(older)), [[], true, true, true, true]);
      // A setting that the earlier version did not have
      older.cells = older.cells.filter((cell) => cell.quality === "low");
      assert.deepStrictEqual(compare(now(() => {}), readResult(older)).missing, ["Only in this result: Graphics high"]);
    },
  },
  {
    name: "compare:old-and-damaged-results",
    run() {
      const now = madeUpRun(1), old = madeUpRun(2);
      // An earlier version did not know a metric and a scene, and knew another scene
      for (const cell of old.cells) { delete cell.values.dropped; delete cell.counts.calls; }
      old.cells[3].scene = "gone"; old.cells[3].title = "Gone";
      const told = compare(now, readResult(copy(old)));
      assert.deepStrictEqual(told.missing, ["Only in this result: Scene 3 (high), Dropped, GL calls", "Only in the earlier one: Gone (high)"]);
      assert.strictEqual(told.rows[0].metrics.draws.verdict, "same");
      assert.strictEqual(told.rows[0].metrics.dropped.verdict, "");
      assert(benchText(now, readResult(copy(old))).includes("Only in the earlier one: Gone"));

      for (const cell of old.cells) cell.values = {};
      assert(/^Times: nothing to compare\. Counts: the same\.$/.test(compare(now, readResult(copy(old))).summary));

      // Not usable at all: says so
      const refused = { "": 5, a: null, b: [], c: {}, d: { format: FORMAT }, e: { format: FORMAT, cells: [] }, f: { format: FORMAT, cells: [null, {}, { quality: "high", scene: "x" }] } };
      for (const bad of Object.values(refused)) assert.throws(() => readResult(bad), /not a benchmark result|damaged/);
      assert.throws(() => readResult({ ...now, v: VERSION + 1 }), /newer version/);

      // Broken in any one place: either refused, or it can be compared and shown
      const r = random(5), junk = [null, undefined, "x", -1, NaN, [], {}, true, [null]];
      const places = (x, path = []) => x && typeof x === "object" ? Object.keys(x).flatMap((k) => [[...path, k], ...places(x[k], [...path, k])]) : [];
      const small = { ...now, cells: now.cells.slice(0, 2) }, all = places(small);
      let refusals = 0;
      for (const path of all) {
        for (const value of junk) {
          const broken = copy(small), last = path[path.length - 1];
          const target = path.slice(0, -1).reduce((x, k) => x[k], broken);
          if (value === undefined && r() < 0.5) delete target[last]; else target[last] = value;
          let read;
          try { read = readResult(broken); } catch (err) { assert(/^This/.test(err.message), `${path.join(".")}: ${err.stack}`); refusals++; continue; }
          for (const pair of [[read, now], [now, read], [read, null]]) {
            const text = benchText(...pair);
            assert(!/NaN|undefined|\[object/.test(text), `${path.join(".")} = ${JSON.stringify(value)}:\n${text}`);
          }
        }
      }
      return `${all.length * junk.length} broken results, ${refusals} refused`;
    },
  },
  {
    name: "compare:pages-are-merged",
    run() {
      const parts = [1, 2, 3].map((seed) => madeUpRun(seed)), merged = mergeResults(parts, "now");
      const [cell] = merged.cells, values = parts.map((p) => p.cells[0].values.render.value).sort((a, b) => a - b);
      assert.strictEqual(cell.values.render.value, values[1]);
      assert.strictEqual(cell.values.render.noise, (values[2] - values[0]) / 3);
      assert.deepStrictEqual([merged.pages, cell.frames, cell.visits], [3, 450, 9]);
      parts[1].cells[4].counts.draws.max++;
      assert.throws(() => mergeResults(parts), /s4: the counts differ/);
    },
  },
];
