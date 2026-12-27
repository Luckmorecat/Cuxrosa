/* What must not end or spoil a run: storage that is blocked or damaged (settings:*), a graphics card that forgets everything
   (graphics:*), mistakes in the code (errors:*), and another window in front (pause:*). */
"use strict";
const assert = require("assert");
const path = require("path");
const { pathToFileURL } = require("url");
const { countColours, chooseGraphics } = require("./lib/game.js");

const KEY = "cuxrosa.settings.v1", GRAPHICS_KEY = "cuxrosa.gfx";
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const mode = (page) => page.evaluate(() => appMode);

// What the player sees and hears of the settings
const settings = (page) => page.evaluate(() => ({
  quality: engine.quality, sound: !sfx.muted, autoCam,
  labels: ["btn-gfx", "btn-start-gfx", "btn-pause-gfx", "btn-start-sfx", "btn-pause-sfx", "btn-cam"].map((id) => document.getElementById(id).textContent).join("|"),
}));
const stored = (page, key = KEY) => page.evaluate((key) => localStorage.getItem(key), key);
const store = (page, key, text) => page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, text]);
const FIRST = { graphics: null }; // a browser that keeps nothing. The simulated graphics card gets Low
const USUAL = { quality: "low", sound: true, autoCam: false, labels: "LOW|Graphics: Low|Graphics: Low|Sound: On|Sound: On|FREE" };

/* ---------- Graphics ---------- */
const addLoss = (page) => page.evaluate(() => {
  let ext; // of the context that is used now, a change of the settings may open another one
  const once = (event) => new Promise((resolve) => glCanvas.addEventListener(event, () => setTimeout(resolve, 0), { once: true }));
  window.lose = () => { const done = once("webglcontextlost"); ext = engine.gl.getExtension("WEBGL_lose_context"); ext.loseContext(); return done; };
  window.giveBack = () => { const done = once("webglcontextrestored"); ext.restoreContext(); return done; };
  window.graphicsNote = () => { const note = document.getElementById("graphics-note"); return getComputedStyle(note).display === "none" ? "" : note.textContent; };
});
async function assertPicture(page, where) {
  const colours = await countColours(page);
  assert(colours > 150, `${where}: the picture has only ${colours} colours`);
  assert.equal(await page.evaluate(() => engine.gl.getError()), 0, `${where}: WebGL reports an error`);
}

/* ---------- Mistakes ---------- */
// The message that covers the page, once it is there. `errors` of the page are the point of the test then.
async function fatal(game) {
  const text = await game.page.waitForFunction(() => document.getElementById("fatal-error")?.innerText, null, { timeout: 5000 }).then((h) => h.jsonValue());
  game.errors.length = 0;
  return text;
}

