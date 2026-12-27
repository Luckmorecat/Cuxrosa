/* The recorder for the speed of a run (src/ui/recorder.js): does its report say what really happened? */
"use strict";
const assert = require("assert");

const PHONE = { viewport: { width: 750, height: 830 }, isMobile: true, hasTouch: true }; // a small one is tried, too
const HZ = 1000 / 120;

// A run on a 120 Hz display. pictures(n, gap): n pictures, that many ms apart, or gap() ms; every one costs `cost` ms
async function start(env, options) {
  const game = await env.open({ frozen: true, context: { viewport: { width: 240, height: 135 } }, ...options }); // small, because every picture is really drawn
  await game.page.evaluate(() => {
    window.cost = { stepGameplay: 0, drawScene: 0, renderOverlay: 0, updateHUD: 0 };
    for (const name in cost) { const original = window[name]; window[name] = (...a) => { __T.now += cost[name]; return original(...a); }; }
    window.time = __T.now; // of the display: __T.now also moves while a picture is made
    window.pictures = (n, gap) => {
      for (let i = 0; i < n; i++) {
        time += typeof gap === "function" ? gap() : gap; __T.now = time;
        for (const cb of __T.raf.splice(0)) cb(time);
      }
    };
    window.report = () => recorder.report();
    __GAME__.start();
    G.player.invuln = 1e9;
    setModeUI("pause");
    document.getElementById("btn-record").click();
  });
  return game;
}
// The numbers of a line that starts with `title`, after the line that contains `after`
function numbers(report, title, after = "") {
  const line = report.slice(report.indexOf(after)).split("\n").find((l) => l.startsWith(title + " "));
  assert(line, `no line "${title}" after "${after}" in\n${report}`);
  return line.slice(title.length).trim().split(/\s+/).map(Number);
}
const near = (value, want, off, what) => assert(Math.abs(value - want) <= off, `${what}: ${value}, not ${want}`);

