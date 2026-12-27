"use strict";

/* The panel of the sandbox: tabs with scenes, models, run controls, live numbers and the benchmark. In a window that is wider
   than high it stands on the right, else it is a sheet at the bottom. It only shows Sandbox.options and changes them through
   Sandbox.set(). */
{
  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const k in props) {
      if (k.startsWith("on")) node.addEventListener(k.slice(2), props[k]);
      else if (k in node && k !== "list") node[k] = props[k];
      else node.setAttribute(k, props[k]);
    }
    node.append(...children.flat(2).filter((c) => c || c === 0));
    return node;
  };
  const o = () => Sandbox.options;
  const wide = () => window.matchMedia("(orientation: landscape)").matches; // the same as in css/sandbox.css

  /* ---------- Building blocks ---------- */
  const button = (text, onclick, props = {}) => el("button", { type: "button", className: "sbx-btn", onclick, ...props }, text);
  const row = (...children) => el("div", { className: "sbx-row" }, ...children);
  const hint = (text) => el("p", { className: "sbx-hint" }, text);
  const section = (title, ...children) => el("section", {}, title && el("h4", {}, title), ...children);
  // One of several. options: { id: text }, or a list of [id, text]
  const pick = (options, current, choose) => row((Array.isArray(options) ? options : Object.entries(options)).map(([id, text]) => {
    const on = id === String(current);
    return button(text, () => choose(id), { className: "sbx-btn" + (on ? " on" : ""), ariaPressed: on });
  }));
  const check = (text, on, onclick, title = "") => (
    button(text, onclick, { className: "sbx-btn check" + (on ? " on" : ""), title, ariaPressed: on }));
  // Turns an option of the sandbox on and off
  const toggle = (text, key, hint) => check(text, Boolean(o()[key]), () => Sandbox.set({ [key]: !o()[key] }), hint);
  // apply(value) runs when the slider is let go, or while it moves with `at once`
  function slider(title, min, max, step, value, text, apply, atOnce) {
    const out = el("output", {}, text(value));
    const input = el("input", { type: "range", min, max, step, value, ariaLabel: title });
    input.addEventListener("input", () => { out.textContent = text(Number(input.value)); if (atOnce) apply(Number(input.value)); });
    input.addEventListener("change", () => apply(Number(input.value)));
    return el("label", { className: "sbx-slider" }, el("span", {}, title), input, out);
  }
  // props: onchange, ariaLabel
  const list = (options, current, props) => el("select", props,
    Object.entries(options).map(([value, text]) => el("option", { value, selected: value === current }, text)));
  const select = (title, options, current, choose) => el("label", { className: "sbx-field" }, el("span", {}, title),
    list(options, current, { onchange: (e) => choose(e.target.value) }));
  const LOADS = { 1: "once", 2: "2 x", 4: "4 x", 8: "8 x" };
  const names = (table) => Object.fromEntries(Object.values(table).map((def) => [def.id, def.name || def.id]));

  /* ---------- Tabs ---------- */
  const TABS = {
    scenes: {
      title: "Scenes",
      draw() {
        const scene = Sandbox.SCENES[o().scene], has = (id) => (scene.options || []).includes(id);
        const groups = Object.fromEntries(makeScenes.GROUPS.map((title) => [title, {}]));
        for (const [id, x] of Object.entries(Sandbox.SCENES)) if (x.title) groups[x.group][id] = x.title;
        return [
          has("foes") && slider("Foes", 0, 200, 1, o().foes ?? regularFoes(), String, (foes) => Sandbox.set({ foes })),
          has("mix") && section("Kinds of foes", kindsOfFoes()),
          has("phase") && section("Phase", phases()),
          has("show") && section("Show", pick({ all: "All", ...(scene.weapons && names(WEAPONS)), ...scene.stations }, o().show || "all",
            (id) => Sandbox.set({ show: id === "all" ? undefined : id }))),
          has("show") && views(),
          Object.entries(groups).map(([title, list]) => section(title, pick(list, o().scene, (id) => {
            if (id === "model") tab = "models"; // that is where a model is chosen
            Sandbox.set({ scene: id });
          }))),
          section("Share", row(button("Copy link to this scene", (e) => copy(Sandbox.link(), e.target)))),
        ];
      },
    },
    models: {
      title: "Models",
      open: () => { if (o().scene !== "model") Sandbox.set({ scene: "model" }); },
      draw() {
        if (o().scene !== "model") return [row(button("Open the model viewer", () => Sandbox.set({ scene: "model" })))];
        const { viewer } = Sandbox, m = viewer.shown, groups = {};
        for (const x of viewer.MODELS) (groups[x.group] = groups[x.group] || {})[viewer.nameOf(x)] = x.name;
        const titles = (ids) => Object.fromEntries(ids.map((id) => [id, id[0].toUpperCase() + id.slice(1)]));
        const alive = ["hero", "foe", "boss"].includes(m.kind), poses = viewer.poses(m);
        return [
          section(null, el("p", { className: "sbx-fact" },
            el("b", {}, m.name), ` ${Math.round(m.info.tris)} triangles, ${m.height.toFixed(1)} high`, el("span", { id: "sbx-drawn" }))),
          alive && section("Animation",
            pick(poses.map((id) => [id, viewer.POSES[id].title]), poses.includes(o().pose) ? o().pose : "idle",
              (pose) => Sandbox.set({ pose })),
            m.info.parts.length > 1 && pick([["", "All parts"], ...m.info.parts.map((id) => [id, id])], o().part || "", (part) => Sandbox.set({ part: part || undefined })),
            row(toggle("Hit flash", "flash"), m.kind !== "hero" && toggle("Slowed", "slowed"), m.kind === "foe" && toggle("Elite", "elite"))),
          section("View", row(toggle("Turn", "turn"), toggle("Scale", "ruler"), m.kind !== "hero" && toggle("Hero beside it", "buddy"))),
          Object.entries(groups).map(([title, options]) => section(title, pick(options, o().model, (model) => Sandbox.set({ model })))),
          section("Ground", pick(titles(viewer.GROUNDS), o().ground, (ground) => Sandbox.set({ ground }))),
          section("Sky", pick(titles(viewer.SKIES), o().sky, (sky) => Sandbox.set({ sky }))),
        ];
      },
    },
    run: {
      title: "Run",
      draw() {
        const start = MAPS[o().scene === "model" ? DEFAULT_RUN.map : G.map.id].duration;
        const foes = { ...names(FOE_DEFS), ...names(BOSS_DEFS) }, add = (elite) => Sandbox.spawn(chosen || Object.keys(foes)[0], elite);
        return [
          section("Speed", pick([["0.1", "1/10"], ["0.25", "1/4"], ["0.5", "1/2"], ["1", "1"], ["2", "2"], ["4", "4"]], o().speed,
            (v) => Sandbox.set({ speed: Number(v) }))),
          section(null, row(toggle("Foes stand still", "freeze"), toggle("Hero cannot be hurt", "god"),
            toggle("Foes do not die", "immortal"), toggle("Pick cards by itself", "cards"))),
          section(null, row(toggle("Controls of the game", "play", "Stick, buttons and camera as in a run"),
            toggle("HUD", "hud"), toggle("Sound", "sound"))),
          slider("Distance", 3, 60, 0.5, Math.round(camDist * 2) / 2, String, (dist) => { camDist = o().dist = dist; }, true),
          section("Jump in a run",
            slider("Time left", 0, start + 120, 5, o().time, (t) => formatTime(start - t),
              (time) => Sandbox.set({ ...(o().scene === "run" ? {} : { scene: "run", play: false }), time })),
            hint("Plays the run at top speed up to this moment. The hero stands still and cannot be hurt.")),
          section("Add",
            row(list(foes, chosen, { ariaLabel: "Foe or boss", onchange: (e) => { chosen = e.target.value; } }),
            button("Add", () => add(false)), button("Add elite", () => add(true)),
            button("Add 5", () => { for (let i = 0; i < 5; i++) add(false); })),
            row(button("Defeat all foes", Sandbox.killAll), button("Level up", Sandbox.levelUp))),
          section("Start with",
            select("Hero", names(HEROES), G.hero.id, (hero) => Sandbox.set({ hero })),
            select("Map", names(MAPS), G.map.id, (map) => Sandbox.set({ map })),
            el("label", { className: "sbx-field" }, el("span", {}, "Seed"), el("input", {
              type: "number", inputMode: "numeric", min: 0, value: o().seed ?? "", placeholder: "of the scene",
              onchange: ({ target: { value } }) => Sandbox.set({ seed: value ? clamp(Math.round(Number(value)) || 0, 0, 4294967295) : undefined }),
            }))),
          wide() && hint("Keys: O pause, . single step, R restart, H hide the panel. W A S D and Space move the hero."),
        ];
      },
    },
    stats: {
      title: "Stats",
      draw() {
        const { probe } = Sandbox, { width, height, pixelRatio } = probe.canvas();
        return [
          el("canvas", { id: "sbx-graph", height: 64 }),
          el("div", { id: "sbx-numbers" }),
          section("Graphics", pick(probe.qualities().map((id) => [id, probe.qualityTitle(id)]), probe.quality(),
            (quality) => Sandbox.set({ quality })), graphicsOptions()),
          views(),
          section("Draw every picture", pick(LOADS, o().load, (v) => Sandbox.set({ load: Number(v) })),
            hint("More work, to see differences on a device that reaches the limit of its display.")),
          hint(`Canvas ${width} x ${height}, window ${window.innerWidth} x ${window.innerHeight}, `
            + `pixel ratio ${Math.round(pixelRatio * 100) / 100}. ${probe.gpuName()}`),
          probe.isSoftware() && hint("Drawn by software: frame times say nothing about real graphics cards."),
        ];
      },
    },
    bench: { title: "Benchmark", draw: () => drawBench() },
  };
  // Single options on top of the preset. Without the automatic one: here the canvas never changes by itself
  function graphicsOptions() {
    const { probe } = Sandbox, now = probe.graphicsValues(), preset = probe.presetValues(o().quality);
    return el("div", { className: "sbx-options" }, probe.graphicsOptions().filter(({ id }) => id !== "auto").map(({ id, title, values }) => (
      select(title, Object.fromEntries(values), String(now[id]), (text) => {
        const [value] = values.find(([v]) => String(v) === text);
        Sandbox.set({ [id]: value === preset[id] ? undefined : value });
      }))));
  }
  const views = () => section("View", pick(Sandbox.views.TITLES, o().view, (view) => Sandbox.set({ view })),
    o().view === "layers" && hint("Every layer of something see-through adds light, from red over orange to white. Solid things are black."));
  let chosen = ""; // in the list of "Add"
  const regularFoes = () => G.enemies.filter((e) => !e.isMainBoss && !e.isMiniBoss).length;
  function kindsOfFoes() {
    const all = Object.keys(FOE_DEFS), used = o().mix || all;
    return row(all.map((id) => check(FOE_DEFS[id].name, used.includes(id), () => {
      const next = all.filter((x) => used.includes(x) !== (x === id));
      Sandbox.set({ mix: next.length && next.length < all.length ? next : undefined });
    })));
  }
  function phases() {
    const list = { "1/0": "Phase 1" }; // phase/shield
    BOSS_DEFS[MAP.mainBoss].phases.forEach((_, i) => {
      list[`${i + 2}/0`] = `Phase ${i + 2}`;
      list[`${i + 2}/1`] = `Phase ${i + 2}, shield`;
    });
    return pick(list, `${o().phase}/${Number(o().shield)}`, (id) => {
      const [phase, shield] = id.split("/").map(Number);
      Sandbox.set({ phase, shield: Boolean(shield) });
    });
  }

  async function copy(text, from) {
    let done = true;
    try { await navigator.clipboard.writeText(text); } catch (_) { // not allowed, for example for a page from a file
      const area = el("textarea", { value: text, className: "sbx-copy" });
      root.append(area);
      area.select();
      done = document.execCommand("copy");
      area.remove();
    }
    const label = from.textContent;
    from.textContent = done ? "Copied" : "Copying is not allowed here";
    setTimeout(() => { from.textContent = label; }, 1200);
  }

  /* ---------- Benchmark ---------- */
  const store = {
    // null when there is none, or nothing usable
    read(name) {
      try { return Sandbox.readResult(JSON.parse(localStorage.getItem("cuxrosa.bench." + name))); } catch (_) { return null; }
    },
    write(name, result) {
      try { localStorage.setItem("cuxrosa.bench." + name, JSON.stringify(result)); return true; } catch (_) { return false; }
    },
  };
  const bench = { result: store.read("last"), against: "none", other: null, load: 1, message: "", error: "", saved: "" };
  const earlier = () => ({ baseline: store.read("baseline"), previous: bench.previous, other: bench.other })[bench.against] || null;
  const when = (r) => r.date ? new Date(r.date).toLocaleString([], { dateStyle: "short", timeStyle: "short" }) : "an unknown day";

  async function runBench(length) {
    const bar = el("i"), text = el("span", {}, "Starting"), trouble = el("span", { className: "sbx-error" });
    const stop = button("Stop", Sandbox.bench.cancel);
    progress.replaceChildren(el("div", { className: "sbx-bar" }, bar), row(el("div", {}, text, trouble), stop));
    root.classList.add("running");
    document.body.classList.remove("sbx-open");
    tab = "bench";
    bench.error = bench.saved = "";
    try {
      const onProgress = (done, total, what, disturbed) => {
        bar.style.width = `${done / total * 100}%`;
        text.textContent = what;
        trouble.textContent = disturbed.length ? ` Times will not be comparable: ${disturbed.join(", ")}.` : "";
      };
      const result = await Sandbox.bench.run({ length, load: bench.load, onProgress });
      if (result) {
        bench.previous = bench.result;
        bench.result = result;
        store.write("last", result);
        if (bench.against === "none") bench.against = store.read("baseline") ? "baseline" : bench.previous ? "previous" : "none";
      } else bench.error = "Stopped.";
    } catch (err) { console.error(err); bench.error = String(err.message || err); }
    root.classList.remove("running");
    refresh();
    Sandbox.restart(); // the panel is back and larger, which changes the distance of the camera
    const shown = document.getElementById(bench.error ? "sbx-bench-error" : "sbx-result");
    if (shown) shown.scrollIntoView();
    return bench.result;
  }

  function seconds(length) {
    const { rounds, warm, timed } = Sandbox.bench.LENGTHS[length];
    return Math.round(Sandbox.probe.qualities().length * Sandbox.bench.SCENES.length * rounds * ((warm + timed) / 60 + 0.1) + 3);
  }

  function drawBench() {
    const { result } = bench, against = earlier();
    const start = (text, length) => button(text, () => runBench(length), { className: "sbx-btn main" });
    return [
      section(null, row(start("Full run", "full"), start("Short run", "short")),
        hint(`The same ${Sandbox.bench.SCENES.length} scenes in every graphics setting, several times. `
          + `About ${seconds("full")} or ${seconds("short")} seconds at 60 pictures per second. `
          + "Do not touch or turn the device meanwhile. A full run finds smaller differences.")),
      section("Draw every picture", pick(LOADS, bench.load, (v) => { bench.load = Number(v); refresh(); })),
      bench.error && el("p", { className: "sbx-error", id: "sbx-bench-error" }, bench.error),
      ...(result ? [
        el("section", { id: "sbx-result" }, el("h4", {}, `Result of ${when(result)}`),
          resultNotes(result, against), resultTables(result, against),
          el("details", {}, el("summary", {}, "What the columns mean"),
            Sandbox.metricsFor(result).map((m) => hint(`${m.title}: ${m.hint}.`)))),
        section("Compare with", pick(comparisons(), bench.against, (id) => { bench.against = id; refresh(); }),
          bench.against === "other" && otherResult()),
        section("Keep", row(
          button("Save as baseline", () => {
            bench.saved = store.write("baseline", result) ? "Saved as baseline." : "The browser does not allow to save it.";
            refresh();
          }),
          button("Copy JSON", (e) => copy(JSON.stringify(result), e.target)),
          button("Copy table", (e) => copy(Sandbox.benchText(result, against), e.target)),
          button("Download", () => download(result))), bench.saved && hint(bench.saved)),
      ] : []),
    ];
  }
  const comparisons = () => ({
    none: "Nothing",
    ...(store.read("baseline") && { baseline: "Baseline" }),
    ...(bench.previous && { previous: "Run before" }),
    other: "Another result",
  });
  function otherResult() {
    const file = el("input", { type: "file", accept: ".json,application/json", hidden: true });
    file.addEventListener("change", async () => { if (file.files[0]) loadOther(await file.files[0].text()); });
    return [
      el("textarea", {
        placeholder: "Paste a result (JSON) here", rows: 3, ariaLabel: "Result to compare with", oninput: (e) => loadOther(e.target.value),
      }),
      row(el("label", { className: "sbx-btn" }, "Open a file", file)),
      bench.message && el("p", { className: "sbx-error" }, bench.message),
      bench.other && hint(`Compared with ${when(bench.other)}, version ${bench.other.game}, ${bench.other.device.gpu}`),
    ];
  }
  function loadOther(text) {
    bench.other = null; bench.message = "";
    try { bench.other = Sandbox.readResult(JSON.parse(text)); } catch (err) {
      if (text.trim()) bench.message = err instanceof SyntaxError ? "This is not a benchmark result." : err.message;
    }
    refresh();
  }
  function download(result) {
    const href = URL.createObjectURL(new Blob([JSON.stringify(result, null, 1)], { type: "application/json" }));
    el("a", { href, download: `cuxrosa-bench-${(result.date || "undated").slice(0, 16).replace(/[T:]/g, "-")}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
  }

  function resultNotes(result, against) {
    const notes = [], { device } = result, capped = result.cells.filter((cell) => cell.capped).length;
    const compared = Sandbox.compare(result, against), { times, counts } = compared.obstacles;
    if (against) {
      notes.push(el("p", { className: "sbx-fact" }, el("b", {}, compared.summary)));
      if (times.length) notes.push(hint(`Times are not comparable. ${times.join(". ")}.`));
      if (counts.length) notes.push(hint(`Counts are not comparable. ${counts.join(". ")}.`));
      notes.push(...[...compared.changed, ...compared.missing].map((text) => hint(`${text}.`)));
      notes.push(hint("▼ better, ▲ worse, = the same, ~ no clear difference. Below: the earlier value."));
    } else if (result.disturbed.length) notes.push(hint(`This run was disturbed, its times are not reliable: ${result.disturbed.join(", ")}.`));
    if (device.software) notes.push(hint("Drawn by software: frame times say nothing about real graphics cards. The counts are exact."));
    if (capped) {
      notes.push(hint(`Display limit: in ${capped} of ${result.cells.length} tests the pictures came as fast as the display asks for them, `
        + `${Math.round(1000 / device.display)} per second, so differences may not show. ${device.software ? "" : '"Draw+GPU" has no such limit. '}`
        + "Or draw every picture several times."));
    }
    if (device.display > 25 && !device.software) {
      notes.push(hint("The display asks for only about 30 pictures per second. Is the power saving mode on?"));
    }
    if (result.load > 1) notes.push(hint(`Every picture was drawn ${result.load} times.`));
    return notes;
  }
  const SIGNS = { better: "▼ ", worse: "▲ ", same: "=", unclear: "~" };
  function resultTables(result, against) {
    const { rows } = Sandbox.compare(result, against), metrics = Sandbox.metricsFor(result);
    const value = ({ text, before, change, verdict }) => el("td", { className: verdict }, text,
      against && el("small", {}, (SIGNS[verdict] ?? "") + (verdict === "same" || verdict === "unclear" ? "" : change)),
      against && verdict !== "same" && el("small", { className: "was" }, before));
    return [...new Set(result.cells.map((cell) => cell.quality))].map((quality) => {
      const list = rows.filter((r) => r.cell.quality === quality);
      const head = metrics.map((m) => el("th", { title: m.hint }, m.title, m.unit && el("small", {}, " " + m.unit)));
      return el("div", { className: "sbx-scroll" }, el("table", {},
        el("thead", {}, el("tr", {}, el("th", {}, `${quality}, ${list[0].cell.canvas.join(" x ")}`), head)),
        el("tbody", {}, list.map(({ cell, metrics: values }) => el("tr", {},
          el("th", {}, cell.title, cell.capped && el("small", {}, " display limit")), metrics.map((m) => value(values[m.id])))))));
    });
  }

  /* ---------- Live numbers ---------- */
  const KEPT = 150;
  const live = { gaps: [], steps: [], renders: [], counts: null };
  const average = (list) => list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
  const push = (list, v) => { list.push(v); if (list.length > KEPT) list.shift(); };
  let ticks = 0;

  // Called after every picture
  function onFrame({ gap, step, render, counts }) {
    if (gap > 0 && gap < 1000) push(live.gaps, gap);
    if (counts) live.counts = counts; else { push(live.steps, step); push(live.renders, render); }
    if (!o().ui || ++ticks % 15) return; // four times a second is easy to read and costs little
    const fps = live.gaps.length ? 1000 / average(live.gaps.slice(-60)) : 0, c = live.counts;
    status.fps.textContent = pill.textContent = `${Math.round(fps)} FPS`;
    status.more.textContent = `CPU ${(average(live.steps) + average(live.renders)).toFixed(1)} ms` + (c ? `, ${c.draws} draws` : "");
    if (!open) return;
    if (tab === "stats") drawStats(fps, c);
    const drawn = document.getElementById("sbx-drawn");
    if (drawn && c) drawn.textContent = `. Whole picture: ${c.tris} triangles, ${c.draws} draws`;
  }

  function drawStats(fps, c) {
    const box = document.getElementById("sbx-numbers"), graph = document.getElementById("sbx-graph");
    if (!box || !graph) return;
    const sorted = [...live.gaps].sort((a, b) => a - b), worst = sorted[sorted.length - 1] || 0;
    const facts = [
      ["Pictures per second", fps.toFixed(0)],
      ["Frame, middle", `${(sorted[sorted.length >> 1] || 0).toFixed(1)} ms`], ["Frame, worst", `${worst.toFixed(1)} ms`],
      ["CPU step", `${average(live.steps).toFixed(2)} ms`], ["CPU render", `${average(live.renders).toFixed(2)} ms`],
      ...(o().view === "layers" ? [["See-through layers", Sandbox.views.measureLayers().average.toFixed(2)]] : []),
      ...(c ? [["Draw calls", c.draws], ["GL calls", c.calls], ["Triangles", c.tris], ["Upload per frame", `${c.uploadBytes} B`]] : []),
      ...Object.entries(Sandbox.probe.engineStats()),
      ...Object.entries(Sandbox.probe.objects()).filter(([, n]) => n),
    ];
    box.replaceChildren(...facts.map(([k, v]) => el("div", {}, el("span", {}, k), el("b", {}, String(v)))));

    // One bar per frame, the newest on the right; lines at 60 and 30 pictures per second
    const ratio = Math.min(2, window.devicePixelRatio || 1), w = graph.clientWidth, h = 64;
    const top = Math.max(40, Math.min(worst * 1.1, 120));
    if (graph.width !== Math.round(w * ratio)) { graph.width = Math.round(w * ratio); graph.height = h * ratio; }
    const ctx = graph.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const y = (ms) => h - Math.min(1, ms / top) * h, bar = (w - 34) / KEPT;
    live.gaps.forEach((ms, i) => {
      ctx.fillStyle = ms > 35 ? "#dc3c3d" : ms > 17.6 ? "#fbb315" : "#0aac23";
      ctx.fillRect((KEPT - live.gaps.length + i) * bar, y(ms), Math.max(1, bar - 0.6), h - y(ms));
    });
    ctx.font = "10px system-ui,sans-serif"; ctx.textBaseline = "middle";
    for (const ms of [1000 / 60, 1000 / 30]) {
      ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(0, y(ms), w - 32, 1);
      ctx.fillStyle = "#cbd5e1"; ctx.fillText(`${ms.toFixed(1)}`, w - 29, y(ms));
    }
  }

  /* ---------- The frame around it ---------- */
  let root, panel, body, tabs, pill, progress, status, notice, problems, open = true, tab = "scenes", controls;

  // ready() runs once the panel has its size
  function build(listenToView, ready) {
    const area = el("div", { id: "sbx-view" });
    status = { fps: el("b", {}, "-- FPS"), more: el("span", {}, "") };
    controls = el("div", { className: "sbx-controls" });
    tabs = el("nav", {});
    body = el("div", { id: "sbx-body" });
    progress = el("div", { id: "sbx-progress" });
    const close = button("✕", () => show(false), { title: "Hide the panel (H hides everything)", ariaLabel: "Hide the panel" });
    const header = el("header", {}, controls, el("div", { className: "sbx-status" }, status.fps, status.more), close);
    panel = el("aside", { id: "sbx-panel" }, header, tabs, body, progress);
    pill = button("Sandbox", () => show(true), { id: "sbx-pill", ariaLabel: "Show the panel of the sandbox" });
    notice = el("div", { id: "sbx-notice" });
    problems = el("div", { id: "sbx-problems" });
    root = el("div", { id: "sandbox" }, area, panel, pill, notice);
    // The game listens on the whole window and forbids scrolling, selecting and the menu of long presses
    for (const type of ["wheel", "selectstart", "contextmenu"]) panel.addEventListener(type, (e) => e.stopPropagation());
    for (const type of ["keydown", "keyup"]) {
      panel.addEventListener(type, (e) => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) e.stopPropagation(); });
    }
    listenToView(area);
    window.addEventListener("resize", refresh);
    const done = () => { document.body.append(root, problems); ready(); };
    const href = GAME_ROOT + "css/sandbox.css" + GAME_VERSION;
    document.head.append(el("link", { rel: "stylesheet", href, onload: done, onerror: done }));
  }
  const show = (on) => { open = on; refresh(); };
  // A mistake in the address or in a content file. Stays until it is clicked, also when the panel is hidden
  function problem(text) {
    const note = button(text, () => note.remove());
    problems.append(note);
  }
  function openTab(id) {
    tab = id;
    if (TABS[id].open) TABS[id].open();
    body.scrollTop = 0;
    refresh();
  }

  // Shows the options as they are now
  function refresh() {
    if (!root || !o() || root.classList.contains("running")) return; // no options: the window has changed before the first scene
    root.hidden = !o().ui;
    document.body.classList.toggle("sbx-open", o().ui && open);
    root.classList.toggle("closed", !open);
    document.body.classList.toggle("sbx-table", tab === "bench" && Boolean(bench.result)); // more room for the results
    const { probe } = Sandbox, all = probe.qualities(), next = all[(all.indexOf(probe.quality()) + 1) % all.length];
    controls.replaceChildren(
      button(o().pause ? "▶" : "❚❚", () => Sandbox.set({ pause: !o().pause }),
        { title: "Pause (O)", ariaLabel: o().pause ? "Go on" : "Pause" }),
      button("▶❚", Sandbox.step, { title: "One step (.)", ariaLabel: "One step" }),
      button("↻", Sandbox.restart, { title: "Start the scene again (R)", ariaLabel: "Start the scene again" }),
      button(probe.qualityTitle(probe.quality()), () => Sandbox.set({ quality: next }),
        { title: "Graphics setting", className: "sbx-btn text" }));
    tabs.replaceChildren(...Object.entries(TABS).map(([id, t]) => {
      const on = id === tab;
      return button(t.title, () => openTab(id), { className: on ? "on" : "", ariaPressed: on });
    }));
    const { scrollTop } = body, scrolled = [...body.querySelectorAll(".sbx-scroll")].map((x) => x.scrollLeft);
    body.replaceChildren(...TABS[tab].draw().flat(3).filter(Boolean));
    body.scrollTop = scrollTop;
    [...body.querySelectorAll(".sbx-scroll")].forEach((x, i) => { x.scrollLeft = scrolled[i] || 0; });
  }

  Sandbox.panel = {
    build, refresh, openTab, problem, frame: onFrame, runBench,
    // The stick and the buttons of the game need the whole picture on a phone
    makeWay() { if (!wide() || window.innerHeight < 500) show(false); },
    get result() { return bench.result; },
    // How much of the window the panel hides, in CSS pixels
    cover() {
      if (!root || !open || !o().ui || root.classList.contains("running")) return { right: 0, bottom: 0 };
      return wide() ? { right: panel.offsetWidth, bottom: 0 } : { right: 0, bottom: panel.offsetHeight };
    },
    skipping(left) { notice.textContent = left > 0 ? `Playing at top speed, ${Math.ceil(left)} s to go` : ""; if (!left) refresh(); },
  };
}
