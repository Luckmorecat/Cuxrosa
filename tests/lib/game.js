/* Finds Playwright and the game, opens pages. Shared by run.js and shots.js. */
"use strict";
const fs = require("fs");
const http = require("http");
const path = require("path");
const { pathToFileURL } = require("url");

const LIB = __dirname;

function loadPlaywright() {
  for (const name of ["playwright", "playwright-core", "@playwright/test"]) {
    try { return require(name); } catch (err) { if (err.code !== "MODULE_NOT_FOUND") throw err; }
  }
  console.error([
    "The tests need Playwright, which was not found.",
    "  - installed globally?  NODE_PATH=\"$(npm root -g)\" node tests/run.js",
    "  - not installed?       npm install -g playwright && npx playwright install chromium",
    "The game itself does not need it.",
  ].join("\n"));
  process.exit(2);
}

// --game <index.html or folder>, else CUXROSA_GAME, else this repository.
function resolveGame(flag) {
  const given = flag || process.env.CUXROSA_GAME || path.join(LIB, "..", "..");
  let file = path.resolve(given);
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file)) { console.error(`Game not found: ${file}`); process.exit(2); }
  return file;
}

async function launch() {
  const { chromium } = loadPlaywright();
  try {
    // Software WebGL, so results do not depend on the machine's graphics card.
    return await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  } catch (err) {
    console.error("Chromium did not start. If it is missing: npx playwright install chromium\n" + err.message.split("\n")[0]);
    process.exit(2);
  }
}

/* Opens the game in a fresh context. Options:
   frozen   replace randomness, clock and frame loop (freeze.js) and add the harness; nothing moves by itself
   url      open this address instead of the file, for example the file with something after it
   smooth   with smooth edges, if the graphics setting has them. Four times as slow in software, so only for pictures
   context  extra Playwright context options (viewport, hasTouch...)
   graphics the preset that the player has chosen before. null: none, as on the first launch. The simulated graphics card
            would get Low then
   auto     with automatic resolution. All other tests need the same size all the time, however slow the computer is
   `errors` collects console errors, exceptions, failed and off-site requests. */
async function openGame(browser, gameFile, { frozen = false, smooth = false, graphics = "high", auto = false, url, context: ctxOpts = {} } = {}) {
  const context = await browser.newContext({ viewport: { width: 960, height: 540 }, ...ctxOpts });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.setDefaultNavigationTimeout(30000); // the processors may be busy with the tests beside this one
  const address = url || pathToFileURL(gameFile).href;
  const errors = [];
  page.on("pageerror", (e) => errors.push("exception: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("requestfailed", (r) => errors.push("request failed: " + r.url()));
  page.on("request", (r) => {
    const home = address.startsWith("file:") ? "file://" : new URL(address).origin;
    if (!r.url().startsWith(home) && !/^(data|blob):/.test(r.url())) errors.push("off-site request: " + r.url());
  });
  if (frozen) await page.addInitScript({ path: path.join(LIB, "freeze.js") });
  if (!smooth) await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (type, options) { return getContext.call(this, type, options && { ...options, antialias: false }); };
  });
  // Only until the test chooses something. Not written into the storage: if a page looks into it that early, Chromium now and
  // then forgets at the next reload what was written later
  if (graphics) await page.addInitScript((preset) => {
    const { getItem } = Storage.prototype;
    Storage.prototype.getItem = function (key) { return getItem.call(this, key) ?? (key === "cuxrosa.gfx" ? JSON.stringify({ v: 1, preset }) : null); };
  }, graphics);
  if (!auto) await page.addInitScript(() => window.addEventListener("load", () => {
    if (typeof autoResolution === "undefined") return; // an older version, or the game did not load
    autoResolution.allowed = false;
    autoResolution.restart();
  }));
  await page.goto(address);
  if (frozen) {
    // The scenes always come from this repository, also when another copy of the game is tested
    for (const f of ["harness.js", "scenarios.js", "../../src/sandbox/scenes.js", "scenes.js"]) await page.addScriptTag({ path: path.join(LIB, f) });
    if (errors.length) { await context.close(); throw new Error("the game did not load cleanly:\n" + errors.join("\n")); }
  }
  return { page, context, errors, close: () => context.close() };
}

// Chooses in the menu of the graphics, as a player does: from the start or the pause screen, and closes it again
async function chooseGraphics(page, option, value) {
  await page.locator("#btn-start-gfx, #btn-pause-gfx").locator("visible=true").click();
  await page.getByRole("radiogroup", { name: option }).getByRole("radio", { name: value, exact: true }).click();
  await page.click("#btn-graphics-done");
}

// Draws one frame and counts its different colours. A blank or broken scene has only a handful, a good one 1000+.
// Reads the pixels in the same task as the drawing, so it does not need preserveDrawingBuffer.
const countColours = (page) => page.evaluate(() => {
  renderScene();
  const gl = engine.gl, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const seen = new Set();
  for (let i = 0; i < px.length; i += 4 * 7) seen.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
  return seen.size;
});

// The way GitHub Pages serves it: over http, below a sub-path. Every wrong relative path becomes a 404.
// headers: extra ones for every file
async function serve(gameFile, headers = {}) {
  const root = path.dirname(gameFile);
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    if (url === "/favicon.ico") { res.writeHead(204).end(); return; }
    let file = path.join(root, path.normalize(url.replace(/^\/Cuxrosa\//, "/")));
    if (url === "/Cuxrosa/") file = gameFile;
    if (!url.startsWith("/Cuxrosa/") || !file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", ...headers });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}/Cuxrosa/`, close: () => server.close() };
}

// Fails with everything that is wrong, one line each. Whoever mends one thing after the other should not have to run a test ten times
function none(wrong, say) {
  if (wrong.length) throw new Error(wrong.map(say).join("\n"));
}

module.exports = { resolveGame, launch, openGame, chooseGraphics, countColours, serve, none };
