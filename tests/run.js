#!/usr/bin/env node
/* Test runner. Usage: node tests/run.js [filter...] [--update] [--kind sim,fx,ui] [--game path] [--ref path] [--list]
   See tests/README.md. Exit code: 0 all good, 1 something failed, 2 could not start. */
"use strict";
const { resolveGame, launch, openGame } = require("./lib/game.js");

function parseArgs(argv) {
  const o = { filters: [], update: false, list: false, kinds: ["sim", "fx", "ui"], game: null, ref: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--update") o.update = true;
    else if (a === "--list") o.list = true;
    else if (a === "--kind") o.kinds = (argv[++i] || "").split(",");
    else if (a === "--game") o.game = argv[++i];
    else if (a === "--ref") o.ref = argv[++i];
    else if (a.startsWith("--")) { console.error(`Unknown option ${a}`); process.exit(2); }
    else o.filters.push(a);
  }
  if (o.kinds.some((k) => !["sim", "fx", "ui"].includes(k))) { console.error("--kind takes sim, fx and/or ui, separated by commas"); process.exit(2); }
  return o;
}

const LIMIT_MS = 90000;
function withLimit(promise) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`took longer than ${LIMIT_MS / 1000} s`)), LIMIT_MS); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

(async () => {
  const opt = parseArgs(process.argv.slice(2));
  const game = resolveGame(opt.game);
  const ref = opt.ref && resolveGame(opt.ref);
  const browser = await launch();
  console.log(`game: ${game}`);

  const tests = [
    ...(await require("./traces.test.js").list({ browser, game, ref, opt })),
    ...require("./smoke.test.js"),
    ...require("./content.test.js"),
    ...require("./compare.test.js"),
    ...require("./sandbox.test.js"),
    ...require("./bugs.test.js"),
  ].filter((t) => !opt.filters.length || opt.filters.some((f) => t.name.includes(f)))
    .filter((t) => !opt.update || t.name.startsWith("trace:")); // only traces have something to update

  if (opt.list) { for (const t of tests) console.log(t.name + (t.xfail ? "  (expected to fail)" : "")); await browser.close(); return; }
  if (!tests.length) { console.error("No test matches."); await browser.close(); process.exit(2); }

  const count = { pass: 0, xfail: 0, fail: 0 };
  const failed = [];
  const t0 = Date.now();
  for (const test of tests) {
    const pages = [];
    const env = {
      browser, game,
      async open(options = {}) { const p = await openGame(browser, options.game || game, options); pages.push(p); return p; },
    };
    const started = Date.now();
    let error = null, note = "";
    try {
      note = (await withLimit(test.run(env))) || "";
      const errors = pages.flatMap((p) => p.errors);
      if (errors.length) throw new Error("the page reported errors:\n" + errors.slice(0, 5).join("\n"));
    } catch (err) {
      error = err;
      const errors = pages.flatMap((p) => p.errors);
      if (errors.length && !err.message.startsWith("the page reported")) err.message += "\nthe page also reported:\n" + errors.slice(0, 5).join("\n");
    }
    for (const p of pages) await p.close().catch(() => {});

    const ms = `${Date.now() - started} ms`;
    const indent = (s) => String(s).split("\n").map((l) => "        " + l).join("\n");
    if (test.xfail) {
      if (!error) {
        count.fail++; failed.push(test.name);
        console.log(`FIXED?  ${test.name}\n${indent("This known bug no longer shows up. If that is intended, remove its xfail entry so it stays fixed.")}`);
      } else if (!test.xfail.match.test(error.message)) {
        count.fail++; failed.push(test.name);
        console.log(`FAIL    ${test.name}\n${indent(`Expected to fail with ${test.xfail.match}, but it failed differently:\n${error.message}`)}`);
      } else {
        count.xfail++;
        console.log(`known   ${test.name}  (${ms})\n${indent(test.xfail.reason)}`);
      }
    } else if (error) {
      count.fail++; failed.push(test.name);
      console.log(`FAIL    ${test.name}  (${ms})\n${indent(error.message || error)}`);
    } else {
      count.pass++;
      console.log(`ok      ${test.name}  (${ms})${note ? "  " + note : ""}`);
    }
  }
  await browser.close();
  console.log(`\n${count.pass} passed, ${count.fail} failed, ${count.xfail} known bugs, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (failed.length) console.log("failed: " + failed.join(", "));
  process.exit(count.fail ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(2); });
