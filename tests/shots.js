#!/usr/bin/env node
/* Saves pictures of staged scenes (lib/scenes.js) for people to compare; nothing is judged automatically.
   Usage: node tests/shots.js <output folder> [filter...] [--game path] [--quality low|medium|high] [--list]
   The same game gives byte-identical files, so `diff -rq before after` lists the scenes that changed. */
"use strict";
const fs = require("fs");
const path = require("path");
const { resolveGame, launch, openGame } = require("./lib/game.js");

const DESKTOP = { viewport: { width: 1280, height: 720 } };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

(async () => {
  const argv = process.argv.slice(2), plain = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--list") opt.list = true;
    else if (["--game", "--quality"].includes(argv[i])) opt[argv[i].slice(2)] = argv[++i];
    else if (argv[i].startsWith("--")) { console.error(`Unknown option ${argv[i]}`); process.exit(2); }
    else plain.push(argv[i]);
  }
  const [out, ...filters] = plain;
  if (!out && !opt.list) { console.error("Usage: node tests/shots.js <output folder> [filter...] [--game path] [--quality low|medium|high] [--list]"); process.exit(2); }

  const game = resolveGame(opt.game);
  const browser = await launch();
  const probe = await openGame(browser, game, { frozen: true });
  const scenes = await probe.page.evaluate(() => Object.entries(__T.scenes).map(([name, s]) => ({ name, phone: !!s.phone })));
  await probe.close();
  const chosen = scenes.filter((s) => !filters.length || filters.some((f) => s.name.includes(f)));
  if (opt.list) { console.log(scenes.map((s) => s.name).join("\n")); await browser.close(); return; }
  if (!chosen.length) { console.error("No scene matches."); await browser.close(); process.exit(2); }

  fs.mkdirSync(out, { recursive: true });
  let failed = 0;
  for (const s of chosen) {
    const g = await openGame(browser, game, { frozen: true, smooth: true, context: s.phone ? PHONE : DESKTOP });
    try {
      // No CSS transitions: a picture must not depend on how long the page has been open.
      await g.page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; animation: none !important; }" });
      await g.page.evaluate(([n, q]) => __T.stageScene(n, q), [s.name, opt.quality]);
      if (g.errors.length) throw new Error(g.errors.join("\n"));
      const file = path.join(out, s.name + ".png");
      await g.page.screenshot({ path: file });
      console.log("saved  " + file);
    } catch (err) { failed++; console.log(`FAILED ${s.name}: ${err.message}`); }
    await g.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(2); });
