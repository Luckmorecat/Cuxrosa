/* The sandbox and its benchmark (sandbox:*). See src/sandbox. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const { pathToFileURL } = require("url");
const { countColours, chooseGraphics, serve } = require("./lib/game.js");
const { withCopy, addTestContent } = require("./lib/copy.js");

const DESKTOP = { viewport: { width: 1100, height: 600 } };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const SIDEWAYS = { ...PHONE, viewport: { width: 844, height: 390 } };
const SCREENS = { phone: PHONE, sideways: SIDEWAYS, desktop: DESKTOP };
const SMALL = { viewport: { width: 640, height: 360 } }; // for the benchmark, saves time
const ROWS = 3 * 7; // of its table: presets and scenes

// Opens sandbox.html?query from the file, or from `site`
async function openSandbox(env, query = "", { site, game = env.game, context = DESKTOP } = {}) {
  const url = (site || pathToFileURL(path.dirname(game) + path.sep).href) + "sandbox.html" + query;
  const opened = await env.open({ url, context });
  await opened.page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready);
  return opened;
}
const options = (page) => page.evaluate(() => ({ ...Sandbox.options }));
const press = (page, tab, text) => page.evaluate(([tab, text]) => {
  const find = (where, text) => [...document.querySelectorAll(where + " button")].find((b) => b.textContent === text || b.ariaLabel === text);
  find("#sbx-panel nav", tab).click();
  if (text) find("#sbx-panel", text).click();
}, [tab, text]);

const showPanel = (page) => page.evaluate(() => { if (document.querySelector("#sandbox.closed")) document.getElementById("sbx-pill").click(); });

// Adds window.picture() to the page: all pixels of what the game draws now. difference(a, b): share of them that differ
const addPicture = (page) => page.evaluate(() => {
  window.picture = () => {
    renderScene();
    const { gl } = engine, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return new Uint32Array(px.buffer);
  };
  window.difference = (a, b) => a.reduce((n, v, i) => n + (v !== b[i]), 0) / a.length;
});

module.exports = [
  {
    name: "sandbox:players-do-not-load-it",
    async run(env) {
      const site = await serve(env.game);
      try {
        const { page, context } = await env.open({ url: site.url });
        await page.click("#btn-play");
        await page.waitForFunction(() => appMode === "play");
        const found = await page.evaluate(() => ({
          files: performance.getEntriesByType("resource").map((r) => r.name).filter((u) => /sandbox/.test(u)),
          there: typeof Sandbox !== "undefined",
          replaced: [Math.random, performance.now, WebGLRenderingContext.prototype.drawArrays].filter((f) => !/\[native code\]/.test(Function.prototype.toString.call(f))).length,
        }));
        assert.deepStrictEqual(found, { files: [], there: false, replaced: 0 });
        // Typing the address of the sandbox into the page of a running game opens it
        await page.evaluate(() => { location.hash = "#sandbox?scene=empty"; });
        await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready && Sandbox.options.scene === "empty");
        await context.close();
      } finally { site.close(); }
    },
  },
  {
    name: "sandbox:opens-from-file-and-web",
    async run(env) {
      const site = await serve(env.game);
      try {
        for (const from of [undefined, site.url]) {
          const { page } = await openSandbox(env, "?scene=crowd&foes=12&quality=low", { site: from });
          await page.waitForFunction(() => /[1-9]\d* FPS/.test(document.querySelector(".sbx-status b").textContent));
          const { scene, foes, quality } = await options(page);
          assert.deepStrictEqual({ scene, foes, quality }, { scene: "crowd", foes: 12, quality: "low" });
          assert.strictEqual(await page.evaluate(() => getComputedStyle(document.getElementById("sbx-panel")).position), "fixed", "css/sandbox.css is missing");
          assert(await countColours(page) > 150, "nothing is drawn");
        }
      } finally { site.close(); }
    },
  },
  {
    name: "sandbox:every-scene", slow: true,
    async run(env) {
      const { page } = await openSandbox(env, "?pause=1");
      const [scenes, qualities] = await page.evaluate(() => [Object.keys(Sandbox.SCENES).filter((id) => Sandbox.SCENES[id].title), Sandbox.probe.qualities()]);
      for (const quality of qualities) for (const scene of scenes) {
        await page.evaluate((o) => { Sandbox.set(o); for (let i = 0; i < 30; i++) Sandbox.tick(1 / 60); }, { scene, quality });
        const n = await countColours(page), now = await page.evaluate(() => engine.quality);
        assert(n > 150 || (scene === "model" && n > 60), `${scene} (${quality}): only ${n} colours, the scene looks blank`);
        assert.strictEqual(now, quality);
      }
      // Everything in the gallery shows when it stands alone
      await addPicture(page);
      const shows = await page.evaluate(() => {
        const things = ["enemies", "hazards", "projectiles", "slashes", "bolts", "shrines", "altars", "chests", "gems"];
        const without = () => {
          const all = Object.fromEntries(things.map((k) => [k, G[k]])), { weapons } = G, x = PORTAL_X, sparks = particles.row;
          for (const k of things) G[k] = [];
          particles.row = sparks.map(() => null);
          G.weapons = {}; PORTAL_X = 1000;
          const seen = picture();
          Object.assign(G, all, { weapons }); PORTAL_X = x; particles.row = sparks;
          return seen;
        };
        const list = (scene, ids) => ids.map((show) => [scene, show]), { SCENES } = Sandbox;
        return [
          ...list("effects", [...Object.keys(WEAPONS), ...Object.keys(SCENES.effects.stations)]), ...list("effects-short", Object.keys(SCENES["effects-short"].stations)),
        ].map(([scene, show]) => {
          Sandbox.set({ scene, show });
          let most = 0;
          for (let i = 1; i <= 90 && most < 0.0003; i++) { Sandbox.tick(1 / 60); if (i % 5 === 0) most = Math.max(most, difference(picture(), without())); }
          return [show, most];
        });
      });
      for (const [show, share] of shows) assert(share >= 0.0003, `${show} covers only ${(share * 100).toFixed(3)}% of the picture`);

      // Every phase of the boss
      await page.evaluate(() => {
        const { phases } = BOSS_DEFS[MAP.mainBoss] || BOSS_DEFS[MAPS[DEFAULT_RUN.map].mainBoss];
        for (let phase = 1; phase <= phases.length + 1; phase++) for (const shield of [false, true]) {
          Sandbox.set({ scene: "boss", phase, shield });
          const boss = G.enemies.find((e) => e.isMainBoss), want = shield && phase > 1;
          if (boss.shielded !== want || (want ? !G.altars.length : boss.phase !== phase)) {
            throw new Error(`phase ${phase}, shield ${shield}: ${JSON.stringify({ phase: boss.phase, shielded: boss.shielded, altars: G.altars.length })}`);
          }
        }
      });
      return `${scenes.length} scenes, ${qualities.join(" and ")}, ${shows.length} effects`;
    },
  },
  {
    name: "sandbox:views", // the three levels beside each other, and how many see-through layers there are
    async run(env) {
      for (const context of [DESKTOP, PHONE]) {
        const { page } = await openSandbox(env, "?scene=effects&show=burst&pause=1&ui=0", { context });
        await addPicture(page);
        const out = await page.evaluate(() => {
          const { gl, look } = engine, wide = innerWidth > innerHeight;
          // The same moment again, soon after it has started
          const start = (view) => { Sandbox.set({ scene: "effects-short", show: "levelUp", view }); Sandbox.restart(); for (let i = 0; i < 12; i++) Sandbox.tick(1 / 60); };
          const wrong = () => [gl.getError(), gl.isEnabled(gl.SCISSOR_TEST), engine.look === look, gl.getParameter(gl.BLEND_DST_RGB) === gl.ONE_MINUS_SRC_ALPHA].join();
          start("normal");
          const normal = picture();
          // Each third has the same thing in its middle, but not the same amount of it
          start("levels");
          const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, seen = picture(), sparks = particles.row, parts = [0, 0, 0];
          particles.row = sparks.map(() => null);
          picture().forEach((v, i) => { if (v !== seen[i]) parts[Math.floor(wide ? i % w / w * 3 : (h - 1 - Math.floor(i / w)) / h * 3)]++; });
          particles.row = sparks;
          const afterLevels = wrong();
          start("layers");
          const layers = new Uint8Array(picture().buffer), counted = [];
          for (let i = 0; i < layers.length; i += 4) counted[layers[i + 2]] = (counted[layers[i + 2]] || 0) + 1;
          const redIsLayers = layers.every((v, i) => i % 4 || v === Math.min(255, layers[i + 2] * 48));
          const measured = [0, 1, 2].map((level) => Sandbox.views.measureLayers(level).average), afterLayers = wrong();
          // Two marks on top of each other are two layers, and nothing else is there
          Sandbox.set({ scene: "empty", view: "normal" });
          G.enemies = []; G.props = []; G.pots = []; G.chests = []; G.shrines = []; G.weapons = {}; PORTAL_X = 1000;
          const none = Sandbox.views.measureLayers();
          for (let i = 0; i < 2; i++) G.hazards.push({ kind: "meteor", x: G.player.x, y: G.player.y, z: G.player.z, r: 4, life: 1, maxLife: 1 });
          const two = Sandbox.views.measureLayers();
          return { parts, afterLevels, afterLayers, redIsLayers, black: counted[0], most: counted.length - 1, measured, none: none.most, two: two.most, normal: normal.length };
        });
        const good = "0,false,true,true";
        assert.deepStrictEqual([out.afterLevels, out.afterLayers], [good, good], "a view leaves something behind");
        assert(out.parts[0] > 500 && out.parts[0] < out.parts[1] && out.parts[1] < out.parts[2], `three pictures with more and more effects: ${out.parts}`);
        assert(out.redIsLayers && out.black > out.normal * 0.2 && out.most >= 2, JSON.stringify(out));
        assert(out.measured[0] > 0 && out.measured[0] < out.measured[1] && out.measured[1] < out.measured[2], `more effects are more layers: ${out.measured}`);
        assert.deepStrictEqual([out.none, out.two], [1, 3], "the shadow of the hero, and two marks more");
      }
    },
  },
  {
    name: "sandbox:every-model",
    async run(env) {
      const { page } = await openSandbox(env, "?scene=model&pause=1&ui=0&ruler=0");
      await addPicture(page);
      const seen = await page.evaluate(() => {
        const { viewer } = Sandbox;
        return viewer.MODELS.map((m) => {
          const name = viewer.nameOf(m);
          Sandbox.set({ model: name });
          for (const pose of viewer.poses(m)) { Sandbox.set({ pose, elite: true, flash: true }); Sandbox.tick(1 / 60); renderScene(); }
          Sandbox.set({ pose: "idle", elite: false, flash: false });
          const a = picture();
          Object.assign(G, { enemies: [], props: [] }); // the same picture without it
          G.player.y = -40;
          const b = picture();
          return [name, difference(a, b), viewer.shown.info.tris];
        });
      });
      for (const [name, share, tris] of seen) {
        assert(share > 0.004, `${name} covers only ${(share * 100).toFixed(2)}% of the picture`);
        assert(tris > 0, `${name} has no triangles`);
      }
      const ids = await page.evaluate(() => [HEROES, FOE_DEFS, BOSS_DEFS, PROPS].flatMap((t) => Object.keys(t)).filter((id) => !id.startsWith("model:") && !Sandbox.viewer.find(id)));
      assert.deepStrictEqual(ids, []);
      return `${seen.length} models`;
    },
  },
  {
    name: "sandbox:new-content-shows-up",
    async run(env) {
      await withCopy(env.game, async (copy) => {
        addTestContent(copy);
        const { page } = await openSandbox(env, "?scene=crowd&foes=20&mix=test-slime&map=test-island&hero=test-hero&pause=1", { game: copy.page });
        const found = await page.evaluate(() => {
          const names = () => [...document.querySelectorAll("#sbx-body button")].map((b) => b.textContent);
          const out = { hero: G.hero.id, map: G.map.id, foes: [...new Set(G.enemies.map((e) => e.def.id))], mix: names().includes("Test Slime") };
          Sandbox.set({ model: "test-cactus", scene: "model" });
          [...document.querySelectorAll("#sbx-panel nav button")][1].click();
          out.viewer = ["Testa", "Test Slime", "Test cactus"].filter((n) => !names().includes(n));
          MODEL_LIMITS.triangles.prop = 5; // the viewer says when a model is too large
          Sandbox.set({ model: "test-slime" }); Sandbox.set({ model: "test-cactus" });
          out.much = document.querySelector("#sbx-body .sbx-error").textContent;
          return out;
        });
        assert.deepStrictEqual(found, { hero: "test-hero", map: "test-island", foes: ["test-slime"], mix: true, viewer: [], much: 'Too much: the model "test-cactus" has 24 triangles, but a prop may have 5' });
        // However many kinds there are, a crowd has all of them
        const missing = await page.evaluate(() => {
          while (Object.keys(FOE_DEFS).length < 9) { const id = "test-more-" + Object.keys(FOE_DEFS).length; FOE_DEFS[id] = { ...FOE_DEFS["test-slime"], id }; }
          return ["crowd", "final-swarm", "boss-swarm", "effects-heavy"].flatMap((scene) => {
            Sandbox.set({ scene });
            const there = new Set(G.enemies.map((e) => e.def.id));
            return Object.keys(FOE_DEFS).filter((id) => !there.has(id)).map((id) => `${id} in ${scene}`);
          });
        });
        assert.deepStrictEqual(missing, []);
      });
    },
  },
  {
    name: "sandbox:address",
    async run(env) {
      const query = "?scene=crowd&foes=25&mix=goblin,golem&seed=5&pause=1&speed=0.25&dist=30&pitch=0.6&yaw=1&freeze=1&quality=low&ui=0";
      const { page } = await openSandbox(env, query);
      const state = () => page.evaluate(() => ({
        foes: G.enemies.length, kinds: [...new Set(G.enemies.map((e) => e.def.id))].sort(), camera: [camDist, camPitch, camYaw], quality: engine.quality,
        panel: getComputedStyle(document.getElementById("sandbox")).display, first: G.enemies[0].x, options: { ...Sandbox.options },
      }));
      const first = await state();
      assert.deepStrictEqual({ ...first, first: 0, options: 0 }, { foes: 25, kinds: ["goblin", "golem"], camera: [30, 0.6, 1], quality: "low", panel: "none", first: 0, options: 0 });
      // The page keeps its address up to date: a copy of it opens the same scene
      await page.evaluate(() => Sandbox.set({ foes: 7, speed: 0.5 }));
      const second = await state(), link = await page.evaluate(() => Sandbox.link());
      assert(/\/sandbox\.html\?/.test(link), link);
      assert.deepStrictEqual([second.foes, second.options.speed], [7, 0.5]);
      const again = await openSandbox(env, link.slice(link.indexOf("?")));
      assert.deepStrictEqual(await again.page.evaluate(() => [G.enemies.length, G.enemies[0].x, { ...Sandbox.options }]), [second.foes, second.first, second.options]);
    },
  },
  {
    name: "sandbox:difficulty", // Easy if nobody asks for another, also in the benchmark: older results stay comparable
    async run(env) {
      const { page } = await openSandbox(env, "?scene=crowd&foes=5&pause=1&seed=5");
      const now = () => page.evaluate(() => [G.difficulty.id, Sandbox.options.difficulty, new URL(Sandbox.link()).searchParams.get("difficulty")]);
      assert.deepStrictEqual(await now(), ["easy", "easy", null]);
      await press(page, "Run");
      await page.getByRole("combobox", { name: "Difficulty" }).selectOption({ label: "Hard" });
      assert.deepStrictEqual(await now(), ["hard", "hard", "hard"]);
      // It stays in other scenes, and only there
      const others = await page.evaluate(() => ["run", "boss", "model"].map((scene) => { Sandbox.set({ scene }); return G.difficulty.id; }));
      assert.deepStrictEqual(others, ["hard", "hard", "hard"]);
      const bench = await page.evaluate(() => Sandbox.bench.SCENES.map((entry) => { Sandbox.stage({ scene: entry.scene, foes: entry.foes }); return G.difficulty.id; }));
      assert.deepStrictEqual([...new Set(bench)], ["easy"]);
      // From the address, and as the game itself changes it: at the end of a run
      const other = await openSandbox(env, "?scene=run&difficulty=normal");
      const { page: run } = other;
      assert.deepStrictEqual(await run.evaluate(() => [G.difficulty.id, document.querySelectorAll("#sbx-problems button").length]), ["normal", 0]);
      await run.evaluate(() => { Sandbox.panel.makeWay = () => {}; finishRun(true); document.querySelector("#next-difficulty input[value=hard]").click(); });
      assert.deepStrictEqual(await run.evaluate(() => [Sandbox.options.difficulty, new URL(Sandbox.link()).searchParams.get("difficulty")]), ["hard", "hard"]);
      await run.evaluate(() => document.getElementById("btn-play-again").click());
      assert.strictEqual(await run.evaluate(() => G.difficulty.id), "hard");
    },
  },
  ...Object.entries(SCREENS).map(([screen, context]) => ({ // mistakes are named and do not stop anything
    name: "sandbox:address-mistakes-" + screen,
    async run(env) {
      const mistakes = {
        "foes=900": "foes=900 must be a number from 0 to 200", "nonsense=1": 'unknown option "nonsense"',
        "quality=ultra": "quality=ultra must be one of", "difficulty=ultra": /difficulty=ultra must be one of: easy, normal, hard$/, "model=nobody": /model=nobody must be one of.*Is its file listed in src\/manifest\.js\?/,
      };
      const { page } = await openSandbox(env, "?scene=crowd&" + Object.keys(mistakes).join("&"), { context });
      await page.evaluate(() => showNote("This foe has an error")); // mistakes in content files take the same way
      for (const text of [...Object.values(mistakes), "This foe has an error"]) {
        const note = page.locator("#sbx-problems button", { hasText: text });
        await note.click({ timeout: 3000 }); // fails when something covers it
        assert.strictEqual(await note.count(), 0);
      }
      assert.strictEqual((await options(page)).scene, "crowd");
    },
  })),
  {
    name: "sandbox:buttons-of-the-game",
    async run(env) {
      const { page } = await openSandbox(env, "?scene=crowd&foes=5&quality=high");
      const now = () => page.evaluate(() => ({ engine: engine.quality, quality: Sandbox.options.quality, muted: sfx.muted, sound: Sandbox.options.sound }));
      await page.click("#btn-gfx");
      await page.click("#btn-sfx");
      await press(page, "Run", "Foes stand still");
      const { engine, quality, muted, sound } = await now();
      assert.notStrictEqual(engine, "high", "the panel has switched the graphics back");
      assert.deepStrictEqual([quality, muted, sound], [engine, false, true]);
      // Without a run in the hands of the player a pause is a pause of the sandbox
      await page.click("#btn-pause");
      assert.deepStrictEqual(await page.evaluate(() => [Sandbox.options.pause, appMode]), [true, "play"]);
      await page.keyboard.press("Escape");
      assert.deepStrictEqual(await page.evaluate(() => [Sandbox.options.pause, appMode]), [false, "play"]);

      // A run on a phone: the stick and the buttons are not covered
      const phone = await openSandbox(env, "", { context: PHONE });
      await press(phone.page, "Scenes", "Play a run");
      assert(!await phone.page.isVisible("#sbx-panel"), "the panel covers the game");
      await phone.page.locator("#btn-jump").click({ timeout: 3000 });
      await phone.page.locator("#btn-pause").click({ timeout: 3000 });
      assert(await phone.page.isVisible("#screen-pause"));
    },
  },
  {
    name: "sandbox:graphics-options", // a preset, and single options on top of it
    async run(env) {
      const { page } = await openSandbox(env, "?scene=crowd&foes=5&quality=low&shade=full&aa=1&res=1.5&fx=max");
      const now = () => page.evaluate(() => [engine.quality, engine.graphics]), values = await page.evaluate(() => QUALITIES);
      const mix = { ...values.low.values, shade: "full", aa: true, res: 1.5, fx: "max" };
      assert.deepStrictEqual(await now(), ["custom", mix]);
      // They stay in another scene, and in the link
      await page.evaluate(() => Sandbox.set({ scene: "boss" }));
      assert.deepStrictEqual(await now(), ["custom", mix]);
      const link = await page.evaluate(() => Sandbox.link()), again = await openSandbox(env, link.slice(link.indexOf("?")));
      assert.deepStrictEqual(await again.page.evaluate(() => [engine.quality, engine.graphics]), ["custom", mix]);
      // The panel shows them and changes them
      await press(page, "Stats");
      const field = (title) => page.locator("#sbx-body .sbx-field", { hasText: title }).locator("select");
      assert.deepStrictEqual([await field("Shading").inputValue(), await field("Smooth edges").inputValue(), await field("Automatic").count()], ["full", "true", 0]);
      await field("Shadows").selectOption({ label: "All" });
      await field("Shading").selectOption({ label: "Simple" });
      assert.deepStrictEqual(await now(), ["custom", { ...mix, shadow: "all", shade: "simple" }]);
      assert.deepStrictEqual(await page.evaluate(() => [Sandbox.options.shadow, Sandbox.options.shade]), ["all", undefined], "what is as in the preset does not belong in the link");
      await press(page, "Stats", "Medium"); // a preset sets everything back
      assert.deepStrictEqual(await now(), ["medium", values.medium.values]);
      // The menu of the game works here, too. The size of the canvas never changes by itself
      await page.evaluate(() => { Sandbox.set({ play: true }); document.getElementById("btn-pause").click(); });
      await chooseGraphics(page, "Outlines", "Off");
      assert.deepStrictEqual(await now(), ["custom", { ...values.medium.values, outline: "off" }]);
      assert.deepStrictEqual(await page.evaluate(() => [Sandbox.options.quality, Sandbox.options.outline, autoResolution.on]), ["medium", "off", false]);
      // The benchmark takes the presets as they are, and leaves the mix as it was
      const cells = await page.evaluate(() => Sandbox.bench.run({ length: "test", scenes: ["foes-0"] }).then((r) => [r.cells.map((c) => c.quality), r.presets]));
      assert.deepStrictEqual(cells, [Object.keys(values), Object.fromEntries(Object.entries(values).map(([q, v]) => [q, v.values]))]);
      assert.deepStrictEqual(await now(), ["custom", { ...values.medium.values, outline: "off" }]);
      const wrong = await openSandbox(env, "?res=7&aa=yes&fx=rich");
      assert.match(await wrong.page.innerText("#sbx-problems"), /res=7 must be one of: 1, 1\.5, 2[^]*aa=yes must be one of: 0, 1/);
      assert.strictEqual(await wrong.page.evaluate(() => engine.graphics.fx), "rich");
    },
  },
  {
    name: "sandbox:slow-motion",
    async run(env) {
      // Slow motion takes fewer steps and shows the moments in between; what a scene repeats comes once per step, not per picture
      const { page } = await openSandbox(env, "?scene=effects");
      const out = await page.evaluate(() => {
        Sandbox.set({ pause: true });
        const { SCENES } = Sandbox, { live } = SCENES.effects;
        let lives = 0, steps = 0;
        SCENES.effects.live = function (t) { lives++; live.call(this, t); };
        const step = stepGameplay; window.stepGameplay = (dt) => { steps++; step(dt); };
        const arrow = { kind: "arrow", fromPlayer: false, x: 0, y: terrainHeight(0, 40) + 1.2, z: 40, vx: 0, vz: -12, dmg: 0, life: 9, r: 0.1 }, seen = [];
        G.projectiles.push(arrow);
        const draw = drawScene; window.drawScene = () => { seen.push(arrow.z); };
        for (let i = 0; i < 80; i++) { Sandbox.tick(1 / 60 / 8); renderScene(); }
        window.drawScene = draw; window.stepGameplay = step; SCENES.effects.live = live;
        const moves = seen.slice(1).map((z, i) => seen[i] - z).slice(8);
        return { lives, steps, least: Math.min(...moves), most: Math.max(...moves) };
      });
      assert.deepStrictEqual([out.lives, out.steps], [10, 10]);
      const want = 12 / 60 / 8;
      assert(Math.abs(out.least - want) < 1e-6 && Math.abs(out.most - want) < 1e-6, `an arrow moves by ${out.least} to ${out.most} per picture, not by ${want}`);
    },
  },
  {
    name: "sandbox:broken-step-shows-a-message",
    async run(env) {
      // In slow motion most pictures have no step
      const game = await openSandbox(env, "?scene=crowd&foes=3"), { page } = game;
      await page.evaluate(() => { Sandbox.set({ speed: 0.3 }); window.updateGems = () => { throw new Error("no gems"); }; });
      const text = await page.waitForFunction(() => document.getElementById("fatal-error")?.innerText, null, { timeout: 8000 }).then((h) => h.jsonValue(), () => "");
      assert.match(text, /has stopped[^]*no gems/, "the scene is frozen without a message");
      assert.strictEqual(game.errors.length, 1, game.errors.join("\n"));
      game.errors.length = 0;
    },
  },
  {
    name: "sandbox:window-changes-while-loading",
    async run(env) {
      const { page } = await openSandbox(env);
      // The moment in which the panel waits for its style sheet
      await page.addInitScript(() => {
        const { append } = Element.prototype;
        Element.prototype.append = function (...nodes) {
          append.apply(this, nodes);
          if (nodes.some((n) => /sandbox\.css/.test(n.href))) { window.dispatchEvent(new Event("resize")); window.resizedEarly = typeof Sandbox !== "undefined" && !Sandbox.options; }
        };
      });
      await page.reload();
      await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready);
      assert.strictEqual(await page.evaluate(() => window.resizedEarly), true, "the test came too late");
    },
  },
  {
    name: "sandbox:run-controls",
    async run(env) {
      const { page } = await openSandbox(env, "?scene=crowd&foes=10");
      const now = () => page.evaluate(() => G.elapsed);
      await press(page, "Run", "Pause");
      const a = await now();
      await page.waitForTimeout(120);
      assert.strictEqual(await now(), a, "the game goes on during the pause");
      await press(page, "Run", "One step");
      await page.waitForTimeout(120);
      assert(Math.abs(await now() - a - 1 / 60) < 1e-9, "a step is not one 60th of a second");
      await page.evaluate(() => Sandbox.set({ pause: false, speed: 0.1 }));
      const [from, t0] = [await now(), Date.now()];
      await page.waitForTimeout(500);
      const pace = (await now() - from) / ((Date.now() - t0) / 1000);
      assert(pace > 0.02 && pace < 0.16, `at a tenth of the speed the game ran at ${pace.toFixed(2)}`);

      await page.evaluate(() => {
        const check = (ok, what) => { if (!ok) throw new Error(what); };
        const run = (n) => { for (let i = 0; i < n; i++) Sandbox.tick(1 / 60); };
        const where = () => JSON.stringify(G.enemies.map((e) => [e.x, e.z]));
        const state = () => JSON.stringify([G.enemies.map((e) => [e.x, e.z, e.hp]), G.player.hp, G.elapsed, G.gems.length, G.projectiles.length]);

        Sandbox.set({ scene: "crowd", foes: 15, pause: true, freeze: true });
        let before = where();
        run(60);
        check(where() === before, "foes move although they stand still");
        Sandbox.set({ freeze: false });
        run(60);
        check(where() !== before, "foes do not move");
        check(G.enemies.length === 15 && G.player.hp > 0, "a foe died, or the hero");

        Sandbox.set({ god: true }); let { hp } = G.player; hurtPlayer(5); check(G.player.hp === hp, "god: the hero was hurt");
        Sandbox.set({ god: false }); G.player.invuln = 0; hurtPlayer(5); check(G.player.hp < hp, "the hero cannot be hurt");
        Sandbox.set({ immortal: false, god: true });
        Sandbox.killAll(); run(2); check(!G.enemies.length, "foes are left");
        for (const id of [...Object.keys(FOE_DEFS), ...Object.keys(BOSS_DEFS)]) {
          const n = G.enemies.length;
          Sandbox.spawn(id, false);
          check(G.enemies.length > n && G.enemies.some((e) => e.def.id === id), `${id} was not added`);
        }
        run(120);

        // The same seed gives the same run, another one does not
        const play = (seed) => { Sandbox.set({ scene: "run", seed, pause: true }); Sandbox.set({ cards: true, god: true }); run(600); return state(); };
        const first = play(4);
        check(play(5) !== first, "the seed changes nothing");
        check(play(4) === first, "the same seed gives another run");
      });

      // Jump in time
      await page.evaluate(() => Sandbox.set({ scene: "run", time: 65, pause: true }));
      await page.waitForFunction(() => G.elapsed > 64.9, null, { timeout: 15000 });
      await page.waitForTimeout(100);
      const jumped = await page.evaluate(() => [Math.round(G.elapsed), appMode]);
      assert.deepStrictEqual(jumped, [65, "play"]);
    },
  },
  ...Object.entries(SCREENS).map(([screen, context]) => ({
    name: "sandbox:panel-" + screen, slow: true,
    async run(env) {
      const { page } = await openSandbox(env, "?scene=crowd&foes=5", { context });
      const { width, height } = context.viewport;
      const free = await page.evaluate(() => { const { right, bottom } = Sandbox.panel.cover(); return [innerWidth - right, innerHeight - bottom]; });
      assert(free[0] >= Math.min(width, 380) && free[1] >= Math.min(height, 400), `the panel leaves only ${free} of ${width} x ${height}`);
      const shape = await page.evaluate(() => { const p = document.getElementById("sbx-panel").getBoundingClientRect(); return [p.width, p.height].map(Math.round); });
      assert.deepStrictEqual(shape, width > height ? [width - free[0], height] : [width, height - free[1]], "panel and camera disagree");
      const tabs = await page.$$eval("#sbx-panel nav button", (list) => list.map((b) => b.textContent));
      assert.strictEqual(tabs.length, 5);
      // Presses everything once. Buttons are drawn anew after each press, so they are counted
      for (const tab of tabs) {
        await showPanel(page); // "Play a run" hides it on a phone
        await press(page, tab);
        const wide = await page.evaluate(() => {
          const p = document.getElementById("sbx-panel").getBoundingClientRect(), b = document.getElementById("sbx-body");
          const cut = [...b.querySelectorAll(".sbx-field span")].filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent).join();
          return { inside: p.left >= 0 && p.right <= innerWidth + 0.5 && p.bottom <= innerHeight + 0.5, over: b.scrollWidth - b.clientWidth, cut };
        });
        assert.deepStrictEqual(wide, { inside: true, over: 0, cut: "" }, `${tab} at ${context.viewport.width} pixels`);
        if (tab === "Benchmark") continue;
        await page.evaluate((tab) => {
          const list = () => [...document.querySelectorAll("#sbx-body button")];
          const again = () => [...document.querySelectorAll("#sbx-panel nav button")].find((b) => b.textContent === tab).click();
          for (let i = 0; i < Math.min(list().length, 60); i++) { if (!/copy link/i.test(list()[i].textContent)) list()[i].click(); again(); }
        }, tab);
        await page.waitForTimeout(50);
      }
      // Turning and closing
      await page.evaluate(() => Sandbox.set({ scene: "lineup" }));
      await showPanel(page);
      const yaw = () => page.evaluate(() => camYaw);
      const from = await yaw();
      await page.mouse.move(150, 200); await page.mouse.down(); await page.mouse.move(210, 220, { steps: 4 }); await page.mouse.up();
      assert.notStrictEqual(await yaw(), from, "dragging does not turn the camera");
      await page.click('#sbx-panel [aria-label="Hide the panel"]');
      assert(!await page.isVisible("#sbx-panel") && await page.isVisible("#sbx-pill"));
      await page.click("#sbx-pill");
      assert(await page.isVisible("#sbx-panel"));
      await page.keyboard.press("h");
      assert(!await page.isVisible("#sbx-panel") && !await page.isVisible("#sbx-pill"));
    },
  })),
  {
    name: "sandbox:benchmark", slow: true,
    async run(env) {
      const { page } = await openSandbox(env, "?scene=lineup&quality=low", { context: SMALL });
      const text = await page.evaluate(async () => {
        const check = (ok, what) => { if (!ok) throw new Error(what); };
        const a = await Sandbox.bench.run({ length: "test" });
        const b = await Sandbox.bench.run({ length: "test", scenes: ["foes-60", "king"], free: true, load: 2 });
        check(a.cells.length === Sandbox.bench.SCENES.length * Sandbox.probe.qualities().length, `${a.cells.length} results`);
        for (const cell of a.cells) {
          const where = `${cell.quality}/${cell.scene}: `, v = Object.fromEntries(Object.entries(cell.values).map(([k, x]) => [k, x.value]));
          check(v.frame > 0 && v.worst >= v.p95 && v.p95 >= v.middle && v.worst >= v.frame && v.full > 0, where + "times " + JSON.stringify(v));
          check(v.dropped >= 0 && v.dropped < 1 && v.over16 >= v.over33, where + "shares " + JSON.stringify(v));
          check(v.step > 0 || a.device.clockStep >= 0.1, where + "no time for a step");
          const { draws, tris, calls } = cell.counts;
          check(cell.counts.created.max === 0 && cell.counts.uploads.max <= 1, where + "a picture makes something new " + JSON.stringify(cell.counts));
          check(draws.max > 0 && tris.max > 1000 && calls.max > draws.max, where + "counts " + JSON.stringify(cell.counts));
          const other = b.cells.find((x) => x.quality === cell.quality && x.scene === cell.scene);
          if (other) check(JSON.stringify(other.counts) === JSON.stringify(cell.counts), where + "the counts differ from run to run");
        }
        check(!("frame" in b.cells[0].values), "frame times although the run did not wait for the display");
        const foes = a.cells.filter((cell) => /^foes/.test(cell.scene)).map((cell) => cell.objects.enemies);
        check(foes.join() === Sandbox.probe.qualities().map(() => "0,20,60,120").join(), `foes: ${foes}`);
        // The state from before is back, WebGL is untouched
        check(Sandbox.options.scene === "lineup" && engine.quality === "low" && !Sandbox.busy, "the scene from before is not back");
        check(Object.getPrototypeOf(engine.gl) === WebGLRenderingContext.prototype, "calls are still counted");
        return Sandbox.benchText(a, a);
      });
      assert(/Times: no clear difference\. Counts: the same\./.test(text), text);
    },
  },
  {
    name: "sandbox:benchmark-panel", slow: true, // with its table and the stop button
    async run(env) {
      const { page } = await openSandbox(env, "?scene=lineup&quality=low", { context: SMALL });
      await press(page, "Benchmark");
      await page.evaluate(() => { Sandbox.panel.runBench("test"); });
      await page.waitForSelector("#sbx-panel .sbx-scroll table", { timeout: 40000 }); // a whole benchmark, next to other tests
      assert.strictEqual(await page.$$eval("#sbx-panel .sbx-scroll tbody tr", (rows) => rows.length), ROWS);
      await press(page, "Benchmark", "Save as baseline");
      await press(page, "Benchmark", "Baseline"); // can be chosen at once
      await page.waitForSelector("#sbx-body td.same");
      await press(page, "Benchmark", "Full run");
      await page.waitForSelector("#sbx-progress .sbx-bar", { state: "visible" });
      await page.click("#sbx-progress button");
      await page.waitForFunction(() => !Sandbox.busy && /Stopped/.test(document.getElementById("sbx-body").innerText));
      // Reads what another device has sent
      await press(page, "Benchmark", "Another result");
      const json = await page.evaluate(() => JSON.stringify(Sandbox.panel.result));
      await page.fill("#sbx-body textarea", json);
      await page.waitForSelector("#sbx-body td.same");

      // ?bench= starts at once
      const direct = await openSandbox(env, "?bench=test", { context: SMALL });
      await direct.page.waitForSelector("#sbx-progress .sbx-bar", { state: "visible" });
      assert(await direct.page.evaluate(() => Boolean(Sandbox.busy)));
    },
  },
  {
    name: "sandbox:benchmark-without-graphics",
    async run(env) {
      const { page } = await openSandbox(env, "?scene=lineup", { context: SMALL });
      const said = await page.evaluate(async () => {
        let ext; // the benchmark changes the graphics setting, and that may change the canvas
        const lose = () => { ext = engine.gl.getExtension("WEBGL_lose_context"); ext.loseContext(); };
        const lost = Sandbox.bench.run({ length: "test", scenes: ["foes-0", "foes-20"], qualities: ["low"], onProgress(done) { if (done === 1) lose(); } })
          .then(() => "a result", (err) => err.message);
        const text = await lost;
        await new Promise((r) => setTimeout(r, 0));
        const back = new Promise((r) => glCanvas.addEventListener("webglcontextrestored", () => setTimeout(r, 0), { once: true }));
        ext.restoreContext();
        await back;
        const again = await Sandbox.bench.run({ length: "test", scenes: ["foes-0"], qualities: ["low"] });
        return [text, again.cells[0].counts.draws.max > 15, engine.gl.getError()];
      });
      assert.match(said[0], /took the graphics away/);
      assert.deepStrictEqual(said.slice(1), [true, 0], "the benchmark does not work after the graphics came back");
    },
  },
  {
    name: "sandbox:benchmark-disturbed", alone: true, // other work disturbs it, too
    async run(env) {
      const { page } = await openSandbox(env, "?scene=lineup", { context: SMALL });
      // Starts a run and does something during the last scene that is timed
      const during = (act) => page.evaluate(async (code) => {
        const result = await Sandbox.bench.run({
          length: "test", scenes: ["foes-0", "foes-20"], qualities: ["low"],
          onProgress(done, total) { if (done === total - 1) setTimeout(new Function(code), 60); },
        });
        const { scene, yaw, pitch, dist, pause } = Sandbox.options;
        return { got: result && result.disturbed, options: { scene, yaw, pitch, dist, pause }, hash: location.hash, pitch: camPitch };
      }, act);
      const quiet = await during("");
      assert.deepStrictEqual(quiet.got, []);
      const touch = 'for (const type of ["pointerdown", "pointermove", "pointerup"]) document.elementFromPoint(300, 90)'
        + '.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: type === "pointerdown" ? 300 : 200, clientY: 90 }))';
      const key = (code) => `document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, code: "${code}" }));`;
      const hide = 'Object.defineProperty(document, "hidden", { value: true, configurable: true });'
        + 'document.dispatchEvent(new Event("visibilitychange")); delete document.hidden;';
      const cases = {
        [touch]: ["the screen was touched"], [hide]: ["the page was hidden"], 'dispatchEvent(new Event("resize"))': ["the window changed its size"],
        [["KeyR", "KeyO", "KeyW", "Escape", "Period"].map(key).join("")]: [], // does nothing at all
        'document.elementFromPoint(300, 90).dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 500 }))': [],
        "Sandbox.bench.cancel()": null, // no result, although it was the last scene
      };
      for (const [act, want] of Object.entries(cases)) assert.deepStrictEqual(await during(act), { ...quiet, got: want }, act);

      // The display becomes slower during the run: only every second picture
      const slower = await page.evaluate(async () => {
        const original = window.requestAnimationFrame;
        const result = await Sandbox.bench.run({
          length: "test", scenes: ["foes-0"], qualities: ["low"],
          onProgress(done, total) { if (done === total - 1) window.requestAnimationFrame = (f) => original(() => original(() => original(f))); },
        });
        window.requestAnimationFrame = original;
        return result.disturbed;
      });
      assert(slower.length === 1 && /^the display went from \d+ to \d+ Hz$/.test(slower[0]), String(slower));
    },
  },
  {
    name: "sandbox:benchmark-damaged-result", slow: true,
    async run(env) {
      const { page } = await openSandbox(env, "", { context: SMALL });
      await page.evaluate(() => Sandbox.panel.runBench("test"));
      const good = await page.evaluate(() => JSON.stringify(Sandbox.panel.result));
      const older = JSON.parse(good);
      older.cells.pop();
      for (const cell of older.cells) { delete cell.counts.calls; delete cell.values.dropped; }
      const rows = () => page.$$eval("#sbx-body .sbx-scroll tbody tr", (list) => list.length);
      const reopen = async (last, baseline) => {
        await page.evaluate((texts) => { for (const k in texts) localStorage.setItem("cuxrosa.bench." + k, texts[k]); }, { last, baseline });
        await page.reload();
        await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready);
        await press(page, "Benchmark");
      };
      const broken = ['{"format":"cuxrosa-bench","cells":[]}', '{"format":"cuxrosa-bench","cells":[null,{}]}', "{", "null"];
      for (const text of broken) {
        await reopen(text, text);
        assert(await page.isVisible("#sbx-body button:has-text('Full run')"), `the tab is dead after ${text}`);
        assert.strictEqual(await rows(), 0);
        await reopen(good, text);
        assert.strictEqual(await rows(), ROWS, `a baseline of ${text} hides the result`);
        assert(!await page.$("#sbx-body button:text-is('Baseline')"), "a broken baseline is offered");
        await press(page, "Benchmark", "Another result");
        await page.fill("#sbx-body textarea", text);
        await page.waitForSelector("#sbx-body .sbx-error");
        assert.strictEqual(await rows(), ROWS);
      }
      // One from before a metric and a scene were added
      await reopen(good, JSON.stringify(older));
      await press(page, "Benchmark", "Baseline");
      const text = await page.evaluate(() => document.getElementById("sbx-body").innerText);
      assert(await rows() === ROWS && await page.$("#sbx-body td.same") && /Only in this result: .*Heavy effects.*GL calls/.test(text), text);
    },
  },
  {
    name: "sandbox:benchmark-command", alone: true, // starts a browser itself
    async run(env) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cuxrosa-bench-")), file = path.join(dir, "result.json");
      const bench = (...args) => new Promise((done) => {
        execFile(process.execPath, [path.join(__dirname, "bench.js"), "--game", env.game, ...args],
          (err, out, problems) => done({ code: err ? err.code : 0, out: out + problems }));
      });
      try {
        const small = ["--short", "--pages", "1", "--scenes", "foes-0", "--quality", "low"];
        const first = await bench(...small, "--out", file);
        assert.strictEqual(first.code, 0, first.out);
        assert(/Drawn by software/.test(first.out) && /No foes +\d/.test(first.out), first.out);
        const { cells, device } = JSON.parse(fs.readFileSync(file, "utf8"));
        assert.deepStrictEqual([cells.length, cells[0].quality, cells[0].scene], [1, "low", "foes-0"]);
        assert(device.clockStep < 0.05, `the clock moves in steps of ${device.clockStep} ms`);
        const second = await bench(...small, "--compare", file);
        assert(second.code === 0 && /change/.test(second.out), second.out);
        // An older result without a metric, and a damaged one
        const older = JSON.parse(fs.readFileSync(file, "utf8"));
        delete older.cells[0].counts.calls;
        fs.writeFileSync(file, JSON.stringify(older));
        const third = await bench(...small, "--compare", file);
        assert(third.code === 0 && /Only in this result: GL calls/.test(third.out), third.out);
        fs.writeFileSync(file, '{"format":"cuxrosa-bench","cells":[]}');
        const fourth = await bench(...small, "--compare", file);
        assert(fourth.code === 2 && /damaged/.test(fourth.out), fourth.out);
        assert.strictEqual((await bench("--scenes", "nothing")).code, 2);
      } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    },
  },
];
