#!/usr/bin/env node
/* Test runner. Usage: node tests/run.js [filter...] [--update] [--kind sim,fx,ui] [--game path] [--ref path] [--jobs n] [--list]
   See tests/README.md. Exit code: 0 all good, 1 something failed, 2 could not start.

   Tests run side by side, each in a page of its own, with one browser per job. Two marks help with that:
     slow   takes several seconds: starts first, so that nobody waits for it at the end
     alone  measures time or starts a browser itself: runs after all others, with the machine to itself */
"use strict";
const os = require("os");
const { resolveGame, launch, openGame } = require("./lib/game.js");

function parseArgs(argv) {
  const o = { filters: [], update: false, list: false, kinds: ["sim", "fx", "ui"], game: null, ref: null, jobs: Math.min(4, os.cpus().length) };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--update") o.update = true;
    else if (a === "--list") o.list = true;
    else if (a === "--kind") o.kinds = (argv[++i] || "").split(",");
    else if (a === "--game") o.game = argv[++i];
    else if (a === "--ref") o.ref = argv[++i];
    else if (a === "--jobs") o.jobs = Number(argv[++i]);
    else if (a.startsWith("--")) { console.error(`Unknown option ${a}`); process.exit(2); }
    else o.filters.push(a);
  }
  if (o.kinds.some((k) => !["sim", "fx", "ui"].includes(k))) { console.error("--kind takes sim, fx and/or ui, separated by commas"); process.exit(2); }
  if (!(Number.isInteger(o.jobs) && o.jobs > 0)) { console.error("--jobs takes the number of tests that run at the same time"); process.exit(2); }
  return o;
}

const LIMIT_MS = 90000;
const LATE_MS = 60; // an error of the page can arrive a moment after the test has ended
function withLimit(promise) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`took longer than ${LIMIT_MS / 1000} s`)), LIMIT_MS); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/* A page does not wait until its pictures are drawn. What is left over goes on after the page is closed, and the next page of
   this browser cannot even load meanwhile. Reading one pixel waits for all of it. */
function finishDrawing(page) {
  const read = page.evaluate(() => {
    const gl = typeof engine !== "undefined" && engine && engine.gl;
    if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }).catch(() => {}); // the page may be gone, or broken on purpose
  let timer;
  return Promise.race([read, new Promise((resolve) => { timer = setTimeout(resolve, LIMIT_MS); })]).finally(() => clearTimeout(timer));
}

// Runs one test in `browser`. Returns what to print and how to count it.
async function runTest(test, browser, game) {
  const pages = [];
  const env = {
    browser, game,
    async open(options = {}) { const p = await openGame(browser, options.game || game, options); pages.push(p); return p; },
  };
  const started = Date.now();
  let error = null, note = "";
  try { note = (await withLimit(test.run(env))) || ""; } catch (err) { error = err instanceof Error ? err : new Error(`threw ${err}`); }
  const ms = `${Date.now() - started} ms`;
  await new Promise((resolve) => setTimeout(resolve, LATE_MS));
  const errors = pages.flatMap((p) => p.errors).slice(0, 5).join("\n"); // before closing, which cuts off requests
  if (errors && error) error.message += "\nthe page also reported:\n" + errors;
  else if (errors) error = new Error("the page reported errors:\n" + errors);
  for (const p of pages) {
    await finishDrawing(p.page);
    await p.close().catch(() => {});
  }

  const indent = (s) => String(s).split("\n").map((l) => "        " + l).join("\n");
  if (test.xfail) {
    if (!error) return { result: "fail", text: `FIXED?  ${test.name}\n${indent("This known bug no longer shows up. If that is intended, remove its xfail entry so it stays fixed.")}` };
    if (!test.xfail.match.test(error.message)) {
      return { result: "fail", text: `FAIL    ${test.name}\n${indent(`Expected to fail with ${test.xfail.match}, but it failed differently:\n${error.message}`)}` };
    }
    return { result: "xfail", text: `known   ${test.name}  (${ms})\n${indent(test.xfail.reason)}` };
  }
  if (error) return { result: "fail", text: `FAIL    ${test.name}  (${ms})\n${indent(error.message || error)}` };
  return { result: "pass", text: `ok      ${test.name}  (${ms})${note ? "  " + note : ""}` };
}

/* Runs all tests, up to `jobs` at the same time, and calls done(outcome) for each, in the order of the list. */
async function runAll(tests, { jobs, game }, done) {
  const outcomes = new Map();
  let printed = 0;
  const work = async (queue, browser) => {
    for (let test = queue.shift(); test; test = queue.shift()) {
      if (!browser || !browser.isConnected()) browser = await launch(); // a crash costs one test, not all that follow
      outcomes.set(test, await runTest(test, browser, game));
      while (outcomes.has(tests[printed])) done(tests[printed], outcomes.get(tests[printed++]));
    }
    if (browser) await browser.close();
  };
  const together = tests.filter((t) => !t.alone), queue = [...together.filter((t) => t.slow), ...together.filter((t) => !t.slow)];
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, () => work(queue)));
  await work(tests.filter((t) => t.alone));
}

(async () => {
  const opt = parseArgs(process.argv.slice(2));
  const game = resolveGame(opt.game);
  const ref = opt.ref && resolveGame(opt.ref);
  console.log(`game: ${game}`);

  const all = [
    ...(await require("./traces.test.js").list({ game, ref, opt })),
    ...require("./smoke.test.js"),
    ...require("./content.test.js"),
    ...require("./guide.test.js"),
    ...require("./render.test.js"),
    ...require("./layers.test.js"),
    ...require("./models.test.js"),
    ...require("./graphics.test.js"),
    ...require("./effects.test.js"),
    ...require("./compare.test.js"),
    ...require("./sandbox.test.js"),
    ...require("./time.test.js"),
    ...require("./mouse.test.js"),
    ...require("./recorder.test.js"),
    ...require("./robust.test.js"),
    ...require("./bugs.test.js"),
  ].filter((t) => !opt.filters.length || opt.filters.some((f) => t.name.includes(f)))
    .filter((t) => !opt.update || t.name.startsWith("trace:")); // only traces have something to update
  const tests = [...all.filter((t) => !t.alone), ...all.filter((t) => t.alone)];

  if (opt.list) { for (const t of tests) console.log(t.name + (t.xfail ? "  (expected to fail)" : "")); return; }
  if (!tests.length) { console.error("No test matches."); process.exit(2); }

  const count = { pass: 0, xfail: 0, fail: 0 };
  const failed = [];
  const t0 = Date.now();
  await runAll(tests, { jobs: opt.jobs, game }, (test, { result, text }) => {
    count[result]++;
    if (result === "fail") failed.push(test.name);
    console.log(text);
  });
  console.log(`\n${count.pass} passed, ${count.fail} failed, ${count.xfail} known bugs, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (failed.length) console.log("failed: " + failed.join(", "));
  process.exit(count.fail ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(2); });
