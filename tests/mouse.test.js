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
    name: "mouse:click-opens-the-chest", // nobody can point at the button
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
      const label = () => page.evaluate(() => $("btn-pause-mouse").textContent);
      await play(page);
      await page.waitForFunction(() => asked === 2, null, { timeout: 5000 }).catch(() => assert.fail("no second chance"));
      assert.equal(await label(), "Mouse Look: Normal", "it gives up too soon");
      await page.keyboard.press("KeyW");
      await page.waitForFunction(() => mouseRefused, null, { timeout: 5000 });
      assert.equal((await turned(page, 60)).yaw, 0, "the camera follows a pointer that will stop at the edge");
      await moveTo(page, 700, 250, 1); await page.mouse.down();
      assert((await turned(page, 100)).yaw < -0.5, "dragging does not turn the camera");
      await page.mouse.up();
      await moveTo(page, 200, 400, 1); await page.mouse.down();
      assert.notEqual(await page.evaluate(() => joyPtrId), null, "no stick");
      await page.mouse.up();
      // It does not ask again and again: every time the browser writes an error into its console. The pause screen says why
      for (const key of ["KeyW", "KeyA", "Space", "KeyD"]) await page.keyboard.press(key);
      await page.waitForTimeout(2500);
      await page.keyboard.press("KeyW");
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => asked), 3, "it goes on asking");
      await page.keyboard.press("KeyP"); await untilMode(page, "pause", "P");
      assert.equal(await label(), "Mouse Look: Blocked");
      // Another chance for the same speed
      await page.evaluate(() => { delete document.body.requestPointerLock; });
      await clickOn(page, "#btn-pause-mouse");
      assert.equal(await label(), "Mouse Look: Normal");
      await clickOn(page, "#btn-resume"); await untilHeld(page, true, "allowed after all");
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
  {
    name: "mouse:cards-one-after-the-other", // Chromium tells late then, and twice, that nothing holds the pointer
    async run(env) {
      const { page } = await env.open();
      await play(page);
      await untilHeld(page, true, "after PLAY");
      const free = [];
      for (let round = 0; round < 8; round++) {
        await page.evaluate(() => { G.pendingLevelUps = 3; });
        for (let card = 0; card < 3; card++) { await untilMode(page, "upgrade", `card ${card + 1}`); await page.keyboard.press("Digit1"); }
        await page.waitForTimeout(250); // much less than the rest after Esc
        const [now, held] = await page.evaluate(() => [appMode, mouseIsHeld()]);
        assert.equal(now, "play", "cards pause the run");
        if (!held) free.push(round);
        await untilHeld(page, true, "after the cards");
      }
      assert.deepEqual(free, [], "rounds after which the pointer stays free, as if somebody had pressed Esc");
      // Chromium refuses for a moment if it is asked too often. That is no reason to give up
      await page.keyboard.press("KeyP"); await untilHeld(page, false, "pause");
      await page.evaluate(() => {
        document.body.requestPointerLock = () => {
          delete document.body.requestPointerLock;
          setTimeout(() => document.dispatchEvent(new Event("pointerlockerror")), 0);
          return Promise.reject(new DOMException("too many", "NotAllowedError"));
        };
      });
      await page.keyboard.press("KeyP"); await untilMode(page, "play", "P again");
      near((await turned(page, 40)).yaw, -0.1, "after the first refusal");
      await untilHeld(page, true, "after the first refusal");
    },
  },
  {
    name: "mouse:held-too-late", // the browser holds the pointer when there is already a menu
    async run(env) {
      const { page } = await env.open();
      await page.evaluate(() => {
        const { requestPointerLock } = document.body;
        document.body.requestPointerLock = function () { setModeUI("pause"); return requestPointerLock.call(this); };
      });
      await clickOn(page, "#btn-play");
      await page.waitForTimeout(400);
      await untilHeld(page, false, "a menu");
      assert.equal(await mode(page), "pause");
    },
  },
  {
    name: "mouse:auto-camera-comes-back",
    async run(env) {
      const { page } = await env.open({ context: LAPTOP });
      const follows = async (why) => {
        const { yaw } = await camera(page);
        await page.waitForFunction((y) => Math.abs(camYaw - y) > 0.2, yaw, { timeout: 8000 }).catch(() => assert.fail(`${why}: AUTO does nothing any more`));
      };
      await play(page);
      await page.keyboard.press("KeyW");
      await untilHeld(page, true, "with the keyboard");
      await page.keyboard.down("KeyD");
      await follows("before");
      await move(page, 1, 0); // a sleeve on the trackpad
      await follows("the mouse was brushed");
      await page.keyboard.up("KeyD");
      // From the mouse to the stick on the screen, without a menu in between
      await move(page, 100, 0);
      const cdp = await page.context().newCDPSession(page);
      const finger = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ id: 1, x, y }] });
      await finger("touchStart", 200, 500);
      await untilHeld(page, false, "a finger");
      await finger("touchMove", 220, 500); await finger("touchMove", 280, 500);
      await page.waitForFunction(() => inputState.joyX > 0.5, null, { timeout: 5000 }).catch(() => assert.fail("the stick does not work"));
      const { elapsed, yaw } = await page.evaluate(() => ({ elapsed: G.elapsed, yaw: camYaw }));
      await page.waitForFunction((t) => G.elapsed > t + 1, elapsed, { timeout: 8000 });
      assert(Math.abs((await camera(page)).yaw - yaw) > 0.2, "AUTO waits for a mouse that nobody uses any more");
      await finger("touchEnd");
    },
  },
  {
    name: "mouse:camera-mode-on-the-pause-screen", // the button of the HUD is out of reach while the pointer is held
    async run(env) {
      const { page } = await env.open();
      await play(page);
      await untilHeld(page, true, "after PLAY");
      await page.keyboard.press("KeyP"); await untilMode(page, "pause", "P"); await untilHeld(page, false, "pause");
      for (const [on, text] of [[true, "Camera: Auto"], [false, "Camera: Free"]]) {
        await clickOn(page, "#btn-pause-cam");
        assert.deepEqual(await page.evaluate(() => [autoCam, $("btn-pause-cam").textContent, $("btn-cam").textContent]), [on, text, on ? "AUTO" : "FREE"]);
      }
    },
  },
  {
    name: "mouse:portal-is-no-accident", // people click out of habit. Whoever stands there for a moment means it
    async run(env) {
      const { page } = await env.open();
      await play(page);
      await untilHeld(page, true, "after PLAY");
      const hint = () => page.evaluate(() => getComputedStyle($("btn-interact"), "::before").content);
      await page.evaluate(() => { const { x, z } = G.player; G.chests = [{ x: x + 4, y: terrainHeight(x + 4, z), z, bob: 0, opened: false, free: true }]; });
      await page.waitForFunction(() => $("btn-interact").className === "active");
      assert.match(await hint(), /Click/, "nothing says that a click opens the chest");
      await page.evaluate(() => { G.chests = []; Object.assign(G.player, { x: PORTAL_X, z: PORTAL_Z + 5 }); });
      await page.waitForFunction(() => G.interactTarget && G.interactTarget.kind === "portal");
      await page.mouse.down(); await page.mouse.up();
      assert.equal(await page.evaluate(() => G.mainBossSummoned), false, "a click summons the boss");
      assert.doesNotMatch(await hint(), /Click/, "the portal asks for a click that does nothing");
      await page.waitForFunction(() => G.mainBossSummoned, null, { timeout: 8000 });
    },
  },
  {
    name: "mouse:noticed-in-every-browser",
    async run(env) {
      // One that does not tell with pointermove how far the mouse has moved
      const { page } = await env.open();
      await page.evaluate(() => { for (const what of ["movementX", "movementY"]) Object.defineProperty(PointerEvent.prototype, what, { get: () => 0 }); });
      await play(page);
      await untilHeld(page, true, "no movement in pointermove");
      // The mouse already lies on PLAY and only moves later, while a key is held
      const still = (await env.open()).page, b = await still.locator("#btn-play").boundingBox();
      await moveTo(still, b.x + b.width / 2, b.y + b.height / 2, 1); await still.mouse.down(); await still.mouse.up();
      await untilMode(still, "play", "PLAY"); await quiet(still);
      await still.keyboard.down("KeyW");
      await move(still, 60, 0);
      await untilHeld(still, true, "moved after PLAY");
      await still.keyboard.up("KeyW");
    },
  },
  {
    name: "mouse:asks-only-when-it-may",
    async run(env) {
      const { page } = await env.open();
      const asked = () => page.evaluate(() => asks);
      await page.evaluate(() => {
        window.asks = 0;
        const { requestPointerLock } = document.body;
        document.body.requestPointerLock = function () { asks++; return requestPointerLock.call(this); };
      });
      await play(page); await untilHeld(page, true, "after PLAY");
      // Not right after Esc, Chromium would refuse
      await page.evaluate(() => { asks = 0; document.exitPointerLock(); }); await untilMode(page, "pause", "Esc");
      await page.keyboard.press("KeyP"); await page.keyboard.press("KeyW");
      assert.equal(await asked(), 0, "right after Esc");
      await untilHeld(page, true, "some time after Esc");
      assert.equal(await asked(), 1);
      // Not while Esc is down, which may go on with the run, too: Chromium would free the pointer as soon as it is let go
      await page.keyboard.press("KeyP"); await untilHeld(page, false, "pause");
      await page.evaluate(() => { asks = 0; });
      await page.keyboard.down("Escape"); await untilMode(page, "play", "Esc");
      await page.waitForTimeout(150);
      assert.equal(await asked(), 0, "while Esc is down");
      await page.keyboard.up("Escape"); await untilHeld(page, true, "Esc is let go");
      // Nobody has told that it was let go
      await page.keyboard.press("KeyP"); await untilHeld(page, false, "pause");
      await page.keyboard.down("Escape"); await untilMode(page, "play", "Esc");
      await page.keyboard.press("KeyW"); await untilHeld(page, true, "the next key");
      await page.keyboard.up("Escape");
      // Not when the last key or click is long ago
      await page.keyboard.press("KeyP"); await untilHeld(page, false, "pause");
      await page.evaluate(() => { asks = 0; Object.defineProperty(navigator, "userActivation", { value: { isActive: false }, configurable: true }); setModeUI("play"); });
      assert.equal(await asked(), 0, "without a key or a click");
    },
  },
  {
    name: "mouse:only-within-a-key-or-click", // Safari looks whether one is being handled right now: nothing that comes later counts
    async run(env) {
      const { page } = await env.open();
      await page.evaluate(() => {
        const { requestPointerLock } = document.body;
        document.body.requestPointerLock = function () {
          if (window.event && ["keydown", "pointerdown", "click"].includes(window.event.type)) return requestPointerLock.call(this);
          setTimeout(() => document.dispatchEvent(new Event("pointerlockerror")), 0);
          return Promise.reject(new DOMException("no gesture", "NotAllowedError"));
        };
      });
      await play(page); await untilHeld(page, true, "after PLAY");
      await page.evaluate(() => document.exitPointerLock()); await untilMode(page, "pause", "Esc");
      await clickOn(page, "#btn-resume"); await untilMode(page, "play", "RESUME");
      await page.waitForTimeout(1500); // it has asked by itself, in vain
      for (let i = 0; i < 6; i++) { near((await turned(page, i % 2 ? 40 : -40)).yaw, i % 2 ? -0.1 : 0.1, "meanwhile"); }
      await page.keyboard.press("KeyW");
      await untilHeld(page, true, "the next key");
    },
  },
  {
    name: "mouse:no-card-by-accident", // clicks that were meant for a chest, or for nothing
    async run(env) {
      const { page } = await env.open();
      await play(page); await untilHeld(page, true, "after PLAY");
      await page.evaluate(() => { window.picked = 0; const pick = pickUpgrade; pickUpgrade = (...how) => { const was = appMode; pick(...how); if (was !== appMode) picked++; }; });
      await page.evaluate(() => __GAME__.triggerLevelUp()); await untilHeld(page, false, "cards");
      const b = await page.locator(".upg-card").nth(1).boundingBox();
      await moveTo(page, b.x + b.width / 2, b.y + b.height / 2, 1);
      for (let i = 0; i < 6; i++) { await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(200); } // on and on
      assert.equal(await page.evaluate(() => picked), 0, "a card was picked by somebody who only goes on clicking");
      await page.waitForTimeout(500);
      await page.mouse.down(); await page.mouse.up();
      await untilMode(page, "play", "a click after a look at the cards");
      // The keys count at once
      await page.evaluate(() => __GAME__.triggerLevelUp());
      await page.keyboard.press("Digit1");
      assert.equal(await mode(page), "play", "a key has to wait");
    },
  },
  {
    name: "mouse:held-keys-do-not-flicker",
    async run(env) {
      const { page } = await env.open();
      await play(page); await untilHeld(page, true, "after PLAY");
      for (const key of ["KeyP", "Escape"]) {
        await page.keyboard.down(key);
        for (let i = 0; i < 5; i++) { await page.waitForTimeout(80); await page.keyboard.down(key); assert.equal(await mode(page), "pause", `${key} is held, repeat ${i + 1}`); }
        await page.keyboard.up(key);
        await page.waitForTimeout(350);
        await page.keyboard.press(key); await untilMode(page, "play", `${key} again`);
      }
      // Out of the graphics menu, but not on into the run
      await page.keyboard.press("KeyP"); await clickOn(page, "#btn-pause-gfx");
      for (let i = 0; i < 5; i++) await page.keyboard.down("Escape");
      await page.keyboard.up("Escape");
      assert.deepEqual(await page.evaluate(() => [appMode, graphicsMenuIsOpen()]), ["pause", false]);
    },
  },
  {
    name: "mouse:free-on-the-error-screen", // to read, to select and to reload
    async run(env) {
      const game = await env.open(), { page } = game;
      await play(page); await untilHeld(page, true, "after PLAY");
      await page.evaluate(() => { stepGameplay = () => { throw new Error("broken on purpose"); }; });
      await page.waitForFunction(() => document.getElementById("fatal-error"), null, { timeout: 15000 });
      game.errors.length = 0;
      await untilHeld(page, false, "the error screen");
      for (const key of ["KeyP", "KeyP", "KeyW"]) await page.keyboard.press(key);
      await page.waitForTimeout(1600);
      await untilHeld(page, false, "keys on the error screen");
    },
  },
];
