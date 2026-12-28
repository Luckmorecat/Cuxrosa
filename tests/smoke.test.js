/* Smoke tests: the real page with its real frame loop. The runner fails any test whose page logged an error,
   threw, or asked for something outside the game folder. */
"use strict";
const assert = require("assert");
const { countColours, chooseGraphics, serve } = require("./lib/game.js");

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

const mode = (page) => page.evaluate(() => appMode);
const untilMode = (page, m) => page.waitForFunction((x) => appMode === x, m, { timeout: 5000 });
const player = (page) => page.evaluate(() => ({ x: G.player.x, y: G.player.y, z: G.player.z, ground: terrainHeight(G.player.x, G.player.z) }));
const text = (page, id) => page.evaluate((i) => document.getElementById(i).textContent.trim(), id);
const activeScreens = (page) => page.evaluate(() => [...document.querySelectorAll(".modal-screen.active")].map((e) => e.id).join());
// A run in which nothing disturbs the player.
const quietRun = (page) => page.evaluate(() => {
  startRun();
  G.spawnTimer = 1e6; G.enemies = []; G.props = []; G.pots = []; G.chests = []; G.shrines = [];
});

const assertDrawn = async (page, where) => {
  const n = await countColours(page);
  assert(n > 150, `${where}: the picture has only ${n} colours, the scene looks blank`);
};

