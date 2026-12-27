"use strict";

/* Benchmark results: reading saved ones, comparing two, and showing them as text. Only data in, data out, so that
   tests/compare.test.js can check it without a browser.

   When a difference counts as better or worse:
     Counts are exact, so any difference does.
     A time has to differ by 18% (SHARE), a share of frames by 15 points and 10 frames, and in both cases by more the noisier the
     two results are: twice the noise is added, as the third side of a right triangle, since both are independent errors.
     Everything else is "unclear". A change that is about the same in all scenes shows best in overall().
     Times are not judged at all when the two runs had different conditions, see obstacles(). */
{
  const FORMAT = "cuxrosa-bench", VERSION = 2;
  /* Found by comparing the same game with itself: a computer is faster or slower as a whole from one minute to the next, by up to
     16%. That cancels out only when two games are measured in turns. */
  const SHARE = 0.18, SHARE_IN_TURNS = 0.08;
  const POINTS = 0.15, FRAMES = 10, NOISE = 2;

  // In all of them less is better. least: a smaller difference in ms never counts. shown: a number to look at, never judged
  const METRICS = {
    // Times
    frame: { title: "Frame", unit: "ms", least: 0.5, hint: "time from picture to picture, on average. 16.7 ms are 60 pictures per second" },
    full: {
      title: "Draw+GPU", unit: "ms", least: 0.1,
      hint: "drawing one picture until the graphics card is done. The display does not limit it",
    },
    dropped: { title: "Dropped", unit: "%", hint: "how often the display asked for a picture and there was no new one" },
    over16: { title: ">16.7", unit: "%", hint: "frames that took longer than 16.7 ms (60 per second)" },
    over33: { title: ">33", unit: "%", hint: "frames that took longer than 33.3 ms (30 per second)" },
    middle: { title: "Median", unit: "ms", shown: true, hint: "half of the frames were faster" },
    p95: { title: "p95", unit: "ms", shown: true, hint: "19 of 20 frames were faster. Few frames decide it, so it is not judged" },
    worst: { title: "Worst", unit: "ms", shown: true, hint: "the slowest frame. Chance decides it, so it is not judged" },
    step: { title: "CPU step", unit: "ms", least: 0.02, hint: "processor time for rules, foes and HUD" },
    render: { title: "CPU render", unit: "ms", least: 0.05, hint: "processor time for drawing" },
    // Counts
    draws: { title: "Draws", count: true, hint: "draw calls of the heaviest frame" },
    calls: { title: "GL calls", count: true, hint: "all calls to WebGL in the heaviest frame" },
    tris: { title: "Triangles", count: true, hint: "drawn triangles" },
    uploadBytes: { title: "Upload", unit: "B", count: true, hint: "bytes sent to the graphics card in one frame" },
    created: { title: "Created", count: true, hint: "buffers, textures and programs made during a frame. Should be 0" },
  };
  const ids = Object.keys(METRICS);
  // undefined: this result does not have it
  const valueOf = (cell, id) => METRICS[id].count ? cell.counts[id]?.max : cell.values[id]?.value;

  /* ---------- Reading ----------
     A saved result may be older than this file, damaged or edited. Keeps what is usable; everything else counts as missing.
     Throws when nothing is left. */
  const object = (x) => x && typeof x === "object" && !Array.isArray(x) ? x : {};
  const number = (x, other) => Number.isFinite(x) ? x : other;
  const numbers = (x) => Array.isArray(x) ? x.filter(Number.isFinite) : [];
  const text = (x, other = "") => typeof x === "string" ? x : other;
  const plain = (x) => Object.fromEntries(Object.entries(object(x)).filter(([, v]) => ["string", "boolean"].includes(typeof v) || Number.isFinite(v)));
  function readCell(raw) {
    const values = {}, counts = {};
    for (const id of ids) {
      const count = object(object(raw.counts)[id]), time = object(object(raw.values)[id]);
      if (Number.isFinite(count.max)) counts[id] = { median: number(count.median, count.max), max: count.max };
      if (Number.isFinite(time.value)) values[id] = { value: time.value, noise: number(time.noise, null) };
    }
    return {
      ...raw, title: text(raw.title, raw.scene), frames: number(raw.frames, 0), capped: raw.capped === true, values, counts,
      canvas: numbers(raw.canvas),
    };
  }
  function readResult(raw) {
    if (object(raw).format !== FORMAT || !Array.isArray(raw.cells)) throw new Error("This is not a benchmark result.");
    if (raw.v > VERSION) throw new Error("This result comes from a newer version of the sandbox.");
    const cells = raw.cells.filter((c) => text(object(c).quality) && text(c.scene)).map(readCell)
      .filter((c) => Object.keys(c.values).length || Object.keys(c.counts).length);
    if (!cells.length) throw new Error("This result is damaged, it holds no measurements.");
    const device = object(raw.device), list = (x) => Array.isArray(x) ? x.filter((v) => typeof v === "string") : [];
    return {
      ...raw, cells, date: Number.isNaN(Date.parse(text(raw.date))) ? "" : raw.date, game: text(raw.game, "unknown"),
      length: text(raw.length), pace: text(raw.pace), load: number(raw.load, 1), foes: list(raw.foes), disturbed: list(raw.disturbed),
      presets: Object.fromEntries(Object.entries(object(raw.presets)).map(([q, values]) => [q, plain(values)])), // {} in results from before it was noted
      device: {
        ...device, gpu: text(device.gpu, "unknown"), software: device.software === true, browser: text(device.browser, ""),
        cores: number(device.cores, 0), window: numbers(device.window),
        pixelRatio: number(device.pixelRatio, 0), clockStep: number(device.clockStep, 0), display: number(device.display, 0),
      },
    };
  }

  /* ---------- Comparing ---------- */
  const hertz = (ms) => ms ? `${Math.round(1000 / ms)} Hz` : "none";
  const browserOf = (agent) => (/Edg|OPR|Firefox|FxiOS|CriOS|SamsungBrowser|Chrome|Safari/.exec(agent) || ["unknown"])[0];
  // Why times or counts of the two say nothing about the game: { times: [reasons], counts: [reasons] }
  function obstacles(now, old) {
    const times = [], counts = [];
    const differ = (list, what, get) => {
      const [a, b] = [old, now].map((r) => String(get(r)) || "unknown");
      if (a !== b) list.push(`${what}: ${a} before, ${b} now`);
    };
    if (now.disturbed.length) times.push(`This run was disturbed: ${now.disturbed.join(", ")}`);
    if (old.disturbed.length) times.push(`The earlier run was disturbed: ${old.disturbed.join(", ")}`);
    // What is in the picture depends on these two
    differ(counts, "Window", (r) => r.device.window.join(" x "));
    if (now.foes.length && old.foes.length) differ(counts, "Kinds of foes", (r) => r.foes.join(", "));
    differ(times, "Length", (r) => r.length);
    differ(times, "Graphics card", (r) => r.device.gpu);
    differ(times, "Browser", (r) => browserOf(r.device.browser));
    differ(times, "Processor cores", (r) => r.device.cores);
    differ(times, "Pixel ratio", (r) => r.device.pixelRatio);
    differ(times, "Pictures drawn", (r) => r.load);
    differ(times, "Pace", (r) => r.pace);
    const [a, b] = [old.device.display, now.device.display];
    if (Math.abs(a - b) > 0.1 * Math.max(a, b)) times.push(`Display: ${hertz(a)} before, ${hertz(b)} now`);
    return { times: [...times, ...counts], counts };
  }

  /* A graphics setting that is no longer what it was, although the rest can be compared. Its canvas counts, not the options
     that decide about its size. Returns { quality: { times: [reasons], counts: [reasons] } } */
  function changedSettings(now, old) {
    const out = {}, screen = (r) => [...r.device.window, r.device.pixelRatio].join();
    for (const cell of now.cells) {
      const { quality } = cell, past = old.cells.find((c) => c.quality === quality && c.scene === cell.scene);
      if (!past || out[quality]) continue;
      const [a, b] = [old, now].map((r) => (r.presets || {})[quality]), size = [past, cell].map((c) => (c.canvas || []).join(" x ") || "unknown");
      const other = a && b ? Object.keys({ ...a, ...b }).filter((id) => !["res", "auto"].includes(id) && a[id] !== b[id]) : [];
      const counts = other.map((id) => `${id} ${a[id] ?? "unknown"} before, ${b[id] ?? "unknown"} now`);
      out[quality] = { counts, times: [...counts, ...(size[0] === size[1] || screen(now) !== screen(old) ? [] : [`canvas ${size[0]} before, ${size[1]} now`])] };
    }
    return out;
  }

  const shareOf = (now, old) => now.session && now.session === old.session ? SHARE_IN_TURNS : SHARE;
  /* The noise of a time. A few visits can agree by chance, so a scene is never taken for quieter than the middle one of its run.
     null: not known, the scene was visited only once. */
  function noiseIn(result, cell, id) {
    const { value, noise } = cell.values[id], all = result.cells.map((c) => c.values[id]).filter((v) => v && v.noise !== null && v.value > 0);
    return noise === null ? null : Math.max(noise, value * Sandbox.median(all.map((v) => v.noise / v.value)));
  }
  // "better", "worse", "same" (counts), "unclear" (times), or "" when there is nothing to judge
  function verdict(id, now, cell, old, past) {
    const m = METRICS[id], a = valueOf(past, id), b = valueOf(cell, id);
    if (a === undefined || b === undefined || m.shown) return "";
    if (m.count) return a === b ? "same" : b < a ? "better" : "worse";
    const noises = [noiseIn(old, past, id), noiseIn(now, cell, id)];
    if (noises.includes(null)) return "unclear";
    const least = m.unit === "%" ? Math.max(POINTS, FRAMES / Math.min(cell.frames, past.frames)) : Math.max(m.least, shareOf(now, old) * a);
    return Math.abs(b - a) <= Math.hypot(least, NOISE * Math.hypot(...noises)) ? "unclear" : b < a ? "better" : "worse";
  }

  const show = (id, v) => {
    if (v === undefined) return "-";
    const { count, unit } = METRICS[id];
    if (unit === "%") return (v * 100).toFixed(0);
    if (id === "uploadBytes" && v >= 10240) return `${(v / 1024).toFixed(1)}k`;
    if (count) return v >= 100000 ? `${(v / 1000).toFixed(1)}k` : String(v);
    return v.toFixed(v < 1 ? 3 : v < 10 ? 2 : 1);
  };
  const signed = (v, digits) => { const s = v.toFixed(digits); return Number(s) === 0 ? s.replace("-", "") : v > 0 ? `+${s}` : s; };
  const percent = (x) => `${signed(x * 100, Math.abs(x) < 0.1 ? 1 : 0)}%`;
  function change(id, a, b) {
    if (a === undefined || b === undefined) return "";
    if (METRICS[id].unit === "%") return signed((b - a) * 100, 0); // points
    return a ? percent(b / a - 1) : a === b ? percent(0) : "";
  }

  /* Puts two results side by side. Returns
       rows: [{ cell, past, metrics: { frame: { text, before, change, verdict } } }]
       obstacles: see above     changed: texts about graphics settings that are something else now
       missing: what only one of the two has     summary: the outcome in a few sentences */
  function compare(now, old) {
    const why = old ? obstacles(now, old) : { times: [], counts: [] }, settings = old ? changedSettings(now, old) : {};
    const rows = now.cells.map((cell) => {
      const past = old && old.cells.find((c) => c.quality === cell.quality && c.scene === cell.scene), metrics = {};
      const same = settings[cell.quality] || { times: [], counts: [] };
      for (const id of ids) {
        const b = valueOf(cell, id), a = past && valueOf(past, id), kind = METRICS[id].count ? "counts" : "times", fair = !why[kind].length && !same[kind].length;
        metrics[id] = {
          text: show(id, b), before: past ? show(id, a) : "", change: change(id, a, b),
          verdict: past && fair ? verdict(id, now, cell, old, past) : "",
        };
      }
      return { cell, past, metrics, fair: !same.times.length };
    });
    const changed = Object.entries(settings).filter(([, { times }]) => times.length)
      .map(([quality, { times, counts }]) => `Graphics ${quality}: ${counts.length ? "nothing is" : "times are not"} comparable, ${times.join(", ")}`);
    return { rows, obstacles: why, changed, missing: old ? missing(now, old) : [], summary: old ? summary(rows, why, now, old) : "" };
  }
  function missing(now, old) {
    const out = [], has = (r) => ids.filter((id) => r.cells.some((cell) => valueOf(cell, id) !== undefined));
    // A graphics setting that the other one does not have at all is told once
    const names = (r, other) => new Map(r.cells.map((cell) => other.cells.some((c) => c.quality === cell.quality)
      ? [`${cell.quality}/${cell.scene}`, `${cell.title} (${cell.quality})`] : [cell.quality, `Graphics ${cell.quality}`]));
    const only = (a, b) => [...a].filter(([id]) => !b.has(id)).map(([, name]) => name);
    const report = (list, where) => { if (list.length) out.push(`Only in ${where}: ${list.join(", ")}`); };
    const [inNow, inOld] = [now, old].map((r) => new Map(has(r).map((id) => [id, METRICS[id].title])));
    report([...only(names(now, old), names(old, now)), ...only(inNow, inOld)], "this result");
    report([...only(names(old, now), names(now, old)), ...only(inOld, inNow)], "the earlier one");
    return out;
  }
  // The middle change of every time. Most of the noise of the single scenes cancels out in it
  function overall(rows, now, old) {
    return shownIn(now).filter((m) => m.unit === "ms" && !m.shown).map(({ id, title, least }) => {
      const both = rows.filter(({ cell, past, fair }) => past && fair && valueOf(cell, id) > 0 && valueOf(past, id) > 0);
      if (both.length < 5) return "";
      const by = Sandbox.median(both.map(({ cell, past }) => valueOf(cell, id) / valueOf(past, id))) - 1;
      const noises = both.map(({ cell, past }) => (
        Math.hypot(...[[old, past], [now, cell]].map(([result, c]) => (noiseIn(result, c, id) ?? Infinity) / valueOf(c, id)))));
      const typical = Sandbox.median(both.map(({ cell, past }) => Math.abs(valueOf(cell, id) - valueOf(past, id))));
      const clear = typical > least && Math.abs(by) > Math.hypot(shareOf(now, old), NOISE * Sandbox.median(noises) / Math.sqrt(both.length));
      return `${title} ${percent(by)}${clear ? by < 0 ? " (better)" : " (WORSE)" : ""}`;
    }).filter(Boolean).join(", ");
  }
  function summary(rows, why, now, old) {
    const metrics = shownIn(now), all = why.times.length ? "" : overall(rows, now, old);
    const tell = (counts, what, none) => {
      const marks = rows.flatMap((r) => metrics.filter((m) => Boolean(m.count) === counts).map((m) => r.metrics[m.id].verdict));
      if (!marks.some(Boolean)) return `${what}: nothing to compare.`;
      const found = ["worse", "better"].map((v) => [marks.filter((x) => x === v).length, v]).filter(([n]) => n);
      return `${what}: ${found.length ? found.map((x) => x.join(" ")).join(", ") : none}.`;
    };
    const times = why.times.length ? "Times: not comparable." : tell(false, "Times", "no clear difference");
    return [
      /\d (worse|better)/.test(times) ? `${times} Run it once more to be sure.` : times,
      why.counts.length ? "Counts: not comparable." : tell(true, "Counts", "the same"),
      all && `Over all scenes: ${all}.`,
    ].filter(Boolean).join(" ");
  }

  // The metrics that say something in this result
  function shownIn(result) {
    const there = (id) => result.cells.some((cell) => valueOf(cell, id) !== undefined);
    return ids.filter((id) => there(id) && !(id === "full" && result.device.software)).map((id) => ({ id, ...METRICS[id] }));
  }

  // A table in plain text: for the command line and for copying
  const MARK = { better: "better", worse: "WORSE", same: "=", unclear: "~", "": "" };
  function toText(now, old) {
    const { rows, obstacles: why, changed, missing: gone, summary: outcome } = compare(now, old), metrics = shownIn(now), lines = [];
    for (const quality of new Set(now.cells.map((cell) => cell.quality))) {
      const list = rows.filter((r) => r.cell.quality === quality);
      const table = [["", ...metrics.map((m) => m.title + (m.unit && !m.count ? ` ${m.unit}` : ""))]];
      for (const { cell, metrics: values, past } of list) {
        table.push([cell.title + (cell.capped ? " (display limit)" : ""), ...metrics.map((m) => values[m.id].text)]);
        if (!past) continue;
        const tell = ({ change: by, verdict: v }) => v === "same" ? "=" : `${by} ${MARK[v]}`.trim();
        table.push(["  before", ...metrics.map((m) => values[m.id].before)], ["  change", ...metrics.map((m) => tell(values[m.id]))]);
      }
      const width = table[0].map((_, i) => Math.max(...table.map((line) => line[i].length)));
      lines.push(`Graphics: ${quality}, canvas ${list[0].cell.canvas.join(" x ")}`);
      for (const line of table) lines.push(line.map((v, i) => i ? v.padStart(width[i]) : v.padEnd(width[i])).join("  ").trimEnd());
      lines.push("");
    }
    if (now.disturbed.length) lines.push(`This run was disturbed, its times are not reliable: ${now.disturbed.join(", ")}`, "");
    if (old) {
      if (why.times.length) lines.push("Times are not comparable:", ...why.times.map((w) => "  " + w), "");
      if (why.counts.length) lines.push("Counts are not comparable:", ...why.counts.map((w) => "  " + w), "");
      if (changed.length) lines.push(...changed, "");
      lines.push(...gone, `Compared with the earlier result (~ no clear difference): ${outcome}`, "");
    }
    return lines.join("\n");
  }

  Object.assign(Sandbox, { FORMAT, VERSION, METRICS, compare, readResult, benchText: toText, metricsFor: shownIn });
}
