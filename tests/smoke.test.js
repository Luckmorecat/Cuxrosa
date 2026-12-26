/* Smoke tests: the real page with its real frame loop. The runner fails any test whose page logged an error,
   threw, or asked for something outside the game folder. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { countColours } = require("./lib/game.js");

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
    async lift(id) { const point = down.get(id); down.delete(id); await send("touchEnd", [point]); }, // names the finger that leaves
  };
}
const centre = async (page, sel) => { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

// The way GitHub Pages serves it: over http, below a sub-path. Every wrong relative path becomes a 404.
async function serve(gameFile) {
  const root = path.dirname(gameFile);
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    if (url === "/favicon.ico") { res.writeHead(204).end(); return; }
    let file = path.join(root, path.normalize(url.replace(/^\/Cuxrosa\//, "/")));
    if (url === "/Cuxrosa/") file = gameFile;
    if (!url.startsWith("/Cuxrosa/") || !file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}/Cuxrosa/`, close: () => server.close() };
}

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
      assert.equal(await activeScreens(page), "screen-end");
      assert.match(await text(page, "end-title"), /BONKED/);
      await page.click("#btn-play-again");
      await untilMode(page, "play");
      assert.equal(await page.evaluate(() => G.player.hp), 100);
      await page.evaluate(() => { __GAME__.summonMainBoss(); __GAME__.killBoss(); });
      assert.equal(await mode(page), "end");
      assert.match(await text(page, "end-title"), /VICTORY/);
      assert.equal(await text(page, "end-boss"), "Slain!");
      await page.waitForTimeout(150); // keep drawing behind the summary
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
      // The buttons on the pause and start screens drive the same setting.
      await page.keyboard.press("KeyP");
      await untilMode(page, "pause");
      const before = await text(page, "btn-pause-gfx");
      await page.click("#btn-pause-gfx");
      assert.notEqual(await text(page, "btn-pause-gfx"), before);
      assert.equal(await text(page, "btn-start-gfx"), await text(page, "btn-pause-gfx"));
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
    name: "smoke:busy-scene-renders",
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
        await page.click("#btn-gfx");
      }
    },
  },
];