module.exports = [
  {
    name: "settings:kept",
    async run(env) {
      const { page } = await env.open(FIRST);
      assert.deepEqual(await settings(page), USUAL);
      assert.deepEqual([await stored(page), await stored(page, GRAPHICS_KEY)], [null, null], "something is kept although nothing was chosen");
      await chooseGraphics(page, "Preset", "Medium");
      assert.deepEqual([await stored(page), await stored(page, GRAPHICS_KEY)], [null, `{"v":1,"preset":"medium"}`], "more is kept than what was chosen");
      await page.click("#btn-start-sfx");
      assert.equal(await stored(page), `{"sound":false}`);
      await page.click("#btn-play");
      await page.click("#btn-cam");
      const chosen = await settings(page);
      assert.deepEqual([chosen.quality, chosen.sound, chosen.autoCam], ["medium", false, true]);
      await page.reload();
      assert.deepEqual(await settings(page), chosen, "forgotten after a reload");
      // And back again
      await chooseGraphics(page, "Preset", "Low"); await page.click("#btn-start-sfx"); await page.click("#btn-play"); await page.click("#btn-cam");
      await page.reload();
      assert.deepEqual(await settings(page), USUAL);
    },
  },
  {
    name: "settings:camera-on-touch-screens",
    async run(env) {
      const { page } = await env.open({ context: PHONE });
      assert.equal((await settings(page)).autoCam, true);
      await page.tap("#btn-play"); await page.tap("#btn-cam");
      await page.reload();
      assert.equal((await settings(page)).autoCam, false, "the choice of the player does not win over the usual value");
    },
  },
  {
    name: "settings:damaged",
    async run(env) {
      const { page } = await env.open(FIRST);
      for (const text of ["", "{", "null", "7", "[]", `"low"`, "{}", `{"quality":"ultra","sound":"no","autoCam":1}`, `{"quality":"constructor"}`, `{"quality":["high"]}`, `{"__proto__":{"quality":"high"}}`]) {
        await store(page, KEY, text);
        await page.reload();
        assert.deepEqual(await settings(page), USUAL, `after reading ${text}`);
      }
      // What is right in it still counts, and the next choice repairs the rest
      await store(page, KEY, `{"autoCam":true,"sound":7,"glow":"later version"}`);
      await page.reload();
      assert.equal((await settings(page)).autoCam, true);
      await page.click("#btn-start-sfx");
      assert.deepEqual(JSON.parse(await stored(page)), { autoCam: true, sound: false });
    },
  },
  {
    name: "settings:difficulty", // of the next run. Normal is only the usual one, so it is not kept before somebody has chosen
    async run(env) {
      const { page } = await env.open(FIRST);
      // On both screens: the button that is on, and what it means. And the difficulty of the run
      const shown = () => page.evaluate(() => [...["start-difficulty", "next-difficulty"].map((id) => {
        const box = document.getElementById(id), on = [...box.querySelectorAll("input:checked")].map((input) => input.value).join();
        return box.querySelector("p").textContent === DIFFICULTIES[on]?.help ? on : `${on}, but it says ${box.innerText}`;
      }), G.difficulty.id]);
      const click = (screen, name) => page.locator(`#screen-${screen}`).getByRole("radio", { name }).click();
      const end = async () => { await page.evaluate(() => { summaryIn = 0; finishRun(true); }); };
      assert.deepEqual([await shown(), await stored(page)], [["normal", "normal", "normal"], null]);
      await page.click("#btn-play");
      assert.deepEqual([await shown(), await stored(page)], [["normal", "normal", "normal"], null]);
      await page.reload();
      await click("start", "Hard");
      assert.deepEqual([await shown(), await stored(page), await mode(page)], [["hard", "hard", "normal"], `{"difficulty":"hard"}`, "start"], "after a click on Hard");
      await page.click("#btn-play");
      assert.deepEqual(await shown(), ["hard", "hard", "hard"]);
      // The summary changes the next run, not what it says about this one
      await end();
      await click("end", "Easy");
      assert.deepEqual([await shown(), await stored(page), await mode(page)], [["easy", "easy", "hard"], `{"difficulty":"easy"}`, "end"]);
      assert.match(await page.locator("#screen-end").innerText(), /Difficulty: Hard/);
      await page.click("#btn-play-again");
      assert.deepEqual(await shown(), ["easy", "easy", "easy"]);
      await page.reload();
      assert.deepEqual(await shown(), ["easy", "easy", "normal"], "forgotten after a reload"); // the last one is only the picture behind the menu
      // A run from the console with another one: the pause says which, and starting again keeps it
      await page.evaluate(() => __GAME__.start({ difficulty: "hard" }));
      await page.keyboard.press("Escape");
      assert.match(await page.locator("#screen-pause").innerText(), /Difficulty: Hard/);
      await page.click("#btn-restart-pause");
      assert.deepEqual([await shown(), await mode(page), await stored(page)], [["easy", "easy", "hard"], "play", `{"difficulty":"easy"}`]);
      await end();
      await page.click("#btn-play-again");
      assert.deepEqual(await shown(), ["easy", "easy", "easy"]);

      for (const value of [`"ultra"`, `"Hard"`, `"constructor"`, `"__proto__"`, `["hard"]`, `{"id":"hard"}`, "2", "null", "true", `""`]) {
        await store(page, KEY, `{"difficulty":${value},"sound":false}`);
        await page.reload();
        assert.deepEqual([await shown(), (await settings(page)).sound], [["normal", "normal", "normal"], false], `after reading ${value}`);
      }
      await click("start", "Hard");
      assert.deepEqual(JSON.parse(await stored(page)), { sound: false, difficulty: "hard" }, "the next choice repairs it");
    },
  },
  {
    name: "settings:blocked-storage",
    async run(env) {
      for (const how of ["forbidden", "full"]) {
        const { page } = await env.open(FIRST);
        await page.addInitScript((how) => {
          if (how === "forbidden") Object.defineProperty(window, "localStorage", { get() { throw new DOMException("no", "SecurityError"); } });
          else Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
        }, how);
        await page.reload();
        assert.deepEqual(await settings(page), USUAL, how);
        await page.getByRole("radio", { name: "Hard" }).click();
        await chooseGraphics(page, "Preset", "High"); await page.click("#btn-start-sfx"); await page.click("#btn-play"); await page.click("#btn-cam");
        assert.equal(await page.evaluate(() => G.difficulty.id), "hard", how);
        const now = await settings(page);
        assert.deepEqual([await mode(page), now.quality, now.sound, now.autoCam], ["play", "high", false, true], how);
      }
    },
  },
  {
    name: "settings:sandbox-leaves-them-alone",
    async run(env) {
      const { page } = await env.open(FIRST);
      const mine = `{"sound":false,"autoCam":true,"difficulty":"hard"}`, graphics = `{"v":1,"preset":"medium"}`;
      await store(page, KEY, mine); await store(page, GRAPHICS_KEY, graphics);
      await page.goto(pathToFileURL(path.dirname(env.game) + path.sep).href + "sandbox.html");
      await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready);
      assert.equal(await page.evaluate(() => engine.quality), "high", "the sandbox starts with the settings of the player");
      await page.evaluate(() => {
        Sandbox.set({ difficulty: "normal" });
        Sandbox.set({ quality: "low", sound: true, play: true }); Sandbox.set({ shadow: "all" }); Sandbox.set({ quality: "high", sound: false });
        for (const id of ["btn-gfx", "btn-sfx", "btn-cam"]) document.getElementById(id).click();
        document.querySelector("#next-difficulty input").click();
      });
      assert.deepEqual([await stored(page), await stored(page, GRAPHICS_KEY)], [mine, graphics], "the sandbox changes the settings of the player");
    },
  },
  {
    name: "graphics:lost-during-a-run",
    async run(env) {
      const { page } = await env.open();
      await addLoss(page);
      await page.click("#btn-play");
      await page.evaluate(() => { window.run = G; spawnFoe("goblin", 6, 6); G.gold = 77; });
      await page.waitForFunction(() => G.elapsed > 0.2);
      for (const round of [1, 2, 3]) { // again and again
        await page.evaluate(() => lose());
        assert.equal(await mode(page), "pause", `round ${round}: the run goes on without a picture`);
        assert.match(await page.evaluate(() => graphicsNote()), /interrupted/);
        const t = await page.evaluate(() => G.elapsed);
        await page.waitForTimeout(60); // some frames without graphics
        await page.evaluate(() => giveBack());
        assert.equal(await page.evaluate(() => graphicsNote()), "", "the message stays");
        await assertPicture(page, `round ${round}`);
        assert.equal(await mode(page), "pause", "the run does not wait for the player");
        assert.equal(await page.evaluate(() => G.elapsed), t);
        await page.click("#btn-resume");
        await page.waitForFunction((x) => G.elapsed > x + 0.1, t);
        assert(await page.evaluate(() => G === run && G.gold >= 77), "it is not the same run");
      }
    },
  },
  {
    name: "graphics:lost-in-menus",
    async run(env) {
      const { page } = await env.open();
      await addLoss(page);
      const survive = async (where, during = () => {}) => {
        const before = await mode(page);
        await page.evaluate(() => lose());
        assert.equal(await mode(page), before, `${where}: another screen`);
        assert.match(await page.evaluate(() => graphicsNote()), /interrupted/, where);
        await during();
        await page.evaluate(() => giveBack());
        await assertPicture(page, where);
      };
      await survive("start screen");
      // Everything that touches the graphics card, while there is none
      await survive("start screen, with clicks", async () => {
        await chooseGraphics(page, "Preset", "Low");
        await page.setViewportSize({ width: 800, height: 500 });
        await page.click("#btn-play");
        await page.waitForTimeout(100);
        assert.deepEqual(await page.evaluate(() => [appMode, G.elapsed]), ["play", 0], "the run goes on without a picture");
      });
      // Whatever was clicked in the dark, the fight waits until the player is ready
      const waits = async (where) => {
        const t = await page.evaluate(() => G.elapsed);
        await page.waitForTimeout(80);
        assert.deepEqual(await page.evaluate(() => [appMode, G.elapsed]), ["pause", t], `${where}: the run goes on by itself`);
        await page.click("#btn-resume");
        await page.waitForFunction((x) => G.elapsed > x + 0.1, t);
      };
      await waits("PLAY");
      assert.deepEqual(await page.evaluate(() => [engine.quality, engine.canvas.width, appMode]), ["low", 800, "play"]);
      assert.equal(await page.evaluate(() => engine.smooth), false, "smooth edges stay on although they were switched off meanwhile");
      const pickCard = async () => {
        await page.waitForTimeout(170); // cards ignore clicks for a moment
        await page.locator(".upg-card").first().click();
        assert.equal(await mode(page), "play");
      };
      await page.evaluate(() => openUpgradeModal("level"));
      await survive("cards");
      assert.equal(await mode(page), "upgrade", "the cards are gone");
      await pickCard();
      await page.evaluate(() => openUpgradeModal("level"));
      await survive("cards, one is picked", pickCard);
      await waits("a card");
      await page.evaluate(() => setModeUI("pause"));
      await survive("pause screen, with RESUME", () => page.click("#btn-resume"));
      await waits("RESUME");
      await page.evaluate(() => finishRun(false));
      await survive("end screen");
      await page.click("#btn-play-again");
      await page.waitForFunction(() => appMode === "play" && G.elapsed > 0.1);
    },
  },
  {
    name: "graphics:lost-again-while-restoring",
    async run(env) {
      const { page } = await env.open();
      await addLoss(page);
      await page.click("#btn-play");
      const broken = await page.evaluate(async () => {
        const { sendModels } = engine;
        let first = true;
        // The card goes away again in the middle of the work
        engine.sendModels = () => {
          if (!first) return sendModels.call(engine);
          first = false;
          engine.gl.getExtension("WEBGL_lose_context").loseContext();
          throw new Error("test: nothing can be created");
        };
        await lose();
        const lostAgain = new Promise((resolve) => glCanvas.addEventListener("webglcontextlost", () => setTimeout(resolve, 0), { once: true }));
        await giveBack();
        await lostAgain;
        const seen = [engine.lost, graphicsNote() !== "", Boolean(document.getElementById("fatal-error"))];
        await giveBack();
        return seen;
      });
      assert.deepEqual(broken, [true, true, false]);
      assert.equal(await page.evaluate(() => engine.lost), false);
      await assertPicture(page, "after the second time");
    },
  },
  {
    name: "graphics:cannot-be-restored",
    async run(env) {
      const game = await env.open(), { page } = game;
      await addLoss(page);
      await page.evaluate(async () => {
        engine.sendModels = () => { throw new Error("no memory"); };
        await lose(); await giveBack();
      });
      const text = await fatal(game);
      assert.match(text, /could not be restored/); assert.match(text, /no memory/); assert.match(text, /reload/i);
    },
  },
  {
    name: "errors:weapon",
    async run(env) {
      const { page, errors } = await env.open({ frozen: true });
      const out = await page.evaluate(() => {
        __T.begin(1);
        G.spawnTimer = 1e6;
        applyUpgrade(G, { kind: "weapon", id: "banana", rarity: RARITIES[0] });
        let tries = 0, others = 0;
        const fire = WEAPONS.sword.fire;
        WEAPONS.sword.fire = () => { tries++; throw new Error("no blade"); };
        for (let i = 0; i < 300; i++) { spawnFoe("goblin", 6, 6); G.enemies.length = 1; stepGameplay(1 / 60); G.pendingLevelUps = 0; G.player.hp = 100; others += G.projectiles.length; }
        WEAPONS.sword.fire = fire;
        return { tries, mode: appMode, elapsed: G.elapsed, others, notes: [...document.querySelectorAll(".content-note")].map((n) => n.textContent) };
      });
      assert.equal(out.mode, "play");
      assert(Math.abs(out.elapsed - 5) < 0.01, "steps were cut short");
      assert(out.tries > 2 && out.tries < 30, `the weapon tried ${out.tries} times in 5 s`);
      assert(out.others > 0, "the other weapons stop, too");
      assert.equal(out.notes.length, 1);
      assert.match(out.notes[0], /src\/content\/weapons\/sword\.js: weapon "sword": fire\(\) has an error: no blade/);
      assert.equal(errors.length, 2, errors.join("\n")); // once with the line, once readable
      errors.length = 0;
    },
  },
  {
    name: "errors:nothing-freezes-silently",
    async run(env) {
      const breaks = {
        "drawing": [() => { window.renderOverlay = () => { throw new Error("no overlay"); }; }, /no overlay/],
        "the height of the map": [() => { MAP.height = () => NaN; }, /map "sunlit-valley": height\(.*\) returned NaN instead of a number/],
        "a map that throws": [() => { MAP.height = () => { throw new Error("no ground"); }; }, /no ground/],
        "the place of the hero": [() => { G.player.vx = NaN; }, /hero is not a number/],
        "a step": [() => { window.updateGems = () => { null.x = 1; }; }, /null/],
      };
      for (const what in breaks) {
        const [spoil, message] = breaks[what];
        const game = await env.open(), { page } = game;
        await page.click("#btn-play");
        await page.waitForFunction(() => G.elapsed > 0.1);
        await page.evaluate(spoil);
        const text = await fatal(game);
        assert.match(text, /Cuxrosa has stopped/, what); assert.match(text, message, what); assert.match(text, /reload/i, what);
        await page.waitForTimeout(100);
        assert.equal(await page.evaluate(() => document.querySelectorAll("#fatal-error").length), 1, what);
        assert.equal(game.errors.length, 0, `${what}: errors go on after the message`);
        await game.close();
      }
    },
  },
  {
    name: "errors:message-on-every-display",
    async run(env) {
      // Fast displays show pictures without a step. They work, although every step fails
      const { page, errors } = await env.open({ frozen: true });
      for (const hz of [60, 90, 144]) {
        for (const what of ["a step", "the place of the hero", "drawing", "the minimap"]) { // which is not drawn in every picture
          const out = await page.evaluate(([hz, what]) => {
            const message = () => document.getElementById("fatal-error")?.innerText || "";
            document.getElementById("fatal-error")?.remove(); // of the case before
            failures = 0; __T.raf.length = 0; requestAnimationFrame(frame);
            const draw = drawScene, gems = updateGems;
            window.drawScene = () => { if (what === "the minimap") renderMinimap(); };
            __T.begin(1);
            for (let i = 0; i < hz; i++) __T.pump(1000 / hz);
            const early = message();
            const fail = () => { throw new Error("test"); };
            if (what === "a step") window.updateGems = fail;
            else if (what === "drawing") window.drawScene = fail;
            else if (what === "the minimap") miniCtx.fillRect = fail;
            else G.player.vx = NaN;
            for (let i = 0; i < hz; i++) __T.pump(1000 / hz);
            window.updateGems = gems; window.drawScene = draw; delete miniCtx.fillRect;
            return { early, late: message() };
          }, [hz, what]);
          assert.equal(out.early, "", `${what} at ${hz} Hz`);
          assert.match(out.late, /Cuxrosa has stopped/, `${what} at ${hz} Hz: the game is frozen for a second without a message`);
          assert.equal(errors.length, 1, `${what} at ${hz} Hz: ${errors.length} errors in the console`);
          errors.length = 0;
        }
      }
    },
  },
  {
    name: "errors:line-in-the-message",
    async run(env) {
      const { page } = await env.open();
      const text = await page.evaluate(() => {
        const { height } = MAP;
        MAP.height = () => "7";
        try { terrainHeight(1, 2); } catch (err) { return describeError(err); } finally { MAP.height = height; }
      });
      assert.match(text, /^src\/game\/world\.js, line \d+: map "sunlit-valley": height\(1\.0, 2\.0\) returned "7" instead of a number$/);
      assert.equal(await page.evaluate(() => describeError(new Error("somewhere"))), "somewhere");
    },
  },
  {
    name: "errors:one-does-not-end-the-run",
    async run(env) {
      const { page, errors } = await env.open({ frozen: true });
      const out = await page.evaluate(() => {
        __T.begin(1);
        const draw = drawScene;
        for (let i = 0; i < 100; i++) {
          window.drawScene = i % 20 < 10 ? () => { throw new Error("test"); } : () => {};
          __T.pump(1000 / 60);
        }
        window.drawScene = draw;
        return { elapsed: G.elapsed, fatal: Boolean(document.getElementById("fatal-error")) };
      });
      assert(!out.fatal && Math.abs(out.elapsed - 100 / 60) < 0.02, JSON.stringify(out));
      assert.equal(errors.length, 5, "an error that repeats itself is reported once"); // five groups
      errors.length = 0;
      // Two steps of three fail, on a display with pictures in between
      const fast = await page.evaluate(() => {
        __T.begin(1); __T.pump(0);
        G.spawnTimer = 1e6;
        const draw = drawScene, gems = updateGems;
        let steps = 0;
        window.drawScene = () => {};
        window.updateGems = (dt) => { if (steps++ % 3) throw new Error("test"); gems(dt); };
        for (let i = 0; i < 288; i++) __T.pump(1000 / 144);
        window.drawScene = draw; window.updateGems = gems;
        return { steps, fatal: Boolean(document.getElementById("fatal-error")) };
      });
      assert(!fast.fatal && fast.steps > 110, JSON.stringify(fast));
      errors.length = 0;
    },
  },
  {
    name: "errors:no-graphics", // a browser without WebGL. The player learns what helps
    async run(env) {
      const refuse = () => {
        const { getContext } = HTMLCanvasElement.prototype;
        HTMLCanvasElement.prototype.getContext = function (type, ...more) { return type.includes("webgl") ? null : getContext.call(this, type, ...more); };
      };
      const spoil = () => { WebGLRenderingContext.prototype.getProgramParameter = () => false; }; // a mistake of ours, a new browser does not help
      for (const [change, helps] of [[refuse, true], [spoil, false]]) {
        const game = await env.open({ context: PHONE }), { page } = game;
        await page.addInitScript(change);
        await page.reload();
        const text = await fatal(game);
        assert.match(text, /Cuxrosa could not start/);
        assert.deepEqual([/update it or try another one/, /hardware acceleration/].map((part) => part.test(text)), [helps, helps], text);
        assert(await page.isDisabled("#btn-play"), "PLAY can be pressed");
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the message is wider than the screen");
        await game.close();
      }
    },
  },
  {
    name: "errors:map-that-cannot-start",
    async run(env) {
      const game = await env.open(), { page } = game;
      await page.evaluate(() => { MAP.height = () => undefined; });
      await page.click("#btn-play");
      assert.match(await fatal(game), /returned undefined instead of a number/);
    },
  },
  {
    name: "pause:page-hidden-or-behind",
    async run(env) {
      const { page } = await env.open();
      const leave = (how) => page.evaluate((how) => {
        if (how === "blur") { window.dispatchEvent(new Event("blur")); return; }
        Object.defineProperty(document, "hidden", { value: true, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
        delete document.hidden;
        document.dispatchEvent(new Event("visibilitychange"));
      }, how);
      for (const how of ["hidden", "blur"]) {
        await page.evaluate(() => { startRun(); });
        await page.keyboard.down("KeyW");
        await page.waitForFunction(() => G.elapsed > 0.1);
        await leave(how);
        assert.equal(await mode(page), "pause", how);
        assert.equal(await page.evaluate(() => keys.KeyW), false, "a key stays pressed");
        await page.keyboard.up("KeyW");
        const t = await page.evaluate(() => G.elapsed);
        await page.waitForTimeout(80);
        assert.equal(await page.evaluate(() => G.elapsed), t, "time runs on");
        await page.keyboard.press("Escape");
        await page.waitForFunction((x) => G.elapsed > x, t);
        // Other screens stay as they are
        await page.evaluate(() => openUpgradeModal("level"));
        await leave(how);
        assert.equal(await mode(page), "upgrade", how);
        await page.evaluate(() => { pickUpgrade(0, true); finishRun(false); });
        await leave(how);
        assert.equal(await mode(page), "end", how);
      }
    },
  },
  {
    name: "pause:sandbox-goes-on",
    async run(env) {
      const { page } = await env.open({ url: pathToFileURL(path.dirname(env.game) + path.sep).href + "sandbox.html?scene=crowd" });
      await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready);
      await page.evaluate(() => window.dispatchEvent(new Event("blur")));
      assert.deepEqual(await page.evaluate(() => [appMode, Sandbox.options.pause]), ["play", false]);
      await page.evaluate(() => { Sandbox.set({ play: true }); window.dispatchEvent(new Event("blur")); });
      assert.equal(await mode(page), "pause", "a run that somebody plays there waits, too");
    },
  },
];