// Real multi-touch through the browser's own input pipeline.
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page);
  const down = new Map();
  const send = (type, points = [...down.values()]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  return {
    async press(id, x, y) { down.set(id, { id, x, y }); await send("touchStart"); },
    async drag(id, x, y) {
      const from = down.get(id);
      for (let k = 1; k <= 5; k++) { down.set(id, { id, x: from.x + (x - from.x) * k / 5, y: from.y + (y - from.y) * k / 5 }); await send("touchMove"); }
    },
    async shift(dy) { for (const p of down.values()) p.y += dy; await send("touchMove"); }, // all fingers at once, as when the page moves below them
    async lift(id) { const point = down.get(id); down.delete(id); await send("touchEnd", [point]); }, // names the finger that leaves
  };
}
const centre = async (page, sel) => { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

// How many of the places that offer full screen can be seen, on whatever screen they are
const fullScreenPlaces = (page) => page.evaluate(() => [...document.querySelectorAll(".full-only")].filter((el) => getComputedStyle(el).display !== "none").length);

module.exports = [
  {
    name: "smoke:load-from-file",
    async run(env) {
      const { page } = await env.open();
      assert.equal(await mode(page), "start");
      assert.equal(await activeScreens(page), "screen-start");
      const world = await page.evaluate(() => ({ props: G.props.length, pots: G.pots.length, shrines: G.shrines.length, chests: G.chests.length, tris: models._totalAssetTris }));
      assert(world.props > 40 && world.pots > 10 && world.shrines === 4 && world.chests >= 4 && world.tris > 1000, "unexpected world: " + JSON.stringify(world));
      const t = await page.evaluate(() => menuTime);
      await page.waitForFunction((x) => menuTime > x, t, { timeout: 5000 }); // the frame loop runs
      await assertDrawn(page, "menu");
    },
  },
  {
    name: "smoke:load-from-http-subpath",
    async run(env) {
      const site = await serve(env.game);
      try {
        const { page } = await env.open({ url: site.url });
        await page.click("#btn-play");
        await untilMode(page, "play");
        await assertDrawn(page, "game over http");
      } finally { site.close(); }
    },
  },
  {
    name: "smoke:play-and-pause",
    async run(env) {
      const { page } = await env.open();
      await page.click("#btn-play");
      await untilMode(page, "play");
      assert.equal(await activeScreens(page), "");
      assert(await page.locator("#hud").isVisible(), "the HUD is not visible");
      await page.waitForFunction(() => G.elapsed > 0.3);
      assert.match(await text(page, "timer-box"), /^04:5\d$/);
      await assertDrawn(page, "play");

      // Pause with the key, the button and Escape; time must stand still.
      const frozen = async () => {
        const a = await page.evaluate(() => G.elapsed);
        await page.waitForTimeout(150);
        assert.equal(await page.evaluate(() => G.elapsed), a, "time runs on while paused");
        assert.equal(await activeScreens(page), "screen-pause");
      };
      await page.keyboard.press("KeyP"); await untilMode(page, "pause"); await frozen();
      await page.keyboard.press("KeyP"); await untilMode(page, "play");
      await page.click("#btn-pause"); await untilMode(page, "pause"); await frozen();
      await page.click("#btn-resume"); await untilMode(page, "play");
      await page.keyboard.press("Escape"); await untilMode(page, "pause");
      const before = await page.evaluate(() => G.elapsed);
      await page.click("#btn-restart-pause"); await untilMode(page, "play");
      assert(await page.evaluate(() => G.elapsed) < before, "Restart Run did not start a new run");
    },
  },
  {
    name: "smoke:upgrade-screen",
    async run(env) {
      const { page } = await env.open();
      await page.evaluate(() => { startRun(); __GAME__.triggerLevelUp(); });
      assert.equal(await mode(page), "upgrade");
      assert.equal(await page.locator(".upg-card").count(), 3);
      const levels = () => page.evaluate(() => Object.values(G.weapons).reduce((a, w) => a + w.lvl, 0) + Object.values(G.tomes).reduce((a, n) => a + n, 0));
      assert.equal(await levels(), 1);
      await page.waitForTimeout(200); // cards ignore clicks for a moment
      await page.locator(".upg-card").nth(1).click();
      await untilMode(page, "play");
      assert.equal(await levels(), 2, "the clicked card was not applied");
      await page.evaluate(() => __GAME__.triggerLevelUp());
      await page.keyboard.press("Digit3");
      await untilMode(page, "play");
      assert.equal(await levels(), 3, "key 3 did not pick a card");
      await page.evaluate(() => openUpgradeModal("shrine"));
      assert.match(await text(page, "upgrade-title"), /SHRINE/);
      await page.keyboard.press("Digit1");
      await untilMode(page, "play");
    },
  },
  {
    name: "smoke:end-screens",
    async run(env) {
      const { page } = await env.open();
      await page.evaluate(() => { startRun(); G.player.hp = 1; hurtPlayer(50); });
      assert.equal(await mode(page), "end");
      await page.waitForFunction(() => document.getElementById("screen-end").classList.contains("active")); // one sees him fall first
      assert.equal(await activeScreens(page), "screen-end");
      assert.match(await text(page, "end-title"), /BONKED/);
      await page.click("#btn-play-again");
      await untilMode(page, "play");
      assert.equal(await page.evaluate(() => G.player.hp), 100);
      await page.evaluate(() => { __GAME__.summonMainBoss(); __GAME__.killBoss(); });
      assert.equal(await mode(page), "end");
      assert.equal(await activeScreens(page), "screen-end");
      assert.match(await text(page, "end-title"), /VICTORY/);
      assert.equal(await text(page, "end-boss"), "Slain!");
      await page.waitForTimeout(150); // keep drawing behind the summary
    },
  },
  // The difficulty and the button that starts a run fit on the screen together, on both screens and without scrolling. The last four: the smallest iPhone, sideways, an older phone, sideways, and beside a second app
  ...Object.entries({ phone: [390, 844], sideways: [844, 390], small: [320, 568], desktop: [1280, 720], "small-sideways": [568, 320], "old-sideways": [480, 320], "half-screen": [320, 460], "low-half-screen": [360, 400] }).map(([size, [width, height]]) => ({
    name: "smoke:difficulty-" + size,
    async run(env) {
      const touch = size !== "desktop";
      const { page } = await env.open({ context: { viewport: { width, height }, isMobile: touch, hasTouch: touch } });
      const press = (what) => touch ? what.tap() : what.click();
      const box = async (what) => { const b = await what.boundingBox(); return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }; };
      for (const [id, start, prepare] of [["screen-start", "btn-play", () => {}], ["screen-end", "btn-play-again", () => page.evaluate(() => { finishRun(true); })]]) {
        await prepare();
        const screen = page.locator("#" + id), button = page.locator("#" + start), radios = screen.getByRole("radio"), lines = [], places = [];
        assert.equal(await radios.count(), 3);
        for (const name of ["Hard", "Easy", "Normal"]) {
          await press(screen.getByRole("radio", { name }));
          assert.deepEqual(await page.evaluate(() => [nextDifficulty, appMode]), [name.toLowerCase(), id === "screen-start" ? "start" : "end"], "a choice starts nothing");
          const help = screen.getByRole("status"), line = await box(help);
          lines.push(await help.innerText());
          assert(line.bottom - line.top < 20, `${name} on ${id}: the help is ${line.bottom - line.top} pixels high, that is more than one line`);
          const all = [await box(button), line, ...await Promise.all([0, 1, 2].map((i) => box(radios.nth(i))))];
          for (const b of all) assert(b.left >= 0 && b.top >= 0 && b.right <= width && b.bottom <= height, `${name} on ${id}: something is outside of the screen: ${JSON.stringify(all)}`);
          for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) assert(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, `${name} on ${id}: something lies on something else`);
          for (const b of all.slice(2)) assert(b.bottom - b.top >= (touch ? 44 : 34) && b.right - b.left >= 44, `${name} on ${id}: too small for a finger`);
          places.push(JSON.stringify(all.filter((b) => b !== line)));
        }
        assert.equal(new Set(places).size, 1, `${id}: the buttons move when one is chosen`);
        assert.equal(new Set(lines).size, 3, lines.join());
        assert.equal(await screen.evaluate((el) => el.scrollTop), 0, "it had to be scrolled");
        const card = await box(screen.locator(".card-panel"));
        for (const cell of await screen.locator(".stat-cell, .difficulty label, .primary-btn").all()) {
          const { left, right } = await box(cell);
          assert(left >= card.left + 5 && right <= card.right - 5 && await cell.evaluate((el) => el.scrollWidth <= el.clientWidth), `${id}: "${await cell.innerText()}" sticks out of the card`);
        }
        await press(screen.getByRole("radio", { name: "Hard" }));
        await press(button);
        assert.deepEqual(await page.evaluate(() => [appMode, G.difficulty.id]), ["play", "hard"]);
        await page.evaluate(() => choose("difficulty", "normal"));
      }
    },
  })),
  {
    name: "smoke:difficulty-with-the-keyboard", // and what a screen reader is told
    async run(env) {
      const { page } = await env.open();
      const { keyboard } = page, now = () => page.evaluate(() => [appMode, nextDifficulty, document.activeElement.value || document.activeElement.id]);
      const group = page.getByRole("radiogroup", { name: "Difficulty", exact: true });
      assert.deepEqual(await group.getByRole("radio").evaluateAll((list) => list.map((el) => [el.parentElement.innerText, el.checked])), [["Easy", false], ["Normal", true], ["Hard", false]]);
      await keyboard.press("Tab");
      assert.deepEqual(await now(), ["start", "normal", "normal"], "Tab goes to the difficulty first");
      assert(await page.evaluate(() => getComputedStyle(document.activeElement.nextElementSibling).outlineStyle) !== "none", "nobody sees where the focus is");
      for (const [key, id] of [["ArrowRight", "hard"], ["ArrowRight", "easy"], ["ArrowLeft", "hard"], ["Space", "hard"], ["Enter", "hard"], ["KeyW", "hard"]]) {
        await keyboard.press(key);
        assert.deepEqual(await now(), ["start", id, id], key);
        const about = await group.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby")).textContent);
        assert.equal(about, await page.evaluate((id) => DIFFICULTIES[id].help, id));
      }
      await keyboard.press("Tab");
      await keyboard.press("Enter");
      assert.deepEqual(await page.evaluate(() => [appMode, G.difficulty.id]), ["play", "hard"], "Tab goes on to PLAY");
      // The arrows belong to the hero now
      await keyboard.press("ArrowLeft"); await keyboard.press("ArrowRight");
      assert.deepEqual((await now()).slice(0, 2), ["play", "hard"]);
      await page.evaluate(() => { finishRun(true); });
      await page.getByRole("radiogroup", { name: "Difficulty of the next run" }).getByRole("radio", { name: "Hard" }).focus();
      await keyboard.press("ArrowLeft");
      assert.deepEqual(await now(), ["end", "normal", "normal"]);
    },
  },
  {
    name: "smoke:keyboard",
    async run(env) {
      const { page } = await env.open();
      await quietRun(page);
      // The camera looks along -Z at the start of a run.
      for (const [key, axis, sign] of [["KeyW", "z", -1], ["ArrowDown", "z", 1], ["KeyA", "x", -1], ["ArrowRight", "x", 1]]) {
        const a = await player(page);
        await page.keyboard.down(key);
        await page.waitForFunction(([ax, from, s]) => (G.player[ax] - from) * s > 1, [axis, a[axis], sign], { timeout: 5000 });
        await page.keyboard.up(key);
      }
      await page.waitForFunction(() => G.player.grounded);
      await page.keyboard.press("Space");
      await page.waitForFunction(() => G.player.y - terrainHeight(G.player.x, G.player.z) > 1, null, { timeout: 5000 });
      await page.waitForFunction(() => G.player.grounded, null, { timeout: 5000 });
      await page.keyboard.down("ShiftLeft");
      await page.waitForFunction(() => G.player.sliding, null, { timeout: 5000 });
      await page.keyboard.up("ShiftLeft");
      const yaw = await page.evaluate(() => camYaw);
      await page.keyboard.down("KeyQ");
      await page.waitForFunction((y) => camYaw > y + 0.2, yaw, { timeout: 5000 });
      await page.keyboard.up("KeyQ");
      // Dragging with the mouse on the right half turns the camera too.
      const before = await page.evaluate(() => camYaw);
      await page.mouse.move(700, 250); await page.mouse.down(); await page.mouse.move(800, 250, { steps: 4 }); await page.mouse.up();
      assert(await page.evaluate(() => camYaw) < before - 0.2, "dragging did not turn the camera");
    },
  },
  {
    name: "smoke:touch-phone",
    async run(env) {
      const { page } = await env.open({ context: PHONE });
      assert.equal(await text(page, "btn-cam"), "AUTO", "touch devices start with the following camera");
      await page.tap("#btn-play");
      await untilMode(page, "play");
      await quietRun(page);
      await page.evaluate(() => { autoCam = false; });
      const f = await fingers(page);

      const a = await player(page);
      await f.press(1, 100, 600);
      await f.drag(1, 100, 530); // push the stick up
      const joy = await page.evaluate(() => inputState.joyY);
      assert(joy < -0.9, `stick pushed fully up reads ${joy}`);
      await page.waitForFunction((z) => G.player.z < z - 1, a.z, { timeout: 5000 });

      // Second finger on the right turns the camera while the first keeps walking.
      const yaw = await page.evaluate(() => camYaw);
      await f.press(2, 300, 300);
      await f.drag(2, 240, 300);
      assert(await page.evaluate(() => camYaw) > yaw + 0.2, "second finger did not turn the camera");
      await f.lift(2);
      assert(await page.evaluate(() => inputState.joyY) < -0.9, "lifting the second finger stopped the stick");
      assert.equal(await page.evaluate(() => camPtrId), null, "the camera finger was not released");

      // Jump and slide buttons while still walking.
      await f.press(3, ...(await centre(page, "#btn-jump")));
      await page.waitForFunction(() => G.player.y - terrainHeight(G.player.x, G.player.z) > 1, null, { timeout: 5000 });
      await f.lift(3);
      await page.waitForFunction(() => G.player.grounded, null, { timeout: 5000 });
      await f.press(4, ...(await centre(page, "#btn-slide")));
      await page.waitForFunction(() => G.player.sliding, null, { timeout: 5000 });
      await f.lift(4);
      assert.equal(await page.evaluate(() => inputState.slideHeld), false, "slide stays held after lifting");

      await f.lift(1);
      assert.deepEqual(await page.evaluate(() => [inputState.joyX, inputState.joyY]), [0, 0], "stick does not return to the middle");
      await assertDrawn(page, "phone");
      await page.tap("#btn-pause");
      await untilMode(page, "pause");
    },
  },
  {
    name: "smoke:quality-toggle",
    async run(env) {
      const { page } = await env.open({ context: { deviceScaleFactor: 2 } });
      const look = () => page.evaluate(() => ({ q: engine.quality, label: document.getElementById("btn-gfx").textContent, w: engine.canvas.width }));
      const first = await look();
      const seen = [first];
      await page.evaluate(() => startRun());
      for (let i = 0; i < 6; i++) { // step through every setting until the first one comes back
        await page.click("#btn-gfx");
        const now = await look();
        await assertDrawn(page, "graphics setting " + now.label);
        if (now.q === first.q) break;
        seen.push(now);
      }
      assert.deepEqual(await look(), first, "the settings do not come round to the first one");
      assert(seen.length >= 2, "the button changes nothing");
      assert.equal(new Set(seen.map((s) => s.label)).size, seen.length, "settings share a label: " + JSON.stringify(seen));
      assert(Math.min(...seen.map((s) => s.w)) < Math.max(...seen.map((s) => s.w)), "no setting lowers the resolution: " + JSON.stringify(seen));
      // The menu on the pause screen changes the same setting.
      await page.keyboard.press("KeyP");
      await untilMode(page, "pause");
      await chooseGraphics(page, "Preset", "Low");
      assert.deepEqual([(await look()).q, await text(page, "btn-gfx")], ["low", "LOW"]);
      for (const id of ["btn-pause-gfx", "btn-start-gfx"]) assert.equal(await text(page, id), "Graphics: Low");
    },
  },
  {
    name: "smoke:sound-camera-resize",
    async run(env) {
      const { page } = await env.open();
      await page.click("#btn-start-sfx");
      assert.match(await text(page, "btn-start-sfx"), /Off/);
      await page.click("#btn-start-sfx");
      assert.match(await text(page, "btn-start-sfx"), /On/);
      await page.click("#btn-play");
      await page.click("#btn-cam");
      assert.equal(await text(page, "btn-cam"), "AUTO");
      await page.evaluate(() => { for (const k of ["slash", "hit", "crit", "fireball", "lightning", "jump", "xp", "levelup", "bossRoar", "victory", "gameover"]) sfx[k](); });
      await page.setViewportSize({ width: 700, height: 500 });
      await page.waitForFunction(() => engine.canvas.width === 700 && document.getElementById("fx-canvas").width === 700, null, { timeout: 5000 });
      await assertDrawn(page, "after resizing");
    },
  },
  {
    name: "smoke:full-screen",
    async run(env) {
      const { page } = await env.open();
      const until = async (on, how) => {
        await page.waitForFunction((x) => Boolean(document.fullscreenElement) === x, on, { timeout: 5000 }).catch(() => assert.fail(`${how}: full screen is not ${on ? "on" : "off"}`));
        await page.waitForFunction((x) => ["btn-start-full", "btn-pause-full"].every((id) => $(id).textContent === `Full Screen: ${x ? "On" : "Off"}`), on, { timeout: 5000 });
        const [picture, wanted] = await page.evaluate((x) => {
          const el = document.createElement("div");
          el.innerHTML = x ? SVG_FULL_LEAVE : SVG_FULL_ENTER;
          return [$("btn-full").innerHTML, el.innerHTML];
        }, on);
        assert.equal(picture, wanted, `${how}: wrong picture on the button`);
      };
      await page.click("#btn-start-full"); await until(true, "start screen");
      await page.keyboard.press("KeyF"); await until(false, "key on the start screen");
      await page.click("#btn-play"); await untilMode(page, "play");
      // The buttons and the key of the game do not stop the run, neither on the way in nor out
      await page.click("#btn-full"); await until(true, "HUD");
      await page.click("#btn-full"); await until(false, "HUD again");
      await page.keyboard.press("KeyF"); await until(true, "key");
      await page.keyboard.press("KeyF"); await until(false, "key again");
      assert.equal(await mode(page), "play", "the run was paused");
      // Only the key by itself, and once per press
      await page.keyboard.press("Control+KeyF"); await page.keyboard.press("Meta+KeyF"); await page.keyboard.press("Alt+KeyF");
      await page.waitForTimeout(150);
      await until(false, "Ctrl+F");
      await page.keyboard.down("KeyF"); await until(true, "holding F");
      await page.keyboard.down("KeyF"); // the keyboard repeats it
      await page.waitForTimeout(150);
      await until(true, "still holding F");
      await page.keyboard.up("KeyF");
      // Esc leaves full screen without a word to the page; tests cannot press it that way
      await page.evaluate(() => document.exitFullscreen()); await until(false, "Esc");
      assert.equal(await mode(page), "pause", "the run goes on after Esc");
      await page.click("#btn-pause-full"); await until(true, "pause screen");
      assert.equal(await activeScreens(page), "screen-pause");
      await page.click("#btn-resume"); await untilMode(page, "play");
      await assertDrawn(page, "full screen");
    },
  },
  {
    name: "smoke:hud-buttons-have-room", // five of them, next to the slots and the boss bar. The messages have some, too
    async run(env) {
      for (const size of ["320x568", "344x882", "360x740", "390x844", "568x320", "667x375", "844x390", "768x1024", "884x1104", "1024x768", "1280x720", "1440x900"]) {
        const [width, height] = size.split("x").map(Number), phone = width < 1100;
        const { page, close } = await env.open({ frozen: true, context: { viewport: { width, height }, isMobile: phone, hasTouch: phone } });
        await page.addStyleTag({ content: "* { transition: none !important; animation: none !important; }" });
        const look = (text) => page.evaluate((text) => {
          if (text) $("btn-gfx").textContent = text;
          const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
          const apart = ([a, b, c, d], [e, f, g, h]) => c <= e || g <= a || d <= f || h <= b;
          const buttons = [...document.querySelectorAll(".util-btn")].filter((el) => el.offsetWidth), places = buttons.map(box);
          const others = [...document.querySelectorAll(".slot-badge, .stat-row, .mini-stats, #timer-box, #wave-label, #boss-bar-wrap, #minimap, #fps-tag")];
          return {
            count: places.length, narrow: Math.min(...places.map(([a, , c]) => c - a)), small: Math.min(...places.map(([a, b, c, d]) => Math.min(c - a, d - b))),
            outside: places.filter(([a, b, c, d]) => a < 0 || b < 0 || c > innerWidth || d > innerHeight).length,
            covered: others.filter((el) => places.some((p) => !apart(p, box(el)))).map((el) => `${el.id || el.className} ${box(el)}`),
            missed: buttons.filter((el, i) => document.elementFromPoint((places[i][0] + places[i][2]) / 2, (places[i][1] + places[i][3]) / 2).closest("button") !== el).map((el) => el.id),
            cut: buttons.filter((el, i) => { const r = document.createRange(); r.selectNodeContents(el); const [a, , c] = box(r); return a <= places[i][0] || c >= places[i][2]; }).map((el) => el.id),
          };
        }, text);
        await page.evaluate(() => {
          __GAME__.start();
          choose("autoCam", true);
          for (const id of Object.keys(WEAPONS).slice(0, 4)) G.weapons[id] = { lvl: 8 };
          for (const id of Object.keys(TOMES).slice(0, 4)) G.tomes[id] = 8;
          G.overchargeTimer = G.magnetTimer = 10; G.finalSwarm = true; G.timeLeft = -605; G.gold = 12345; G.kills = 2351; G.chestOpened = 40;
          __GAME__.summonMainBoss();
          updateSlotsUI(); updateHUD(120);
        });
        // The longest messages at once. Nothing on the screen may lie on something else
        const crossings = (cutout) => page.evaluate((cutout) => {
          "trbl".split("").forEach((side, i) => document.documentElement.style.setProperty(`--safe-${side}`, cutout[i] + "px"));
          const relic = Object.values(RELICS).sort((a, b) => b.desc.length - a.desc.length)[0], found = new Set();
          showToast(relic.icon, `GOLDEN: ${relic.name}`, relic.desc);
          $("btn-interact").textContent = "📦 OPEN CHEST (825g)"; $("btn-interact").className = "active";
          const parts = ["#announce-banner", "#relic-toast", "#timer-box", "#wave-label", "#boss-bar-wrap", ".mini-stats", ".stat-row", ".slot-badge", ".util-btn", "#minimap",
            "#fps-tag", "#joy-base", "#btn-jump", "#btn-slide", ".key-tip", "#btn-interact"];
          for (const text of ["⚡ CAPTURE 2 RUNIC ALTARS TO SHATTER SHIELD!", "☠ Lich of the Hollow Hill Defeated! FREE Golden Chest!"]) {
            showBanner(text, "danger", 9);
            for (const [id, most] of [["announce-banner", innerHeight <= 460 ? 32 : 56], ["relic-toast", 68]]) { // one line sideways, else two
              if ($(id).offsetHeight > most) found.add(`#${id} has too many lines`);
            }
            const all = parts.flatMap((part) => [...document.querySelectorAll(part)].filter((el) => el.offsetWidth && getComputedStyle(el).opacity !== "0").map((el) => ({ part, r: el.getBoundingClientRect() })));
            all.forEach(({ part, r }, i) => {
              if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) found.add(`${part} leaves the screen`);
              for (const { part: other, r: o } of all.slice(i + 1)) {
                if (Math.min(r.right, o.right) - Math.max(r.left, o.left) > 0.5 && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 0.5) found.add(`${part} on ${other}`);
              }
            });
          }
          const hidden = parts.filter((part) => ![...document.querySelectorAll(part)].some((el) => el.offsetWidth && getComputedStyle(el).opacity !== "0"));
          $("announce-banner").classList.remove("show"); $("relic-toast").classList.remove("show"); $("btn-interact").className = "";
          return { found: [...found], hidden };
        }, cutout);
        const known = { // the smallest phones have no room for everything. Messages let taps through
          "320x568": ["#relic-toast on #btn-interact"],
          "568x320": ["#relic-toast has too many lines", "#announce-banner on #relic-toast", "#announce-banner on .slot-badge", "#announce-banner on #joy-base"],
        }[size] || [];
        const cutouts = [[0, 0, 0, 0]], hidden = phone ? [".key-tip"] : ["#joy-base"];
        if (size === "390x844") cutouts.push([47, 0, 34, 0]);
        if (size === "844x390") cutouts.push([0, 47, 21, 47]);
        for (const cutout of cutouts.reverse()) {
          const got = await crossings(cutout);
          assert.deepEqual(got, { found: known, hidden }, `${size}, cutout ${cutout}: ${JSON.stringify(got)}`);
        }
        for (const text of ["LOW", "MED", "HIGH", "OWN"]) {
          const { narrow, small, ...rest } = await look(text);
          assert.deepEqual(rest, { count: 5, outside: 0, covered: [], missed: [], cut: [] }, `${size}, ${text}: ${JSON.stringify(rest)}`);
          assert(small >= 26, `${size}: a button of ${small} px`);
        }
        const near = await page.evaluate(() => { // a relic of new content, with a long text
          showToast("🔥", "GOLDEN: Test", "Longer than the text of any relic that we have. ".repeat(4));
          const [toast, stick, slide] = ["relic-toast", "joy-base", "btn-slide"].map((id) => $(id).getBoundingClientRect());
          $("relic-toast").classList.remove("show");
          return (toast.bottom > stick.top && toast.left < stick.right) || (toast.bottom > slide.top && toast.right > slide.left);
        });
        assert(!near, `${size}: a long relic text lies on the stick or on SLIDE`);
        const boss = await page.locator("#boss-bar-wrap").boundingBox();
        assert(boss.y + boss.height < height * 0.4, `${size}: the boss bar lies over the fight`);
        assert(boss.width > 280 && boss.height < 50, `${size}: the boss bar is ${boss.width} x ${boss.height}, too narrow for its text`);
        if (phone) { // iPhones have only four, those can be as wide as a finger needs them on every phone
          await page.evaluate(() => { $("btn-full").hidden = true; });
          const { narrow, covered } = await look("HIGH");
          assert.deepEqual([narrow, covered], [40, []], `${size}, without full screen: ${narrow}, ${covered}`);
          await page.evaluate(() => { $("btn-full").hidden = false; });
        }
        // With text twice as large the parts of the HUD may lie on top of each other, but every button can be seen and tapped
        await page.evaluate(() => {
          $("btn-gfx").textContent = "HIGH";
          const all = [...document.querySelectorAll("#hud *")], sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
          all.forEach((el, i) => { el.style.fontSize = sizes[i] * 2 + "px"; });
        });
        const { count, outside, missed, cut } = await look();
        assert.deepEqual({ count, outside, missed, cut }, { count: 5, outside: 0, missed: [], cut: [] }, `${size}, large text: ${JSON.stringify({ outside, missed, cut })}`);
        await close();
      }
    },
  },
  {
    name: "smoke:touch-or-keyboard", // stick and buttons for fingers, the keys on the cards for a keyboard. The player decides by using one
    async run(env) {
      const look = (page) => page.evaluate(() => {
        __GAME__.triggerLevelUp();
        const keys = document.querySelector(".upg-key").offsetWidth > 0;
        pickUpgrade(0, true);
        const stick = getComputedStyle($("joy-base")).opacity !== "0", large = [$("btn-jump"), $("btn-slide")].every((el) => el.offsetWidth >= 60 && el.offsetHeight >= 60);
        const named = document.getElementById("action-pad").innerText.replace(/\s+/g, " ").trim(); // in the small line
        if (named !== (keys ? "WASD MOVE Shift SLIDE Space JUMP" : "SLIDE JUMP")) return named;
        return stick === large && large !== keys ? (keys ? "keyboard" : "touch") : JSON.stringify({ keys, stick, large });
      });
      const start = async (context) => {
        const { page } = await env.open({ context, graphics: "low" });
        await page.addStyleTag({ content: "* { transition: none !important; }" });
        await quietRun(page);
        return page;
      };
      const desk = await start({ viewport: { width: 1280, height: 720 } });
      assert.equal(await look(desk), "keyboard", "a computer without touch");
      await desk.mouse.move(200, 500); await desk.mouse.down();
      assert.equal(await look(desk), "touch", "the mouse takes the stick, or a finger that the browser reports as a mouse");
      await desk.mouse.up();
      await desk.keyboard.press("KeyD");
      assert.equal(await look(desk), "keyboard", "back to the keys");

      for (const context of [PHONE, { viewport: { width: 1280, height: 720 }, hasTouch: true }]) { // the second: a laptop with a touch screen
        const page = await start(context), where = `${context.viewport.width} wide`;
        assert.equal(await look(page), "touch", `${where}: in doubt the buttons are there`);
        for (const key of ["AudioVolumeUp", "Tab", "Escape"]) await page.keyboard.press(key);
        await page.evaluate(() => setModeUI("play"));
        assert.equal(await look(page), "touch", `${where}: keys that phones have, too`);
        await page.keyboard.press("KeyW");
        assert.equal(await look(page), "keyboard", `${where}: with a keyboard`);
        // On the cards nothing moves below the finger: it hits them up to their edges
        const f = await fingers(page);
        for (const [card, edge] of [[0, 3], [2, -3]]) {
          await page.evaluate(() => { document.body.classList.add("keyboard"); __GAME__.triggerLevelUp(); });
          await page.waitForFunction(() => performance.now() > upgradeReadyAt);
          const { x, y, width, height } = await page.locator(".upg-card").nth(card).boundingBox();
          await page.touchscreen.tap(x + width / 2, edge > 0 ? y + edge : y + height + edge);
          await page.waitForFunction(() => appMode === "play", null, { timeout: 3000 }).catch(() => assert.fail(`${where}: card ${card + 1} is missed at its edge`));
        }
        // The first finger already does what it touches, although the buttons are small until then
        await page.evaluate(() => { G.player.slideCd = 0; });
        await f.press(1, ...(await centre(page, "#btn-slide")));
        assert.deepEqual(await page.evaluate(() => [inputState.slideHeld, inputState.jumpQueue > 0]), [true, false], `${where}: the first touch presses something else`);
        await f.lift(1);
        assert.equal(await look(page), "touch", `${where}: a finger brings the buttons back`);
        // It also counts where JUMP is going to stand. A key that is held (it repeats) does not take the button away again
        const jump = await centre(page, "#btn-jump");
        await page.keyboard.down("KeyW");
        assert.equal(await look(page), "keyboard", `${where}: a key is held`);
        for (const tap of ["first", "second", "third"]) {
          await f.press(1, ...jump);
          assert.deepEqual(await page.evaluate(() => [jumpPtrId !== null, camPtrId]), [true, null], `${where}: the ${tap} tap on JUMP while a key is held`);
          await f.lift(1);
          for (let i = 0; i < 3; i++) await page.keyboard.down("KeyW");
        }
        assert.equal(await look(page), "touch", `${where}: a key that is held takes the buttons away again`);
        await page.keyboard.up("KeyW");
        await page.keyboard.press("Space");
        await page.evaluate(() => setModeUI("pause"));
        await page.tap("#btn-resume");
        assert.equal(await look(page), "touch", `${where}: also a finger on a menu`);
      }
    },
  },
  {
    name: "smoke:altar-lines", // light blue from every altar to the shield of the king, whatever was drawn before
    async run(env) {
      const { page } = await env.open({ frozen: true, context: { viewport: { width: 1280, height: 720 } } });
      const colors = await page.evaluate(() => {
        __GAME__.start(); __GAME__.summonMainBoss();
        const boss = G.enemies.find((e) => e.isMainBoss), p = G.player, ahead = 14;
        G.enemies = [boss]; // nobody else has a pin or a bar
        boss.shielded = true;
        [p.x, p.z, camYaw] = [0, 0, 0];
        [boss.x, boss.z] = [0, -ahead];
        G.altars = [-5, 5].map((x) => ({ x, y: terrainHeight(x, -ahead), z: -ahead, progress: 0.4, done: false }));
        renderScene(); // the camera looks there now
        const seen = [], { stroke, lineTo } = fxCtx;
        let corners = 0; // a pin has more than one, a ring none
        fxCtx.beginPath = function () { corners = 0; CanvasRenderingContext2D.prototype.beginPath.call(this); };
        fxCtx.lineTo = function (...at) { corners++; lineTo.apply(this, at); };
        fxCtx.stroke = function () { if (corners === 1) seen.push([this.strokeStyle, this.lineWidth]); stroke.call(this); };
        renderOverlay(false);
        return seen;
      });
      const blue = ["rgba(56, 189, 248, 0.78)", 3];
      assert.deepEqual(colors, [blue, blue]);
    },
  },
  {
    name: "smoke:portal-pin", // it shows the way, but not to a portal that fills the picture
    async run(env) {
      for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1440, height: 900 }]) {
        const { page, close } = await env.open({ frozen: true, context: { viewport } });
        const seen = await page.evaluate(() => {
          __GAME__.start(); G.enemies = [];
          const labels = [], write = fxCtx.fillText;
          fxCtx.fillText = function (text, ...at) { labels.push(text); return write.call(this, text, ...at); };
          const pin = (metres, turn, swarm = false) => {
            G.finalSwarm = swarm;
            G.player.x = PORTAL_X + Math.sin(PORTAL_YAW) * metres; G.player.z = PORTAL_Z + Math.cos(PORTAL_YAW) * metres;
            G.player.y = terrainHeight(G.player.x, G.player.z);
            camYaw = PORTAL_YAW + turn; labels.length = 0;
            renderScene();
            return labels.includes("PORTAL");
          };
          return { near: [24, 16, 8, 4].flatMap((d) => [pin(d, 0), pin(d, 0, true)]), far: pin(45, 0), behind: [80, 40, 16].flatMap((d) => [pin(d, Math.PI), pin(d, Math.PI, true)]) };
        });
        assert.deepEqual(seen, { near: Array(8).fill(false), far: true, behind: Array(6).fill(true) }, `${viewport.width} wide: ${JSON.stringify(seen)}`);
        await close();
      }
    },
  },
  {
    name: "smoke:space-after-hud-buttons", // it must not press the button again that was clicked last
    async run(env) {
      const { page } = await env.open();
      const look = () => page.evaluate(() => (window.look = () => [Boolean(document.fullscreenElement), sfx.muted, engine.quality, autoCam].join())());
      await page.click("#btn-play"); await untilMode(page, "play");
      for (const id of ["btn-full", "btn-sfx", "btn-gfx", "btn-cam"]) {
        const before = await look();
        await page.click("#" + id);
        await page.waitForFunction((x) => window.look() !== x, before, { timeout: 5000 });
        const chosen = await look();
        await page.evaluate(() => __GAME__.triggerLevelUp());
        await page.keyboard.press("Space"); await page.waitForTimeout(100);
        assert.equal(await look(), chosen, `Space on the upgrade screen presses ${id}`);
        await page.evaluate(() => pickUpgrade(0, true));
      }
    },
  },
  {
    name: "smoke:joystick-beside-a-cutout", // where the CSS moves the ring, for example in full screen
    async run(env) {
      for (const viewport of [{ width: 390, height: 844 }, { width: 800, height: 360 }]) {
        const { page } = await env.open({ context: { ...PHONE, viewport } });
        await quietRun(page);
        for (const [left, bottom] of [[0, 0], [44, 21]]) {
          await page.evaluate(([l, b]) => { document.documentElement.style.setProperty("--safe-l", l + "px"); document.documentElement.style.setProperty("--safe-b", b + "px"); }, [left, bottom]);
          const f = await fingers(page), [x, y] = await centre(page, "#joy-base"), where = `${viewport.width} wide, cutout ${left}, ${bottom}`;
          await f.press(1, x, y);
          assert.deepEqual(await page.evaluate(() => [inputState.joyX, inputState.joyY]), [0, 0], `${where}: a thumb on the middle of the ring moves the hero`);
          await f.drag(1, x + 40, y);
          await page.waitForFunction(() => inputState.joyX > 0.9, null, { timeout: 5000 }).catch(() => assert.fail(`${where}: the stick does not follow`));
          await f.lift(1);
        }
      }
    },
  },
  {
    name: "smoke:page-moves-below-the-fingers", // because the bars of the browser come or go with full screen
    async run(env) {
      const { page } = await env.open({ context: PHONE });
      await quietRun(page);
      await page.evaluate(() => { autoCam = false; });
      const f = await fingers(page), [x, y] = await centre(page, "#joy-base"), { width, height } = PHONE.viewport;
      const held = () => page.evaluate(() => [inputState.joyX, inputState.joyY, camYaw, camPitch].map((v) => Number(v.toFixed(3))));
      await f.press(1, x, y); await f.press(2, 300, 300);
      const still = await held();
      for (const bars of [80, 0]) { // the same places on the glass, but the page begins higher up, and then lower again
        await page.setViewportSize({ width, height: height + bars });
        await page.waitForFunction((h) => window.innerHeight === h && shifted.size === 2, height + bars, { timeout: 5000 });
        await f.shift(bars || -80);
        await page.waitForFunction((at) => joyLastY === at[0] && camLastY === at[1], [y + bars, 300 + bars], { timeout: 5000 });
        assert.deepEqual(await held(), still, `bars of ${bars}: fingers that lie still walk or look around`);
      }
      // Both go on from there
      await f.drag(1, x + 40, y); await f.drag(2, 240, 300);
      await page.waitForFunction((yaw) => inputState.joyX > 0.9 && camYaw > yaw + 0.2, still[2], { timeout: 5000 });
    },
  },
  // iPhones do not have it, frames may not use it
  ...["missing", "forbidden"].map((how) => ({
    name: "smoke:full-screen-" + how,
    async run(env) {
      const { page } = await env.open();
      assert(await fullScreenPlaces(page) >= 4, "it is not offered where it is allowed");
      await page.addInitScript((missing) => {
        for (const name of ["fullscreenEnabled", "webkitFullscreenEnabled"]) {
          if (missing) delete Document.prototype[name]; else Object.defineProperty(Document.prototype, name, { get: () => false });
        }
        Element.prototype.requestFullscreen = Element.prototype.webkitRequestFullscreen = () => { throw new Error("asked for it anyway"); };
      }, how === "missing");
      await page.reload();
      assert.equal(await fullScreenPlaces(page), 0, "it is offered all the same");
      await page.keyboard.press("KeyF");
      await page.click("#btn-play"); await untilMode(page, "play");
      await page.keyboard.press("KeyF");
      assert.equal(await mode(page), "play");
    },
  })),
  {
    name: "smoke:full-screen-refused", // at the last moment. The runner fails the test if nobody catches that
    async run(env) {
      const { page } = await env.open();
      await page.evaluate(() => { Element.prototype.requestFullscreen = () => Promise.reject(new TypeError("no")); });
      await page.click("#btn-start-full");
      await page.waitForTimeout(100);
      assert.equal(await text(page, "btn-start-full"), "Full Screen: Off");
    },
  },
  {
    name: "smoke:full-screen-old-safari", // before 16.4: only names of its own, and no promise
    async run(env) {
      const { page } = await env.open();
      await page.addInitScript(() => {
        const { requestFullscreen } = Element.prototype, { exitFullscreen } = Document.prototype;
        const element = Object.getOwnPropertyDescriptor(Document.prototype, "fullscreenElement");
        for (const name of ["fullscreenEnabled", "fullscreenElement", "exitFullscreen"]) delete Document.prototype[name];
        delete Element.prototype.requestFullscreen;
        Object.defineProperty(Document.prototype, "webkitFullscreenElement", element);
        Element.prototype.webkitRequestFullscreen = function () { requestFullscreen.call(this); };
        Document.prototype.webkitExitFullscreen = function () { exitFullscreen.call(this); };
        window.addEventListener("fullscreenchange", (e) => { e.stopImmediatePropagation(); document.dispatchEvent(new Event("webkitfullscreenchange")); }, true);
      });
      await page.reload();
      assert(await fullScreenPlaces(page) >= 4, "it is not offered");
      for (const state of ["On", "Off", "On"]) {
        await page.click("#btn-start-full");
        await page.waitForFunction((t) => $("btn-start-full").textContent === `Full Screen: ${t}`, state, { timeout: 5000 });
      }
    },
  },
  {
    name: "smoke:busy-scene-renders", slow: true,
    async run(env) {
      // Every foe, boss, pickup, projectile and hazard on screen at once, in every graphics setting.
      const { page } = await env.open();
      await page.evaluate(() => {
        startRun();
        for (const id in WEAPONS) applyUpgrade(G, { kind: "weapon", id, rarity: RARITIES[0] });
        Object.keys(FOE_DEFS).forEach((id, i) => { spawnFoe(id, 5 + i, -5); spawnFoe(id, -5 - i, -5, true); });
        spawnMiniBoss(1); spawnMiniBoss(2); summonMainBoss();
        ["xp", "gold", "heart", "pow_magnet", "pow_overcharge", "pow_nuke", "pow_meat"].forEach((k, i) => dropPickup(G.player.x + 8 + i, G.player.z, k, 1));
        G.player.hp = 1e6; G.stats.maxHp = 1e6;
      });
      for (let i = 0; i < 2; i++) {
        const t = await page.evaluate(() => G.elapsed);
        await page.waitForFunction((x) => appMode !== "play" || G.elapsed > x + 1.5, t, { timeout: 20000 });
        await assertDrawn(page, "busy scene");
        if (await mode(page) === "upgrade") await page.keyboard.press("Digit1");
        await page.evaluate(() => $("btn-gfx").click()); // not with the mouse, new cards may be in front of it by now
      }
    },
  },
];
