"use strict";

/* Records how evenly the pictures of a run come and what each of them cost, so that somebody who does not have the device can
   see why it is slower than its display. The player starts it on the pause screen, plays, and copies the report from there or
   from the end screen. Nothing is sent anywhere. While it is off, it costs one `if` per call.

   frame() in main.js calls begin() and end(); in between, part("...") books the time since the last call. */

const MOST_RECORDED = 72000; // pictures: 10 minutes at 120 Hz
const CHECK_WARM = 200, CHECK_TIME = 1500; // ms, see check()
const GPU_EVERY = 5; // asking the graphics card for its time is work, too, so only every fifth picture does
// ms of one picture. wait: from the beginning of the picture until the browser calls the game. after: what the browser does when
// the game is done (layout, painting, handing over). gpu: time of the graphics card for the 3D picture, 0 if it was not asked
const PARTS = ["wait", "rules", "hud", "scene", "overlay", "after", "gpu"];
// at: seconds since the start. gap: ms since the picture before, 0 if there was none. touch: ms since a finger or the mouse
// last did something. steps: of the game. setup: index of setups
const COLUMNS = [...PARTS, "at", "gap", "touch", "steps", "foes", "draws", "setup"];
const STRETCH = 6; // so many late pictures in a row are no accident: the display itself is slower then
const TOUCHES = [100, 500, 2000, Infinity]; // ms, the report sorts the pictures by them
const TOUCH_EVENTS = ["pointerdown", "pointermove", "pointerup"];

class Recorder {
  constructor() {
    this.on = false;
    this.count = 0;      // recorded pictures
    this.data = null;    // column -> Float32Array, one number per picture
    this.setups = [];    // see setupNow()
    this.setup = -1;     // index of the one in use
    this.mixes = [];     // options of the setups that are no preset
    this.checks = [];    // { at, hertz }, see check()
    this.row = -1;       // the picture that is being recorded, -1: none
    this.mark = 0;       // when the last part ended
    this.before = 0;     // time of the picture before, 0 if that was not recorded
    this.mode = "";      // appMode at the picture before, or "fall"
    this.checking = null;
    this.gl = null;      // the context that `timer` and `asked` belong to
    this.timer = null;   // extension that measures the graphics card
    this.asked = [];     // { query, row } without an answer yet
    this.asking = false;
    this.touched = -Infinity; // when a finger or the mouse last did something
    this.touch = () => { this.touched = performance.now(); };
    // A message to itself arrives when the browser has finished the picture
    this.ended = new Float64Array(8);
    this.channel = new MessageChannel();
    this.channel.port1.onmessage = ({ data: row }) => { if (this.data) this.data.after[row] = performance.now() - this.ended[row % 8]; };
  }

  start() {
    if (!this.data) this.data = Object.fromEntries(COLUMNS.map((c) => [c, new Float32Array(MOST_RECORDED)]));
    this.on = true;
    for (const event of TOUCH_EVENTS) window.addEventListener(event, this.touch, { capture: true, passive: true });
    this.count = this.before = 0;
    this.setups = []; this.mixes = []; this.checks = [];
    this.setup = -1;
    this.started = 0;
    this.mode = ""; // checks the display at once
    this.showButtons();
  }
  stop() {
    this.on = false;
    this.row = -1;
    for (const event of TOUCH_EVENTS) window.removeEventListener(event, this.touch, { capture: true });
    this.endCheck();
    this.showButtons();
  }