module.exports = [
  {
    name: "recorder:says-what-happened",
    async run(env) {
      const { page } = await start(env);
      const report = await page.evaluate((HZ) => {
        pictures(300, HZ); // the check of the display
        setModeUI("play");
        cost.stepGameplay = 1; cost.drawScene = 2; cost.renderOverlay = 0.5;
        for (let i = 0; i < 20; i++) { pictures(29, HZ); cost.drawScene = 9; pictures(1, HZ); cost.drawScene = 2; pictures(1, HZ * 2); }
        setModeUI("pause");
        pictures(40, HZ); time += 60000; // must not count, however long it is
        __GAME__.setQuality("low");
        setModeUI("play");
        pictures(240, HZ);
        return recorder.report();
      }, HZ);
      for (const hz of report.match(/display with nothing to draw and no touch: (.*)/)[1].match(/[\d.]+ Hz/g)) near(parseFloat(hz), 120, 0.1, "the display");
      const [, high, highFps, late] = report.match(/== high \d+x\d+: (\d+) pictures, ([\d.]+) per second, (\d+) late/).map(Number);
      assert.deepEqual([high, late], [620, 20]);
      near(highFps, 619 / (599 + 40) * 120, 0.1, "pictures per second with high");
      const [, low, lowFps, lowLate] = report.match(/== low \d+x\d+: (\d+) pictures, ([\d.]+) per second, (\d+) late/).map(Number);
      assert.deepEqual([low, lowLate], [240, 0]);
      near(lowFps, 120, 0.1, "pictures per second with low");
      assert.match(report, /ms between pictures: 8:599 17:20\n/);
      // A step of the rules costs 1 ms, and at 120 Hz only every second picture has one
      near(numbers(report, "rules")[0], 0.5, 0.06, "rules");
      assert.equal(numbers(report, "scene")[1], 2);
      assert.equal(numbers(report, "scene")[4], 9);
      near(numbers(report, "overlay")[1], 0.5, 0.01, "overlay");
      assert.equal(numbers(report, "late", "just before a late one")[3], 9, "the picture before a late one is not blamed");
      near(numbers(report, "others", "just before a late one")[3], 2, 0.01, "scene of the others");
      assert.match(report, /late ones: 20 scattered, 0 in 0 stretches/);
      assert.match(report, /^\S+s [1-9|]*1112111[1-9|]*$/m, "the rhythm");
    },
  },
  {
    name: "recorder:graphics-settings", // every size that the automatic resolution chooses and every mix of the player on its own
    async run(env) {
      const { page } = await start(env, { auto: true });
      const { report, drawn, full, small, learnt } = await page.evaluate((HZ) => {
        const full = engine.canvas.width, drawn = {};
        const { drawScene } = window, setScale = engine.setScale;
        window.drawScene = () => { const { width, height } = engine.canvas, key = `${width}x${height}`; drawn[key] = (drawn[key] || 0) + 1; drawScene(); };
        engine.setScale = function (scale) { __T.now += 5; setScale.call(this, scale); };
        for (const name of ["drawEffects", "drawWarnings"]) { const original = engine[name]; engine[name] = function () { __T.now += 1; original.call(this); }; }
        pictures(30, 60); // the display is checked. That these are slow says nothing about the game
        const learnt = [autoResolution.clock, autoResolution.scale];
        delete drawn[`${full}x${engine.canvas.height}`]; // after the check the pause screen is drawn, too
        setModeUI("play");
        cost.drawScene = 2;
        pictures(400, () => engine.canvas.width === full ? 40 : 16); // one step is enough
        const sizes = { ...drawn }, small = engine.canvas.width;
        const mix = (values, n) => { setModeUI("pause"); useGraphics({ ...engine.graphics, ...values }); setModeUI("play"); pictures(n, HZ); };
        mix({ fx: "basic" }, 10); mix({ outline: "off" }, 20); mix({ outline: "all" }, 30);
        return { report: recorder.report(), drawn: sizes, full, small, learnt };
      }, HZ);
      assert.deepEqual(learnt, [0, 1], "the automatic resolution looks at the pictures of the check");
      assert(small < full, "the picture has not become smaller");
      const count = (title) => Number((report.match(new RegExp(`^== ${title}: (\\d+) pictures`, "m")) || assert.fail(`no "${title}" in\n${report}`))[1]);
      const [large, less] = Object.keys(drawn);
      assert.deepEqual([count(`high ${large}`), count(`high ${less} \\(automatic: 85%\\)`)], [drawn[large], drawn[less]], "pictures of each size");
      const part = report.slice(report.indexOf(`== high ${less}`));
      assert.deepEqual([numbers(part, "scene")[1], numbers(part, "overlay")[4]], [4, 0], "effects and warnings belong to the 3D picture");
      assert.deepEqual([numbers(part, "scene")[4], numbers(part, "rules")[4]], [9, 0], "the time for another size, too");
      assert.match(report, /^Resolution 2×, Effects Max, Smooth edges On, Shading Full, Outlines All, Shadows All, Automatic resolution On$/m);
      // The first mix came back later. It is one and the same
      assert.deepEqual([count(`custom ${less}.*`), count(`custom-2 ${less}.*`)], [40, 20]);
      assert.match(report, /^Resolution 2×, Effects Basic, .* Outlines Off,/m);
      assert.match(report, /^0 +high +100% /m);
      assert.match(report, /^\d0 +high +85% /m);
      assert(!report.includes("undefined"));
    },
  },
  {
    // As a Galaxy Z Fold 8 did it: 120 Hz while a finger moves, 60 Hz soon after, and during the checks
    name: "recorder:display-that-wants-to-be-touched",
    async run(env) {
      const { page } = await start(env);
      const report = await page.evaluate((HZ) => {
        pictures(120, HZ * 2);
        setModeUI("play");
        for (let i = 0; i < 4; i++) {
          for (let k = 0; k < 100; k++) { window.dispatchEvent(new PointerEvent("pointermove", { pointerType: "touch", pointerId: 7 })); pictures(1, HZ); }
          pictures(12, HZ); // the display takes a moment to notice
          pictures(20, HZ * 2);
        }
        return recorder.report();
      }, HZ);
      near(parseFloat(report.match(/no touch: ([\d.]+) Hz/)[1]), 60, 0.1, "the display during the check");
      near(parseFloat(report.match(/at its best: ([\d.]+) Hz/)[1]), 120, 0.1, "the display at its best");
      assert.match(report, /== high \S+ 528 pictures, [\d.]+ per second, 80 late/);
      assert.match(report, /late ones: 0 scattered, 80 in 4 stretches of 6 or more in a row \([\d.]+s:20 /);
      assert.match(report, /last touch: up to 100 ms 0 of 4\d\d, up to 500 ms 80 of 8\d, up to 2000 ms 0 of 0, longer 0 of 0/); // one picture is right on the edge
    },
  },
  {
    name: "recorder:leaves-no-listeners",
    async run(env) {
      const { page } = await start(env);
      assert.deepEqual(await page.evaluate(() => {
        const move = () => { recorder.touched = 0; window.dispatchEvent(new PointerEvent("pointermove")); return recorder.touched > 0; };
        const on = move();
        recorder.stop();
        return [on, move()];
      }), [true, false]);
    },
  },
  {
    name: "recorder:slow-display",
    async run(env) {
      const { page } = await start(env);
      const report = await page.evaluate(() => { pictures(200, 1000 / 60); setModeUI("play"); pictures(120, 1000 / 60); return recorder.report(); });
      near(parseFloat(report.match(/display with nothing to draw and no touch: ([\d.]+) Hz/)[1]), 60, 0.1, "the display");
      assert.match(report, /120 pictures, 60\.0 per second, 0 late/, "pictures are not late if the display cannot do more");
    },
  },
  {
    name: "recorder:check-of-the-display",
    async run(env) {
      const { page } = await start(env);
      const r = await page.evaluate((HZ) => {
        let drawn = 0;
        const original = window.drawScene;
        window.drawScene = () => { drawn++; original(); };
        const during = (n) => { drawn = 0; pictures(n, HZ); return drawn; };
        const out = { check: during(100), rest: (during(150), during(20)) };
        setModeUI("play"); during(10); setModeUI("pause");
        during(10);
        __GAME__.setQuality("low"); // brings an empty canvas
        out.settings = during(10);
        setModeUI("play"); during(10); setModeUI("pause");
        during(10);
        engine.canvas.width++; // like turning the phone
        out.turned = during(10);
        engine.resize();
        // Nothing of this brings another canvas, all the same it has to be seen
        setModeUI("play"); during(10); setModeUI("pause");
        during(10);
        useGraphics({ ...engine.graphics, outline: "off" });
        out.option = during(10);
        setModeUI("play"); during(10); setModeUI("pause");
        during(10);
        engine.lost = true; during(10); engine.lost = false; // the graphics come back empty
        out.lost = during(10);
        out.blurAgain = !document.body.classList.contains("checking-display");
        setModeUI("play"); during(10); finishRun(false);
        out.fall = during(100); // the hero falls before the summary comes, and only then the check begins
        during(20);
        out.summary = during(100);
        recorder.stop();
        setModeUI("play"); setModeUI("pause");
        out.off = during(10);
        return out;
      }, HZ);
      assert.deepEqual(r, { check: 0, rest: 20, settings: 10, turned: 10, option: 10, lost: 10, blurAgain: true, fall: 100, summary: 0, off: 10 });
    },
  },
  {
    name: "recorder:graphics-card",
    async run(env) {
      const { page } = await start(env);
      const report = await page.evaluate((HZ) => {
        // Answers come three pictures later. Asking for one that is not there, or two at once, is an error
        let open = null, picture = 0, disjoint = false;
        const timer = {
          TIME_ELAPSED_EXT: 1, QUERY_RESULT_EXT: 2, QUERY_RESULT_AVAILABLE_EXT: 3, GPU_DISJOINT_EXT: 4,
          createQueryEXT: () => ({}), deleteQueryEXT(q) { q.deleted = true; },
          beginQueryEXT(_, q) { if (open) throw new Error("two at once"); open = q; },
          endQueryEXT() { if (!open) throw new Error("none is open"); open.from = picture; open = null; },
          getQueryObjectEXT(q, what) { if (q.deleted) throw new Error("deleted"); return what === 3 ? picture >= q.from + 3 : 6.5e6; },
        };
        const proto = WebGLRenderingContext.prototype, { getExtension, getParameter } = proto;
        proto.getExtension = function (name) { return name === "EXT_disjoint_timer_query" ? timer : getExtension.call(this, name); };
        proto.getParameter = function (what) { return what === 4 ? disjoint : getParameter.call(this, what); };
        setModeUI("play");
        const play = (n) => { for (let i = 0; i < n; i++) { picture++; pictures(1, HZ); } };
        play(100);
        __GAME__.setQuality("low"); // the answers for the old canvas never come
        disjoint = true; play(50); // these are nonsense
        return recorder.report();
      }, HZ);
      assert.deepEqual(numbers(report, "gpu", "== high"), [6.5, 6.5, 6.5, 6.5, 6.5]);
      assert.match(report.slice(report.indexOf("== low")), /gpu +unknown/);
    },
  },
  {
    name: "recorder:full",
    async run(env) {
      const { page } = await start(env);
      const report = await page.evaluate((HZ) => {
        setModeUI("play");
        pictures(5, HZ);
        for (const c in recorder.data) recorder.data[c].copyWithin(5, 0, 5);
        recorder.count = 71998; // as if ten minutes had passed
        pictures(10, HZ);
        return [recorder.count, recorder.report().includes("The recording is full")];
      }, HZ);
      assert.deepEqual(report, [72000, true]);
    },
  },
  {
    name: "recorder:on-a-phone",
    async run(env) {
      for (const viewport of [PHONE.viewport, { width: 360, height: 640 }]) {
        const { page, context } = await env.open({ context: { ...PHONE, viewport } });
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await page.tap("#btn-play");
        await page.evaluate(() => { G.player.invuln = 1e9; });
        await page.tap("#btn-pause");
        assert.equal(await page.isVisible("#btn-copy-record"), false, "there is nothing to copy yet");
        await page.tap("#btn-record");
        assert.equal(await page.textContent("#btn-record"), "Stop Recording");
        await page.waitForFunction(() => recorder.checks.length);
        await page.tap("#btn-resume");
        await page.waitForFunction(() => recorder.count > 20);
        await page.tap("#btn-pause");
        await page.tap("#btn-copy-record");
        await page.waitForFunction(() => document.getElementById("btn-copy-record").textContent === "Copied");
        const report = await page.evaluate(() => navigator.clipboard.readText());
        for (const part of ["CUXROSA SPEED RECORDING", "browser: Mozilla", "gpu: ", " Hz at ", "== high", "== every 10 seconds"]) assert(report.includes(part), `"${part}" is missing in\n${report}`);
        assert(numbers(report, "after")[4] > 0, "the time after the game is missing");
        await page.evaluate(() => { setModeUI("play"); finishRun(false); });
        await page.tap("#btn-end-copy-record");
        await page.waitForFunction(() => document.getElementById("btn-end-copy-record").textContent === "Copied");
      }
    },
  },
  {
    name: "recorder:not-in-the-sandbox",
    async run(env) {
      const { page } = await env.open({ url: require("url").pathToFileURL(env.game).href + "#sandbox" });
      await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready);
      assert.equal(await page.evaluate(() => document.getElementById("btn-record").hidden), true);
    },
  },
];
