#!/usr/bin/env node
/* Runs the benchmark of the sandbox (src/sandbox/benchmark.js) without a window and prints a table.
   Usage: node tests/bench.js [--out result.json] [--compare earlier.json or folder] [--budget] [--short] [--pages n]
                              [--quality high,low] [--scenes swarm,king] [--game path]
   --compare  marks what became better or worse. Given the folder of another copy of the game (git worktree), both are measured
              in turns: takes twice as long, but shows smaller differences of the CPU times
   --budget   exit code 1 if a picture takes more than the renderer is allowed
   The graphics card is simulated by software, so frame times mean nothing here. Counts are exact, CPU times are useful as long as
   nothing else runs on the computer. */
"use strict";
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { resolveGame, launch, openGame, serve } = require("./lib/game.js");
const tools = require("./lib/results.js");

function readResult(file) {
  try { return tools.readResult(JSON.parse(fs.readFileSync(file, "utf8"))); } catch (err) { throw new Error(`${file}: ${err.message}`); }
}

function parseArgs(argv) {
  const o = {}, flags = ["--short", "--budget"], values = ["--out", "--compare", "--pages", "--quality", "--scenes", "--game"];
  for (let i = 0; i < argv.length; i++) {
    if (flags.includes(argv[i])) o[argv[i].slice(2)] = true;
    else if (values.includes(argv[i]) && argv[i + 1]) o[argv[i].slice(2)] = argv[++i];
    else {
      const problem = values.includes(argv[i]) ? "A value is missing after" : "Unknown option";
      console.error(`${problem} ${argv[i]}. Known: ${[...flags, ...values].join(", ")}`);
      process.exit(2);
    }
  }
  return o;
}

// One run in a fresh page
async function measure(browser, game, settings) {
  // These two headers give the page a precise clock (5 microseconds instead of 100)
  const site = await serve(game, { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" });
  // A canvas with few pixels: filling them keeps the processor busy and disturbs the times. Counts do not depend on it.
  const { page, errors, close } = await openGame(browser, game, {
    url: site.url + "index.html#sandbox?ui=0", context: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 0.25 },
  });
  try {
    await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready).catch(() => {
      throw new Error(`The sandbox of ${game} did not open. Does this copy have one?\n${errors.join("\n")}`);
    });
    const known = await page.evaluate(() => ({ qualities: Sandbox.probe.qualities(), scenes: Sandbox.bench.SCENES.map((s) => s.id) }));
    for (const k in known) {
      const wrong = settings[k].find((id) => !known[k].includes(id));
      if (wrong) throw new Error(`"${wrong}" is unknown. There are: ${known[k].join(", ")}`);
    }
    page.setDefaultTimeout(0);
    const result = await page.evaluate((s) => Sandbox.bench.run(s), settings);
    if (!result) throw new Error("The benchmark was interrupted.");
    if (errors.length) throw new Error("The page reported errors:\n" + errors.slice(0, 5).join("\n"));
    return result;
  } finally { await close(); site.close(); }
}

(async () => {
  const opt = parseArgs(process.argv.slice(2));
  const game = resolveGame(opt.game), inTurns = opt.compare && fs.statSync(opt.compare).isDirectory();
  const other = inTurns && resolveGame(opt.compare);
  const stored = opt.compare && !inTurns ? readResult(opt.compare) : null; // fails now and not after the run
  const list = (text) => text ? text.split(",") : [];
  const settings = { length: opt.short ? "short" : "full", rounds: 2, free: true, qualities: list(opt.quality), scenes: list(opt.scenes) };
  const pages = Number(opt.pages) || (opt.short ? 1 : 3), parts = [], otherParts = [], t0 = Date.now();
  const browser = await launch();
  let code = 0;
  try {
    for (let i = 0; i < pages; i++) {
      // Not always the same one first, that would be an advantage
      const both = [[game, parts], ...(other ? [[other, otherParts]] : [])];
      for (const [copy, into] of i % 2 ? both.reverse() : both) into.push(await measure(browser, copy, settings));
    }
    const session = new Date().toISOString();
    const result = tools.mergeResults(parts, session), old = other ? tools.mergeResults(otherParts, session) : stored;
    const text = tools.benchText(result, old);
    let over = [];
    if (opt.budget) {
      const { page } = await openGame(browser, game, { url: pathToFileURL(game).href + "#sandbox?ui=0" });
      await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready);
      over = await page.evaluate((r) => Sandbox.bench.overBudget(r), result);
    }

    console.log(text);
    const took = ((Date.now() - t0) / 1000).toFixed(0);
    console.log(`${result.pages} ${result.pages > 1 ? "pages" : "page"} with ${settings.rounds} rounds each in ${took} s, ${result.device.gpu}`);
    if (result.device.software) {
      console.log("Drawn by software: there are no frame times, they would say nothing about real graphics cards. Counts are exact.");
    }
    const noise = result.cells.flatMap((cell) => [cell.values.step, cell.values.render]).map((t) => t.noise / t.value).sort((a, b) => a - b);
    console.log(`Noise of the CPU times: typically ${(noise[noise.length >> 1] * 100).toFixed(1)}%, at most ${(noise[noise.length - 1] * 100).toFixed(1)}%.`);
    if (opt.out) {
      fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
      fs.writeFileSync(opt.out, JSON.stringify(result, null, 1));
      console.log("saved " + opt.out);
    }
    if (opt.budget) console.log(over.length ? "\nOver the budget:\n  " + over.join("\n  ") : "\nWithin the budget.");
    if (over.length) code = 1;
  } catch (err) { console.error(err.message); code = 2; }
  await browser.close();
  process.exit(code);
})().catch((err) => { console.error(err.message); process.exit(2); });