  /* ---------- A picture ---------- */
  // ts: what requestAnimationFrame() reports. Returns true if nothing should be drawn, see check().
  begin(ts) {
    if (!this.on) return false;
    if (!this.started) this.started = ts;
    const mode = appMode === "end" && summaryIn > 0 ? "fall" : appMode; // one still sees the hero fall: the check waits for the summary
    if (this.mode !== mode) {
      this.mode = mode;
      this.endCheck();
      if (mode === "pause" || mode === "end") this.startCheck(ts);
      this.showButtons();
    }
    if (engine.lost) this.gl = null; // its queries are gone, too
    if (appMode !== "play" || engine.lost || this.count === MOST_RECORDED) {
      this.row = -1; this.before = 0;
      return this.check(ts);
    }
    const { data } = this, row = this.row = this.count++;
    for (const c of COLUMNS) data[c][row] = 0;
    data.at[row] = (ts - this.started) / 1000;
    data.gap[row] = this.before ? ts - this.before : 0;
    data.touch[row] = Math.max(0, ts - this.touched);
    this.before = ts;
    data.wait[row] = Math.max(0, performance.now() - ts);
    this.askGpu(row);
    this.mark = performance.now();
    return false;
  }
  part(name) {
    if (this.row < 0) return;
    const now = performance.now();
    this.data[name][this.row] += now - this.mark;
    this.mark = now;
  }
  end(steps) {
    const { row, data } = this;
    if (row < 0) return;
    if (this.asking) { this.timer.endQueryEXT(this.timer.TIME_ELAPSED_EXT); this.asking = false; }
    data.setup[row] = this.setupNow(); // not in begin(): the automatic resolution changes the size after that
    data.steps[row] = steps;
    data.foes[row] = G.enemies.length;
    data.draws[row] = engine.drawCalls;
    this.row = -1;
    this.ended[row % 8] = performance.now();
    this.channel.port2.postMessage(row);
  }
  /* What the picture was drawn with: the graphics setting, its size, and how much of that the automatic resolution has left.
     The same thing again gets the same number. */
  setupNow() {
    const { setups, mixes } = this, { canvas: { width, height }, graphics, quality, scale } = engine, last = setups[this.setup];
    if (last && last.graphics === graphics && last.width === width && last.height === height) return this.setup; // nearly always
    const options = Object.entries(GRAPHICS).map(([id, { title, values }]) => `${title} ${values.find(([v]) => v === graphics[id])[1]}`).join(", ");
    let title = quality;
    if (quality === "custom") { // the player may try several mixes: "custom", "custom-2"...
      if (!mixes.includes(options)) mixes.push(options);
      const number = mixes.indexOf(options) + 1;
      if (number > 1) title += `-${number}`;
    }
    const share = `${Math.round(scale * 100)}%`, name = `${title} ${width}x${height}${scale < 1 ? ` (automatic: ${share})` : ""}`;
    this.setup = setups.findIndex((s) => s.name === name);
    if (this.setup < 0) this.setup = setups.push({ name, title, share, options, width, height }) - 1;
    setups[this.setup].graphics = graphics;
    return this.setup;
  }

