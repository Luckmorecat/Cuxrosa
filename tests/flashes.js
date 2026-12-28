"use strict";
/* How often fights flash, see lib/flashes.js. The limit is 3 in every second, and 4 for the two extremes with a single weapon.

   Usage: node tests/flashes.js [name...] [--game path] [--levels 0,2] [--difficulty easy,hard] [--seed 9] [--runs 3,5] [--jobs n] [--out file.json]
     name          only builds, places (swarm, boss, king, day) or formats (desktop, phone, portrait) with these names
     --difficulty  one or more of them, instead of easy
     --runs        instead of staged fights: a bot plays whole runs with these seeds. About 5 minutes each
   All fights together take about 20 minutes on one difficulty. */
const fs = require("fs");
const { resolveGame, launch, openGame } = require("./lib/game.js");
const path = require("path");

// Half of the page in both directions, see lib/flashes.js
const FORMATS = { desktop: [1280, 720], phone: [844, 390], portrait: [390, 844] };

async function openFlashes(open, format) {
  const [width, height] = FORMATS[format];
  const game = await open({ frozen: true, context: { viewport: { width: width / 2, height: height / 2 } } });
  await game.page.addScriptTag({ path: path.join(__dirname, "lib/flashes.js") });
  return game;
}

async function main() {
  const args = process.argv.slice(2), names = [], opt = { jobs: 3, levels: "0,1,2", seed: 9, difficulty: "easy" };
  while (args.length) { const a = args.shift(); if (a.startsWith("--")) opt[a.slice(2)] = args.shift(); else names.push(a); }
  const gameFile = resolveGame(opt.game), levels = opt.levels.split(",").map(Number), chosen = opt.difficulty.split(","), work = [], out = [];
  const wanted = (list) => { const some = list.filter((x) => names.includes(x)); return some.length ? some : list; };
  const first = await launch(), look = await openFlashes((o) => openGame(first, gameFile, o), "phone");
  const { builds, places, limits, difficulties } = await look.page.evaluate(() => flashFights);
  await first.close();
  for (const name of names) if (![...builds, ...places, ...Object.keys(FORMATS)].includes(name)) throw new Error(`"${name}" is none of ${[...builds, ...places, ...Object.keys(FORMATS)].join(", ")}`);
  for (const id of chosen) if (!difficulties.includes(id)) throw new Error(`"${id}" is none of ${difficulties.join(", ")}`);
  for (const difficulty of chosen) for (const format of wanted(Object.keys(FORMATS))) {
    if (opt.runs) for (const seed of opt.runs.split(",").map(Number)) work.push({ difficulty, format, seed, level: levels[levels.length - 1] });
    else for (const build of wanted(builds)) for (const place of wanted(places)) for (const level of levels) work.push({ difficulty, format, build, place, level });
  }
  const over = (r) => r.light > 3 || r.red > 3;
  const worker = async () => {
    const browser = await launch(), pages = {};
    for (let job; (job = work.shift());) {
      const { page } = pages[job.format] || (pages[job.format] = await openFlashes((o) => openGame(browser, gameFile, o), job.format));
      if (job.seed) {
        const list = await page.evaluate(([seed, level, difficulty]) => measureRun(seed, { level, difficulty }), [job.seed, job.level, job.difficulty]);
        for (const r of list) out.push({ ...job, ...r });
        console.log(`${job.difficulty}, ${job.format}, run ${job.seed}: more than 3 in ${list.filter(over).length} of ${list.length} samples, at most ${Math.max(...list.map((r) => r.light))}, red ${Math.max(...list.map((r) => r.red))}`);
      } else out.push({ ...job, ...await page.evaluate(([build, place, level, seed, difficulty]) => measureFight(build, place, level, { seed, difficulty }), [job.build, job.place, job.level, Number(opt.seed), job.difficulty]) });
    }
    await browser.close();
  };
  await Promise.all(Array.from({ length: Number(opt.jobs) }, worker));
  if (opt.out) fs.writeFileSync(opt.out, JSON.stringify(out, null, 1));
  if (opt.runs) {
    for (const id of chosen) { const list = out.filter((r) => r.difficulty === id); console.log(`${id}: more than 3 in ${list.filter(over).length} of ${list.length} samples`); }
    return;
  }
  console.log("Flashes in the worst second, for effects " + levels.join(" / ") + ". In brackets: red ones, and changes of the light of a whole window");
  const get = (difficulty, build, place, format, key) => levels.map((level) => out.find((r) => r.difficulty === difficulty && r.build === build && r.place === place && r.format === format && r.level === level)[key]).join(" / ");
  for (const id of chosen) for (const build of wanted(builds)) for (const place of wanted(places)) {
    console.log(`${id}, ${build}, ${place}`.padEnd(38) + wanted(Object.keys(FORMATS)).map((f) => `${f} ${get(id, build, place, f, "light")} (${get(id, build, place, f, "red")}, ${get(id, build, place, f, "whole")})`.padEnd(50)).join(""));
  }
  const tooMany = out.filter((r) => r.light > limits[r.build] || r.red > 3 || r.whole > 3);
  console.log(`worst: ${Math.max(...out.map((r) => r.light))}. Over the limit: ${tooMany.map((r) => `\n  ${r.difficulty}, ${r.build}, ${r.place}, ${r.format}, effects ${r.level}: ${r.light} (${r.red}, ${r.whole})`).join("") || "none"}`);
}

module.exports = { openFlashes, FORMATS };
if (require.main === module) main().catch((err) => { console.error(err); process.exit(1); });
