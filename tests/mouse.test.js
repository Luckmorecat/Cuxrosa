/* The mouse turns the camera without a button (src/ui/mouse-look.js). The browser really holds the pointer in these tests. Esc
   cannot be pressed the way the browser sees it, so the tests free the pointer behind the back of the game. */
"use strict";
const assert = require("assert");
const path = require("path");
const { pathToFileURL } = require("url");

const LAPTOP = { viewport: { width: 1280, height: 720 }, hasTouch: true }; // with a touch screen
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

const mode = (page) => page.evaluate(() => appMode);
const untilMode = (page, m, why = "") => page.waitForFunction((x) => appMode === x, m, { timeout: 5000 }).catch(() => assert.fail(`${why}: not in the mode ${m}`));
const untilHeld = (page, held, why) => page.waitForFunction((x) => Boolean(document.pointerLockElement) === x, held, { timeout: 5000 })
  .catch(() => assert.fail(`${why}: the pointer is ${held ? "free" : "still held"}`));
const camera = (page) => page.evaluate(() => ({ yaw: camYaw, pitch: camPitch }));
// A hand on a mouse: many small moves, with or without a button
const places = new WeakMap(); // page -> where its mouse is. The tests run side by side
async function moveTo(page, x, y, steps = 5) {
  places.set(page, [x, y]);
  await page.mouse.move(x, y, { steps });
}
const move = (page, dx, dy) => { const [x, y] = places.get(page) || [480, 270]; return moveTo(page, x + dx, y + dy); };
async function turned(page, dx, dy = 0) {
  const a = await camera(page);
  await move(page, dx, dy);
  const b = await camera(page);
  return { yaw: b.yaw - a.yaw, pitch: b.pitch - a.pitch };
}
async function clickOn(page, selector) {
  await page.locator(selector).first().scrollIntoViewIfNeeded();
  const b = await page.locator(selector).first().boundingBox();
  await moveTo(page, b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await page.mouse.up();
}
// Nobody disturbs the player
const quiet = (page) => page.evaluate(() => { G.spawnTimer = 1e6; G.enemies = []; G.props = []; G.pots = []; G.chests = []; G.shrines = []; });
async function play(page) {
  await clickOn(page, "#btn-play");
  await untilMode(page, "play", "PLAY");
  await quiet(page);
}
const near = (a, b, why) => assert(Math.abs(a - b) < 0.01, `${why}: ${a} instead of ${b}`);

module.exports = [
  {
    name: "mouse:turns-the-camera-without-a-button",
    async run(env) {
      const { page } = await env.open();
      await play(page);
      await untilHeld(page, true, "after PLAY");
      near((await turned(page, 100)).yaw, -0.25, "to the right");
      near((await turned(page, -300)).yaw, 0.75, "to the left, on the left half of the window, too");
      // Further than the window is wide
      near((await turned(page, 3000)).yaw, -7.5, "round and round");
      const down = await turned(page, 0, 40);
      assert(down.pitch > 0.05, "mouse down has to look down");
      await move(page, 0, 5000); near((await camera(page)).pitch, 0.92, "all the way down");
      await move(page, 0, -5000); near((await camera(page)).pitch, 0.22, "all the way up");
      // A button changes nothing, and brings no stick for fingers
      await page.mouse.down();
      near((await turned(page, 100)).yaw, -0.25, "with a button held");
      assert.deepEqual(await page.evaluate(() => [joyPtrId, camPtrId, document.body.classList.contains("keyboard")]), [null, null, true]);
      await page.mouse.up();
      // The keys turn it as before, and the hero goes where one looks
      await page.evaluate(() => { camYaw = Math.PI / 2; });
      const x = await page.evaluate(() => G.player.x);
      await page.keyboard.down("KeyW");
      await page.waitForFunction((x) => G.player.x < x - 1, x, { timeout: 5000 });
      await page.keyboard.up("KeyW");
      const { yaw } = await camera(page);
      await page.keyboard.down("KeyE"); await page.waitForFunction((y) => camYaw < y - 0.2, yaw, { timeout: 5000 }); await page.keyboard.up("KeyE");
    },
  },
  {
    name: "mouse:menus-get-the-pointer-back",
    async run(env) {
      const { page } = await env.open();
      await play(page);
      await untilHeld(page, true, "after PLAY");
      for (const [how, pick] of [["a click", () => clickOn(page, ".upg-card")], ["a key", () => page.keyboard.press("Digit2")]]) {
        await page.evaluate(() => __GAME__.triggerLevelUp());
        await untilHeld(page, false, "cards");
        assert.equal((await turned(page, 60)).yaw, 0, "the camera turns behind the cards");
        await page.waitForFunction(() => performance.now() > upgradeReadyAt);
        await pick();
        await untilMode(page, "play", how);
        await untilHeld(page, true, `a card picked with ${how}`);
      }
      // Picked before the browser has given the pointer back
      await page.evaluate(() => { __GAME__.triggerLevelUp(); pickUpgrade(0, true); });
      await page.waitForTimeout(300);
      await untilHeld(page, true, "a card picked at once");
      assert.equal(await mode(page), "play", "a card picked at once pauses the run");
      await page.keyboard.press("KeyP"); await untilMode(page, "pause", "P"); await untilHeld(page, false, "pause");
      await page.keyboard.press("KeyP"); await untilMode(page, "play", "P again"); await untilHeld(page, true, "P again");
      await page.evaluate(() => window.dispatchEvent(new Event("blur"))); await untilMode(page, "pause", "another window"); await untilHeld(page, false, "another window");
      await clickOn(page, "#btn-resume"); await untilMode(page, "play", "RESUME"); await untilHeld(page, true, "RESUME");
      await page.evaluate(() => { G.player.hp = 1; hurtPlayer(50); }); await untilHeld(page, false, "end of the run");
      await page.waitForFunction(() => $("screen-end").classList.contains("active"));
      await clickOn(page, "#btn-play-again"); await untilMode(page, "play", "PLAY AGAIN"); await untilHeld(page, true, "PLAY AGAIN");
    },
  },
  {
    name: "mouse:esc-pauses",
    async run(env) {
      const { page } = await env.open();
      const esc = async () => { await untilHeld(page, true, "before Esc"); await page.evaluate(() => document.exitPointerLock()); await untilMode(page, "pause", "Esc"); };
      await play(page);
      await esc();
      // A browser that tells about the key all the same must not go on with the run
      await page.evaluate(() => { mouseFreedAt = performance.now(); window.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape" })); });
      assert.equal(await mode(page), "pause", "one press of Esc pauses and goes on");
      // The browser needs a while until it holds the pointer again. The camera does not wait for that
      await page.evaluate(() => { mouseFreedAt = performance.now(); });
      await clickOn(page, "#btn-resume"); await untilMode(page, "play", "RESUME");
      near((await turned(page, 40)).yaw, -0.1, "right after RESUME");
      await untilHeld(page, true, "some time after RESUME");
      // Esc goes on as well
      await esc();
      await page.waitForTimeout(350);
      await page.keyboard.press("Escape"); await untilMode(page, "play", "Esc again");
      await page.keyboard.press("KeyW");
      await untilHeld(page, true, "after the next key");
      // F is neither a break on the way into full screen nor out of it
      for (const on of [true, false]) {
        await page.keyboard.press("KeyF");
        await page.waitForFunction((x) => Boolean(document.fullscreenElement) === x, on, { timeout: 5000 });
        await page.waitForTimeout(200);
        assert.equal(await mode(page), "play", `full screen ${on ? "on" : "off"} pauses the run`);
        await untilHeld(page, true, `full screen ${on ? "on" : "off"}`);
      }
      await page.evaluate(() => { leavingFullScreen = true; document.exitPointerLock(); }); // Firefox does that with full screen
      await page.waitForTimeout(200);
      assert.equal(await mode(page), "play", "leaving full screen pauses the run");
    },
  },
  {
    name: "mouse:click-presses-the-button", // for a chest or the portal, which nobody can point at
    async run(env) {
      const { page } = await env.open();
      await play(page);
      await untilHeld(page, true, "after PLAY");
      await page.mouse.down(); await page.mouse.up(); // nothing is near
      await page.evaluate(() => {
        const { x, z } = G.player;
        G.chests = [{ x: x + 4, y: terrainHeight(x + 4, z), z, bob: 0, opened: false, free: true }];
      });
      await page.waitForFunction(() => $("btn-interact").className === "active");
      await page.mouse.down({ button: "right" }); await page.mouse.up({ button: "right" });
      assert.equal(await page.evaluate(() => G.chests[0].opened), false, "the right button opens the chest");
      await page.mouse.down(); await page.mouse.up();
      assert.equal(await page.evaluate(() => G.chests[0].opened), true, "the click does not open the chest");
    },
  },
  {
    name: "mouse:setting",
    async run(env) {
      const { page } = await env.open();
      const label = () => page.evaluate(() => $("btn-pause-mouse").textContent);
      await play(page);
      const turns = {};
      for (const speed of ["Normal", "Fast", "Off", "Slow", "Normal", "Fast", "Off"]) {
        assert.equal(await label(), `Mouse Look: ${speed}`);
        if (speed !== "Off") await untilHeld(page, true, speed); else await page.waitForTimeout(200);
        turns[speed] = -(await turned(page, 100)).yaw;
        if (speed === "Off") await untilHeld(page, false, speed);
        await page.keyboard.press("KeyP"); await untilMode(page, "pause", "P");
        assert(await page.locator("#btn-pause-mouse").isVisible(), "no button on the pause screen");
        if (Object.keys(turns).length === 4 && speed === "Off") break;
        await untilHeld(page, false, "pause");
        await clickOn(page, "#btn-pause-mouse");
        await clickOn(page, "#btn-resume"); await untilMode(page, "play", "RESUME");
      }
      assert(turns.Off === 0 && turns.Slow > 0.1 && turns.Normal > turns.Slow * 1.4 && turns.Fast > turns.Normal * 1.4, JSON.stringify(turns));
      // Off: kept, the pointer is free for the buttons of the HUD, and one drags to look
      await page.reload();
      assert.equal(await label(), "Mouse Look: Off", "forgotten after a reload");
      await play(page);
      await clickOn(page, "#btn-cam");
      assert.equal(await page.evaluate(() => autoCam), true, "the buttons of the HUD cannot be clicked");
      await clickOn(page, "#btn-cam");
      await moveTo(page, 700, 250, 1); await page.mouse.down();
      assert((await turned(page, 100)).yaw < -0.5, "dragging does not turn the camera");
      await page.mouse.up();
      await untilHeld(page, false, "Off");
    },
  },
  {
    name: "mouse:refused-by-the-browser", // the way it was before: drag to look, and a stick, also for fingers that it calls a mouse
    async run(env) {
      const { page } = await env.open();
      await page.evaluate(() => {
        window.asked = 0;
        document.body.requestPointerLock = () => {
          asked++;
          setTimeout(() => document.dispatchEvent(new Event("pointerlockerror")), 0);
          return Promise.reject(new DOMException("no", "SecurityError"));
        };
      });
      await play(page);
      await page.waitForFunction(() => mouseRefused, null, { timeout: 5000 });
      assert.equal((await turned(page, 60)).yaw, 0, "the camera follows a pointer that will stop at the edge");
      await moveTo(page, 700, 250, 1); await page.mouse.down();
      assert((await turned(page, 100)).yaw < -0.5, "dragging does not turn the camera");
      await page.mouse.up();
      assert(await page.evaluate(() => asked) >= 2, "it asks only once");
      await moveTo(page, 200, 400, 1); await page.mouse.down();
      assert.notEqual(await page.evaluate(() => joyPtrId), null, "no stick");
      await page.mouse.up();
    },
  },
  {
    name: "mouse:fingers-first",
    async run(env) {
      // A laptop with a touch screen: the buttons for fingers need the pointer, until somebody uses the keys
      const { page } = await env.open({ context: LAPTOP });
      await play(page);
      await page.waitForTimeout(200);
      await untilHeld(page, false, "with the buttons for fingers");
      await page.keyboard.press("KeyW");
      await untilHeld(page, true, "with the keyboard");
      // AUTO is usual there. It does not turn back what the mouse has turned
      assert.equal(await page.evaluate(() => autoCam), true);
      await move(page, 100, 0);
      const { yaw } = await camera(page);
      await page.keyboard.down("KeyD");
      await page.waitForFunction((t) => G.elapsed > t + 2.2, await page.evaluate(() => G.elapsed), { timeout: 15000 });
      await page.keyboard.up("KeyD");
      assert.equal((await camera(page)).yaw, yaw, "AUTO turns the camera of the mouse");
      // A finger gets its buttons at once, and the run goes on
      await page.touchscreen.tap(900, 300);
      await untilHeld(page, false, "a finger");
      await page.waitForTimeout(200);
      assert.deepEqual(await page.evaluate(() => [appMode, document.body.classList.contains("keyboard")]), ["play", false]);
      // Without the mouse, AUTO works for the keyboard as before
      await page.keyboard.press("KeyP"); await page.keyboard.press("KeyP");
      const before = await camera(page);
      await page.keyboard.down("KeyD");
      await page.waitForFunction((y) => Math.abs(camYaw - y) > 0.2, before.yaw, { timeout: 5000 }).catch(() => assert.fail("AUTO does nothing any more"));
      await page.keyboard.up("KeyD");

      const phone = (await env.open({ context: PHONE })).page;
      await phone.tap("#btn-play"); await untilMode(phone, "play", "phone");
      await phone.tap("#btn-pause"); await untilMode(phone, "pause", "phone");
      assert(!await phone.locator("#btn-pause-mouse").isVisible(), "phones have a button for the mouse");
    },
  },
  {
    name: "mouse:sandbox-keeps-the-pointer", // its panel needs it
    async run(env) {
      const { page } = await env.open({ url: pathToFileURL(path.dirname(env.game) + path.sep).href + "sandbox.html?play=1" });
      await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready && appMode === "play");
      await move(page, 50, 0); await move(page, -50, 0);
      await page.mouse.down(); await page.mouse.up();
      await page.keyboard.press("KeyW");
      await page.waitForTimeout(200);
      await untilHeld(page, false, "the sandbox");
    },
  },
];