  // Answers come some pictures later. Many browsers do not have this extension, then `gpu` stays 0
  askGpu(row) {
    const { gl } = engine;
    if (this.gl !== gl) { // another graphics setting may bring another canvas
      this.gl = gl; this.asked = [];
      this.timer = gl.getExtension("EXT_disjoint_timer_query");
    }
    const { timer, asked } = this;
    if (!timer) return;
    while (asked.length && timer.getQueryObjectEXT(asked[0].query, timer.QUERY_RESULT_AVAILABLE_EXT)) {
      const { query, row: of } = asked.shift();
      // After an interruption of the graphics card the numbers are nonsense
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) this.data.gpu[of] = timer.getQueryObjectEXT(query, timer.QUERY_RESULT_EXT) / 1e6;
      timer.deleteQueryEXT(query);
    }
    if (row % GPU_EVERY || asked.length > 5) return;
    const query = timer.createQueryEXT();
    timer.beginQueryEXT(timer.TIME_ELAPSED_EXT, query);
    asked.push({ query, row });
    this.asking = true;
  }

  /* ---------- The display alone ----------
     A phone may slow its display down to save its battery or because it is hot. To tell that from a game that is too slow, the
     first moments of every pause draw nothing but a thin line that grows: something has to move, else some displays rest. The
     last picture of the game stays on the screen meanwhile. Nobody touches the screen then, and some phones are only fast
     while somebody does, so this may be slower than the game. */
  startCheck(ts) {
    const { canvas, graphics } = engine;
    this.checking = { from: ts + CHECK_WARM, first: 0, last: 0, pictures: 0, graphics, canvas, width: canvas.width, height: canvas.height };
    document.body.classList.add("checking-display");
  }
  check(ts) {
    const c = this.checking;
    if (!c) return false;
    // A canvas that is new, has another size or was lost is empty and has to be drawn, and another option has to be seen
    const { canvas } = engine, empty = canvas !== c.canvas || canvas.width !== c.width || canvas.height !== c.height || engine.lost;
    if (empty || engine.graphics !== c.graphics || ts >= c.from + CHECK_TIME) {
      this.endCheck();
      return false;
    }
    if (ts >= c.from) {
      if (c.first) c.pictures++; else c.first = ts;
      c.last = ts;
    }
    $("display-check").style.transform = `scaleX(${clamp(1 - (c.from + CHECK_TIME - ts) / (CHECK_WARM + CHECK_TIME), 0, 1)})`;
    return true;
  }
  endCheck() {
    const c = this.checking;
    if (!c) return;
    this.checking = null;
    document.body.classList.remove("checking-display");
    const ms = c.last - c.first;
    if (ms >= 400) this.checks.push({ at: (c.first - this.started) / 1000, hertz: c.pictures / ms * 1000 }); // less says nothing
  }

  /* ---------- Buttons ---------- */
  showButtons() {
    $("btn-record").textContent = this.on ? "Stop Recording" : "Record Speed";
    $("fps-tag").classList.toggle("recording", this.on);
    for (const id of ["btn-copy-record", "btn-end-copy-record"]) $(id).hidden = !this.count;
  }
  async copy(button) {
    const done = await copyText(this.report());
    button.textContent = done ? "Copied" : "Copying is not allowed";
    setTimeout(() => { button.textContent = "Copy Recording"; }, 1500);
  }

  /* ---------- The report ----------
     Plain text, short enough to paste into a chat. */
  report() {
    const { data: d, count, checks, setups } = this, all = Array.from({ length: count }, (_, i) => i);
    // The display at its best: during the checks, or during the run if that was faster
    const pace = Math.min(...checks.map((c) => 1000 / c.hertz), quantile(all.map((i) => d.gap[i]).filter(Boolean), 0.1) || Infinity, 1000 / 30);
    const isLate = (i) => d.gap[i] > pace * 1.5;
    const sum = (rows, c) => rows.reduce((s, i) => s + d[c][i], 0);
    const mean = (rows, c) => rows.length ? sum(rows, c) / rows.length : 0;
    // Pictures per second; without those after a pause, which have no gap
    const fps = (rows) => { const timed = rows.filter((i) => d.gap[i]); return timed.length ? timed.length / sum(timed, "gap") * 1000 : 0; };
    // How late pictures follow each other: [first, how many] of every row of them
    const runs = (late) => late.reduce((list, i) => {
      const last = list[list.length - 1];
      if (last && last[0] + last[1] === i) last[1]++; else list.push([i, 1]);
      return list;
    }, []);
    const known = (rows, part) => part === "gpu" ? rows.filter((i) => d.gpu[i]) : rows;
    const table = (head, lines) => [head, ...lines].map((line) => line.map((v, k) => String(v)[k ? "padStart" : "padEnd"](8)).join(""));
    const ms = (v) => v.toFixed(2);
    const average = (rows, part) => { const list = known(rows, part); return list.length ? ms(mean(list, part)) : "-"; };

    const out = [
      `CUXROSA SPEED RECORDING  game ${GAME_VERSION.replace("?v=", "") || "?"}  ${new Date().toISOString().slice(0, 16)}Z`,
      `browser: ${navigator.userAgent}`,
      `gpu: ${engine.gpuName()}`,
      `window ${window.innerWidth}x${window.innerHeight}, pixel ratio ${+(window.devicePixelRatio || 1).toFixed(2)}, cores ${navigator.hardwareConcurrency || "?"}, memory ${navigator.deviceMemory || "?"}`,
      `display with nothing to draw and no touch: ${checks.map((c) => `${c.hertz.toFixed(1)} Hz at ${c.at.toFixed(0)} s`).join(", ") || "not checked"}`,
      `display at its best: ${(1000 / pace).toFixed(1)} Hz. late: more than ${ms(pace * 1.5)} ms after the picture before`,
      ...(count === MOST_RECORDED ? ["The recording is full, it ends before the run."] : []),
    ];
    setups.forEach(({ name, options }, s) => {
      const rows = all.filter((i) => d.setup[i] === s), late = rows.filter(isLate), gaps = new Map();
      for (const i of rows) if (d.gap[i]) { const g = Math.round(d.gap[i]); gaps.set(g, (gaps.get(g) || 0) + 1); }
      out.push("", `== ${name}: ${rows.length} pictures, ${fps(rows).toFixed(1)} per second, ${late.length} late`, options,
        `ms between pictures: ${[...gaps].sort((a, b) => a[0] - b[0]).map(([g, n]) => `${g}:${n}`).join(" ")}`,
        ...table(["ms", "average", "middle", "95%", "99%", "most"], PARTS.map((part) => {
          const list = known(rows, part).map((i) => d[part][i]);
          return list.length ? [part, average(rows, part), ...[0.5, 0.95, 0.99, 1].map((q) => ms(quantile(list, q)))] : [part, "unknown"];
        })));
      const long = runs(late).filter(([, n]) => n >= STRETCH), inLong = long.reduce((s, [, n]) => s + n, 0);
      out.push(`late ones: ${late.length - inLong} scattered, ${inLong} in ${long.length} stretches of ${STRETCH} or more in a row`
        + (long.length ? ` (${long.slice(0, 10).map(([i, n]) => `${d.at[i].toFixed(1)}s:${n}`).join(" ")}${long.length > 10 ? " ..." : ""})` : ""));
      out.push(`late by time since the last touch: ${TOUCHES.map((most, k) => {
        const least = k ? TOUCHES[k - 1] : -1, those = rows.filter((i) => d.gap[i] && d.touch[i] > least && d.touch[i] <= most);
        return `${most < Infinity ? `up to ${most} ms` : "longer"} ${those.filter(isLate).length} of ${those.length}`;
      }).join(", ")}`);
      // What comes late is mostly the fault of the picture before
      const causes = late.map((i) => i - 1), others = rows.filter((i) => i + 1 < count && d.gap[i + 1] && !isLate(i + 1));
      if (causes.length) {
        out.push("averages of the pictures just before a late one, and of the others",
          ...table(["", ...PARTS, "steps"], [["late", causes], ["others", others]].map(([title, list]) =>
            [title, ...PARTS.map((part) => average(list, part)), ms(mean(list, "steps"))])));
      }
    });

    out.push("", "== every 10 seconds");
    const tens = new Map();
    for (const i of all) { const t = Math.floor(d.at[i] / 10) * 10; if (tens.has(t)) tens.get(t).push(i); else tens.set(t, [i]); }
    out.push(...table(["second", "setup", "size", "fps", "late", "worst", "foes", "draws", "game", "after", "gpu"], [...tens].map(([t, rows]) => [
      t, setups[d.setup[rows[0]]].title, setups[d.setup[rows[0]]].share, fps(rows).toFixed(1), rows.filter(isLate).length, Math.max(...rows.map((i) => d.gap[i])).toFixed(1),
      mean(rows, "foes").toFixed(0), mean(rows, "draws").toFixed(0), ms(["rules", "hud", "scene", "overlay"].reduce((s, c) => s + mean(rows, c), 0)),
      average(rows, "after"), average(rows, "gpu"),
    ])));

    // A look at the rhythm: which pattern do the late ones have?
    out.push("", "== beats of the display from picture to picture, for a few seconds of the first and the last part of the recording");
    for (const from of new Set([Math.floor(count * 0.25), Math.floor(count * 0.85)])) {
      out.push(`${d.at[from].toFixed(1)}s ${all.slice(from, from + 360).map((i) => d.gap[i] ? Math.min(9, Math.max(1, Math.round(d.gap[i] / pace))) : "|").join("")}`);
    }

    const worst = all.filter((i) => i && isLate(i)).sort((a, b) => d.gap[b] - d.gap[a]).slice(0, 12).sort((a, b) => a - b);
    if (worst.length) {
      out.push("", "== longest gaps, with the picture before each",
        ...table(["second", "gap", ...PARTS, "steps", "foes"], worst.map((i) => [d.at[i].toFixed(1), d.gap[i].toFixed(1), ...PARTS.map((part) => average([i - 1], part)), d.steps[i - 1], d.foes[i - 1]])));
    }
    return out.join("\n");
  }
}

function quantile(list, q) {
  if (!list.length) return 0;
  const sorted = Float32Array.from(list).sort();
  return sorted[Math.round((sorted.length - 1) * q)];
}

// Resolves with false if the browser does not allow it.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (_) { // for example for a page from a file
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.append(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    return done;
  }
}

const recorder = new Recorder();
$("btn-record").hidden = IN_SANDBOX; // there the clock is not the real one, and the sandbox has its own measurements
$("btn-record").addEventListener("click", () => { if (recorder.on) recorder.stop(); else recorder.start(); });
for (const id of ["btn-copy-record", "btn-end-copy-record"]) $(id).addEventListener("click", () => recorder.copy($(id)));
