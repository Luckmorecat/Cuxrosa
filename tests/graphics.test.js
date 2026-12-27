/* The graphics settings (options:*): that they never touch the rules, that every option changes what it says and nothing else,
   that danger looks the same in all of them, what the browser keeps, the first choice for a device, the menu, and the automatic
   resolution with made-up devices. See src/render/looks.js, src/ui/graphics.js and src/render/auto-resolution.js. */
"use strict";
const assert = require("assert").strict;
const fs = require("fs");
const path = require("path");
const { countColours, chooseGraphics } = require("./lib/game.js");
const { open } = require("./render.test.js");

const PRESETS = ["low", "medium", "high"], KEY = "cuxrosa.gfx";
const small = (more = {}) => ({ frozen: true, context: { viewport: { width: 640, height: 360 } }, ...more });
const FIRST = { graphics: null }; // a browser that keeps nothing. The simulated graphics card gets Low
const golden = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "golden", `${name}.sim.json`), "utf8")).parts.map((p) => [p.name, p.map, p.hash]);
const menu = (page, option, value) => page.getByRole("radiogroup", { name: option }).getByRole("radio", { name: value, exact: true });
const inUse = (page) => page.evaluate(() => ({ quality: engine.quality, ...engine.graphics }));

module.exports = [
  /* ---------- The rules ---------- */
  ...["low", "medium", "changing"].map((kind) => ({
    name: `options:same-rules-${kind}`, slow: true, // the recorded runs of the high setting have to come out, whatever is chosen
    async run(env) {
      let changes = 0;
      for (const name of ["full-run", "main-boss", "foes", "weapons"]) {
        const { page, close } = await env.open(small());
        const [parts, n] = await page.evaluate(([name, kind]) => {
          let n = 0;
          if (kind === "changing") {
            // One option after the other gets another value in the middle of the run, and a picture is drawn with it
            const step = stepGameplay, all = Object.entries(GRAPHICS).flatMap(([id, { values }]) => values.map(([v]) => [id, v]));
            let ticks = 0;
            window.stepGameplay = (dt) => {
              if (++ticks % 197 === 0) { const [id, v] = all[n++ * 5 % all.length]; chooseOption(id, v); renderScene(); }
              step(dt);
            };
          } else __GAME__.setQuality(kind);
          return [__T.runTrace(name).parts.map((p) => [p.name, p.sim.map, p.sim.hash]), n];
        }, [name, kind]);
        const wanted = golden(name), other = parts.filter((part, i) => JSON.stringify(part) !== JSON.stringify(wanted[i])).map(([part]) => part);
        assert(!other.length && parts.length === wanted.length, `${name}: the run is another one than the recorded one, in: ${other.join(", ")}. If trace:${name} fails, too, look there first`);
        changes += n;
        await close();
      }
      if (kind === "changing") { assert(changes > 100, `only ${changes} changes`); return `${changes} changes`; }
    },
  })),

  /* ---------- What an option changes ---------- */
  {
    name: "options:each-changes-its-part",
    async run(env) {
      const { page } = await open(env, small({ smooth: true }));
      const out = await page.evaluate(() => {
        const { high } = QUALITIES, list = [];
        const only = (...kept) => {
          stage("crowd");
          G.player.invuln = 0;
          for (const k of ["props", "pots", "shrines", "chests", "enemies", "gems", "particles", "floats", "slashes", "bolts", "projectiles", "hazards"]) if (!kept.includes(k)) G[k] = [];
          G.weapons = {};
          clearEffects();
          for (const e of G.enemies) Object.assign(e, { elite: false, state: "walk", slowTimer: 0, flash: 0 });
        };
        // Without the hero, who is a figure himself, and without the portal
        const hero = putHero, SCENES = {
          ground: () => { only(); putHero = () => {}; },
          things: () => { only("props", "pots", "chests"); putHero = () => {}; },
          figures: () => { only("enemies"); G.enemies = G.enemies.filter((e) => ["goblin", "archer", "golem"].includes(e.type)).slice(0, 12); putHero = hero; }, // the same whatever is added to the game
          effects: () => { only(); putHero = () => {}; playEffect("explosion", G.player.x, G.player.y + 1, G.player.z, { size: 3 }); passEffects(0.1); },
        };
        let triangles = 0; // of models, in one picture
        const { drawInstances } = engine, draw = renderScene;
        engine.drawInstances = function (mesh, from, count, indices = mesh.count) { triangles += indices / 3 * count; drawInstances.apply(this, arguments); };
        renderScene = () => { triangles = 0; draw(); };
        const where = PORTAL_X, state = () => JSON.stringify([G.player, G.enemies, G.props], (k, v) => k === "def" ? undefined : v);
        PORTAL_X = 5000;
        for (const [scene, prepare] of Object.entries(SCENES)) {
          useGraphics(high.values);
          prepare();
          camPitch = 0.6; camYaw = 0; camDist = 17.5;
          const usual = shot(), overlay = fxCanvas.toDataURL(), rules = state(), look = engine.look;
          const work = () => [engine.drawCalls, engine.stats.instances, triangles], before = work();
          for (const [id, { values }] of Object.entries(GRAPHICS)) for (const [v] of values) {
            if (v === high.values[id]) continue;
            useGraphics({ ...high.values, [id]: v });
            const px = shot(), now = work();
            list.push({
              scene, option: `${id} ${v}`, share: differ(usual, px, 3), draws: now[0] - before[0], instances: now[1] - before[1], triangles: now[2] - before[2],
              look: Object.keys(look).filter((k) => JSON.stringify(look[k]) !== JSON.stringify(engine.look[k])),
              same: overlay === fxCanvas.toDataURL() && rules === state(), quality: engine.quality,
            });
          }
        }
        PORTAL_X = where; putHero = hero;
        return list;
      });
      if (process.env.SHOW) console.log(out.map((x) => `${x.scene.padEnd(8)} ${x.option.padEnd(20)} ${(x.share * 100).toFixed(2)}% draws ${x.draws} instances ${x.instances} triangles ${x.triangles} ${x.look}`).join("\n"));
      // In which scenes the picture changes (g ground, t things, f figures, e effects), and what the renderer is told
      const WANT = {
        "res 1": ["", ["pixelRatio", "mostPixels"]], "res 1.5": ["", ["pixelRatio", "mostPixels"]], // of a screen that has no more pixels
        "aa false": ["gtfe", ["antialias"]], "shade simple": ["gtfe", ["defines"]],
        "outline off": ["tf", ["lines"]], "outline characters": ["t", ["lines"]],
        "shadow characters": ["t", ["shadows"]],
        "fx basic": ["e", ["effects"]], "fx rich": ["e", ["effects"]], "auto false": ["", []],
      };
      assert.deepEqual([...new Set(out.map((x) => x.option))].sort(), Object.keys(WANT).sort(), "an option is not tested");
      for (const { scene, option, share, look, same, quality, draws, instances, triangles } of out) {
        const [scenes, told] = WANT[option], what = `${option}, ${scene}: ${(share * 100).toFixed(2)}% of the picture change`;
        assert.deepEqual(look, told, option);
        if (scenes.includes(scene[0])) assert(share > 0.0005, what); else assert.equal(share, 0, what);
        assert(same, `${option}: changes the texts over the picture, or the run`);
        assert.equal(quality, "custom");
        if (/^outline/.test(option) && share) assert(triangles < 0 && draws <= 0 && instances === 0, what); // body and outline are one call
        if (/^shadow/.test(option) && share) assert(instances < 0, what);
        if (/^(aa|shade|res|auto)/.test(option)) assert.deepEqual([draws, instances], [0, 0], `${option}: draws something else`);
      }
    },
  },
  {
    name: "options:resolution", // the size of the canvas, and nothing but sharpness changes
    async run(env) {
      const sizes = async (width, height, deviceScaleFactor) => {
        const { page, close } = await open(env, small({ context: { viewport: { width, height }, deviceScaleFactor } }));
        const out = await page.evaluate(() => {
          stage("crowd");
          // The average colour of squares of 20 page pixels
          const squares = (px) => {
            const w = engine.canvas.width, h = engine.canvas.height, n = engine.pixelRatio * 20, out = new Float32Array(Math.ceil(w / n) * Math.ceil(h / n) * 3), count = new Uint32Array(out.length / 3);
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
              const k = Math.floor(y / n) * Math.ceil(w / n) + Math.floor(x / n), i = (y * w + x) * 4;
              count[k]++;
              for (let c = 0; c < 3; c++) out[k * 3 + c] += px[i + c];
            }
            return out.map((v, i) => v / count[Math.floor(i / 3)]);
          };
          const seen = {};
          let first = null;
          for (const [v] of [...GRAPHICS.res.values].reverse()) {
            chooseOption("res", v);
            const all = squares(shot());
            first = first || all;
            seen[v] = [engine.canvas.width, engine.canvas.height, fxCanvas.width, all.length === first.length ? all.reduce((most, x, i) => Math.max(most, Math.abs(x - first[i])), 0) : -1];
          }
          return seen;
        });
        await close();
        return Object.fromEntries(Object.entries(out).map(([v, [w, h, text, change]]) => { assert(change >= 0 && change < 25, `${v}: a part of the picture changes by ${change}`); return [v, [w, h, text]]; }));
      };
      assert.deepEqual(await sizes(400, 240, 3), { 1: [400, 240, 600], 1.5: [600, 360, 600], 2: [800, 480, 600] });
      assert.deepEqual(await sizes(400, 240, 1), { 1: [400, 240, 400], 1.5: [400, 240, 400], 2: [400, 240, 400] });
      // Tablets and large windows have a limit for all pixels together
      for (const [v, most, hasTouch] of [[1, 1.4e6], [1, 1e6, true], [1.5, 1.6e6], [2, 2.6e6]]) {
        const { page, close } = await env.open(small({ context: { viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2, ...(hasTouch && { hasTouch, isMobile: true }) } }));
        const [w, h] = await page.evaluate((v) => { chooseOption("res", v); return [engine.canvas.width, engine.canvas.height]; }, v);
        assert(w * h <= most && w * h > most * 0.98 && Math.abs(w / h - 1.6) < 0.01, `${v}: ${w} x ${h}`);
        await close();
      }
    },
  },
  {
    name: "options:danger-looks-the-same", slow: true, // in every combination, on every light, flat ground and slope
    async run(env) {
      const { page } = await open(env, small());
      const out = await page.evaluate(() => {
        const at = (x, z, lift, o) => ({ x, z, y: terrainHeight(x, z) + lift, ...o });
        const flying = { fromPlayer: false, vx: 6, vy: 0, vz: 10, dmg: 0, life: 2 };
        const DANGER = { // the same shapes as in the game
          lane: (x, z) => ["hazards", at(x - 3, z - 7, 0, { kind: "lane", ang: 0.5, len: 14, width: 2.4, life: 0.4, maxLife: 0.72 })],
          meteor: (x, z) => ["hazards", at(x, z, 0, { kind: "meteor", r: 4.5, life: 0.5, maxLife: 1.25 })],
          shockwave: (x, z) => ["hazards", at(x, z, 0, { kind: "shockwave", r: 5, maxR: 24, speed: 14, life: 1.2 })],
          ember: (x, z) => ["projectiles", at(x, z, 1.5, { kind: "ember", r: 0.75, ...flying })],
          arrow: (x, z) => ["projectiles", at(x, z, 1.2, { kind: "arrow", r: 0.4, ...flying })],
        };
        const combine = (ids) => ids.reduce((list, id) => list.flatMap((o) => GRAPHICS[id].values.map(([v]) => ({ ...o, [id]: v }))), [{}]);
        const every = combine(["shade", "outline", "shadow", "fx"]);
        const list = [];
        for (const values of [...Object.values(QUALITIES).map((q) => q.values), ...every.map((o) => ({ ...QUALITIES.high.values, aa: false, ...o }))]) {
          useGraphics(values);
          const name = qualityOf(values) === "custom" ? `${values.shade} ${values.outline} ${values.shadow} ${values.fx}` : qualityOf(values);
          for (const light of ["day", "swarm", "boss"]) for (const [place, [x, z]] of Object.entries({ flat: [0, 0], slope: [24, 10] })) {
            if (name.includes(" ") && (light === "swarm" || place === "slope")) continue; // the presets everywhere, the mixes where it matters
            __T.begin(6);
            Object.assign(G, { props: [], pots: [], chests: [], shrines: [], weapons: {}, finalSwarm: light !== "day", mainBossSummoned: light === "boss", spawnTimer: 1e6 });
            Object.assign(G.player, { x, z: z + 9, y: terrainHeight(x, z + 9) });
            camYaw = 0; camPitch = 0.75; camDist = 17.5;
            const none = shot();
            for (const [kind, make] of Object.entries(DANGER)) {
              const [where, thing] = make(x, z);
              G[where] = [thing];
              const px = shot();
              G[where] = [];
              let covered = 0;
              for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - none[i]) + Math.abs(px[i + 1] - none[i + 1]) + Math.abs(px[i + 2] - none[i + 2]) > 12) covered++;
              list.push({ name, what: `${kind}/${light}/${place}`, covered });
            }
          }
        }
        return list;
      });
      const all = {};
      for (const { name, what, covered } of out) (all[what] = all[what] || []).push([covered, name]);
      let worst = 0;
      for (const [what, list] of Object.entries(all)) {
        list.sort((a, b) => a[0] - b[0]);
        const [least, most] = [list[0], list.at(-1)], share = most[0] / least[0] - 1;
        if (process.env.SHOW) console.log(what.padEnd(24), `${least} to ${most}`, `${(share * 100).toFixed(1)}%`);
        assert(least[0] > 60, `${what}: only ${least[0]} pixels with ${least[1]}`);
        assert(share < 0.05, `${what}: ${least[0]} pixels with ${least[1]}, but ${most[0]} with ${most[1]}`);
        worst = Math.max(worst, share);
      }
      return `${out.length} pictures, at most ${(worst * 100).toFixed(1)}% apart`;
    },
  },
  {
    name: "options:warnings-keep-their-outline", // that of an elite and of a foe that is about to charge, also with outlines off
    async run(env) {
      const { page } = await open(env, small());
      const out = await page.evaluate(() => {
        putHero = () => {}; // he has an outline, too
        const says = { elite: { elite: true }, "wind-up": { state: "windup", windupTime: 0.7, stateTimer: 0.7 }, usual: {} }, list = [];
        for (const outline of GRAPHICS.outline.values.map(([v]) => v)) for (const [name, change] of Object.entries(says)) {
          useGraphics({ ...QUALITIES.low.values, outline });
          __T.begin(3);
          Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
          spawnFoe("golem", 0, -8);
          Object.assign(G.enemies[0], change);
          const on = shot(), width = { ...LINE };
          Object.assign(LINE, { width: 0, least: 0, most: 0 });
          const share = differ(on, shot(), 20);
          Object.assign(LINE, width);
          list.push([outline, name, share > 0.0005]);
        }
        return list;
      });
      for (const [outline, name, there] of out) assert.equal(there, outline !== "off" || name !== "usual", `outlines ${outline}, ${name}: outline ${there}`);
    },
  },

  /* ---------- Changes ---------- */
  {
    name: "options:nothing-piles-up", // programs are kept, canvases and contexts put away, however often something is changed
    async run(env) {
      const { page } = await open(env, small());
      const out = await page.evaluate(() => {
        const made = { programs: 0, buffers: 0, textures: 0 }, proto = WebGLRenderingContext.prototype, contexts = new Set([engine.gl]);
        for (const [name, what] of [["createProgram", "programs"], ["createBuffer", "buffers"], ["createTexture", "textures"]]) {
          const real = proto[name];
          proto[name] = function () { made[what]++; contexts.add(this); return real.call(this); };
        }
        const now = () => ({ ...made }), seen = {};
        stage("crowd");
        const others = Object.entries(GRAPHICS).filter(([id]) => id !== "aa").flatMap(([id, { values }]) => values.map(([v]) => [id, v]));
        const round = () => { for (const [id, v] of others) { chooseOption(id, v); shot(); } };
        round();
        seen.once = now();
        for (let i = 0; i < 12; i++) round();
        seen.often = now();
        const first = shot();
        for (let i = 0; i < 12; i++) { chooseOption("aa", i % 2 === 1); shot(); }
        seen.canvases = document.querySelectorAll("canvas").length;
        seen.contexts = contexts.size;
        seen.alive = [...contexts].filter((gl) => !gl.isContextLost()).length;
        seen.same = differ(first, shot());
        return seen;
      });
      assert.deepEqual(out.often, out.once, "something is made again and again");
      assert.deepEqual([out.contexts, out.alive, out.canvases, out.same], [13, 1, 3, 0]);
    },
  },
  {
    name: "options:refused-context", // the browser gives no other one: the game goes on, the menu says so, and it is not asked all the time
    async run(env) {
      const { page } = await env.open();
      await page.click("#btn-play");
      await page.waitForFunction(() => G.elapsed > 0.1);
      await page.keyboard.press("KeyP");
      await page.evaluate(() => {
        const { getContext } = HTMLCanvasElement.prototype;
        window.asked = 0; window.run = G;
        window.allow = () => { HTMLCanvasElement.prototype.getContext = getContext; };
        HTMLCanvasElement.prototype.getContext = function (type, ...more) { if (/webgl/.test(type)) { asked++; return null; } return getContext.call(this, type, ...more); };
      });
      await page.click("#btn-pause-gfx");
      await menu(page, "Smooth edges", "Off").click();
      assert.match(await page.innerText("#gfx-aa-help"), /cannot change this now/);
      const asked = await page.evaluate(() => asked);
      await menu(page, "Shading", "Simple").click();
      await menu(page, "Outlines", "Off").click();
      assert.deepEqual(await page.evaluate(() => [asked, engine.look.defines.length, engine.smooth, engine.lost]), [asked, 0, true, false]);
      assert(await countColours(page) > 150);
      await page.click("#btn-graphics-done");
      await page.click("#btn-resume");
      await page.waitForFunction((t) => G === run && G.elapsed > t, await page.evaluate(() => G.elapsed + 0.1));
      // What was chosen counts as soon as it can
      await page.keyboard.press("KeyP");
      await page.evaluate(() => allow());
      await page.click("#btn-pause-gfx");
      await menu(page, "Smooth edges", "On").click();
      assert.doesNotMatch(await page.innerText("#gfx-aa-help"), /cannot/);
      await menu(page, "Smooth edges", "Off").click();
      assert.deepEqual(await page.evaluate(() => [engine.smooth, G === run]), [false, true]);
      assert(await countColours(page) > 150);
    },
  },

  {
    name: "options:chosen-while-lost", // in the moment before the browser tells that the graphics are gone
    async run(env) {
      const { page, errors } = await env.open(small({ smooth: true }));
      for (const [id, value] of [["outline", "off"], ["shade", "simple"], ["aa", false]]) {
        const out = await page.evaluate(async ([id, value]) => {
          const usual = engine.graphics[id], away = engine.gl.getExtension("WEBGL_lose_context"), { canvas } = engine;
          const lost = new Promise((done) => canvas.addEventListener("webglcontextlost", done, { once: true }));
          away.loseContext();
          chooseOption(id, value);
          const kept = JSON.parse(localStorage.getItem("cuxrosa.gfx"))[id], label = document.getElementById("btn-gfx").textContent;
          if (engine.canvas === canvas) {
            await lost;
            const back = new Promise((done) => canvas.addEventListener("webglcontextrestored", done, { once: true }));
            setTimeout(() => away.restoreContext(), 0);
            await back;
          }
          return { usual, kept, label, now: engine.graphics[id], lost: engine.lost };
        }, [id, value]);
        assert.notEqual(out.usual, value, id);
        assert.deepEqual([out.kept, out.label, out.now, out.lost], [value, "OWN", value, false], id);
        assert(await countColours(page) > 150, `${id}: no picture`);
      }
      assert.deepEqual(errors, []);
    },
  },

  /* ---------- Storage ---------- */
  {
    name: "options:kept",
    async run(env) {
      const { page } = await env.open(FIRST), kept = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
      const { low, medium } = await page.evaluate(() => Object.fromEntries(Object.entries(QUALITIES).map(([q, { values }]) => [q, values])));
      const values = async () => { const { quality, ...rest } = await inUse(page); return [quality, rest]; };
      await chooseGraphics(page, "Preset", "Medium");
      await chooseGraphics(page, "Shadows", "Figures");
      const own = { ...medium, shadow: "characters" };
      assert.deepEqual(await kept(), { v: 1, preset: "custom", ...own });
      await page.reload();
      assert.deepEqual(await values(), ["custom", own], "the own mix is forgotten");
      // To a preset, and back to the own mix, also after a reload
      await chooseGraphics(page, "Preset", "Low");
      assert.deepEqual(await values(), ["low", low]);
      await page.reload();
      assert.deepEqual(await values(), ["low", low]);
      await chooseGraphics(page, "Preset", "Custom");
      assert.deepEqual(await values(), ["custom", own]);
      // A mix that is the same as a preset is this preset
      await chooseGraphics(page, "Shadows", "All");
      assert.deepEqual(await values(), ["medium", medium]);
    },
  },
  {
    name: "options:old-and-damaged",
    async run(env) {
      const { page } = await env.open(FIRST), OLD = "cuxrosa.settings.v1";
      const { low, medium, high } = await page.evaluate(() => Object.fromEntries(Object.entries(QUALITIES).map(([q, { values }]) => [q, values])));
      const start = async (graphics, old) => {
        await page.evaluate(([entries]) => { localStorage.clear(); for (const [k, v] of entries) if (v !== undefined) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); }, [[[KEY, graphics], [OLD, old]]]);
        await page.reload();
        await page.waitForFunction(() => appMode === "start" && models);
        return inUse(page);
      };
      const mix = { ...medium, outline: "off" };
      const cases = [ // kept, in the old settings, what comes out: a preset, or [own mix]
        [undefined, undefined, "low"], // nothing: what the device can do
        [undefined, { quality: "high", sound: false }, "high"], [undefined, { quality: "low" }, "low"],
        [undefined, { quality: "ultra" }, "low"], [undefined, "{", "low"], [undefined, { quality: ["high"] }, "low"],
        [{ v: 1, preset: "medium" }, { quality: "high" }, "medium"], // the newer one counts
        ["{", { quality: "high" }, "high"], ["null", undefined, "low"], ["7", undefined, "low"], ["[]", undefined, "low"], [`"high"`, undefined, "low"],
        [{ v: 1, preset: "ultra" }, undefined, "low"], [{ v: 1, preset: "constructor" }, undefined, "low"], [{ v: 1, preset: ["high"] }, undefined, "low"],
        [{ v: 1, preset: "custom", ...mix }, undefined, [mix]],
        [{ v: 1, preset: "high", ...mix }, undefined, "high"],
        [{ v: 1, preset: "custom", ...medium }, undefined, "medium"], // the presets have changed since then
        // Damaged options are as in the preset, or as the device needs it
        [{ v: 1, preset: "custom", ...mix, res: 7, aa: "yes", shade: null, fx: "toString", glow: 3 }, undefined, [{ ...low, shadow: "all", outline: "off" }]],
        [{ v: 1, preset: "custom" }, undefined, "low"], [{ v: 1, preset: "custom", res: "2" }, undefined, "low"],
        [{ preset: null, shade: "full" }, undefined, [{ ...low, shade: "full" }]],
        [`{"__proto__":{"preset":"high"}}`, undefined, "low"],
      ];
      for (const [graphics, old, want] of cases) {
        const { quality, ...values } = await start(graphics, old), what = JSON.stringify([graphics, old]);
        assert.equal(quality, Array.isArray(want) ? "custom" : want, what);
        assert.deepEqual(values, Array.isArray(want) ? want[0] : { low, medium, high }[want], what);
      }
      // What was taken over stays, also when the old key goes away. The other settings are left alone
      await start(undefined, { quality: "high", sound: false });
      assert.deepEqual(await page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), [KEY, OLD]), [`{"v":1,"preset":"high"}`, `{"quality":"high","sound":false}`]);
      return `${cases.length} cases`;
    },
  },

  /* ---------- First launch ---------- */
  {
    name: "options:first-launch",
    async run(env) {
      const { page } = await env.open(FIRST);
      const seen = await page.evaluate((KEY) => [engine.quality, localStorage.getItem(KEY)], KEY);
      assert.deepEqual(seen, ["low", null], "software graphics get Low, and that is not kept");
      const out = await page.evaluate(() => {
        const proto = WebGLRenderingContext.prototype, { getContext } = HTMLCanvasElement.prototype;
        const real = { getParameter: proto.getParameter, getExtension: proto.getExtension, getShaderPrecisionFormat: proto.getShaderPrecisionFormat, matchMedia };
        // o: { card, hidden: the browser does not tell it at once, blocked: not at all, touch, memory, cores, size, precision, none: no WebGL }
        window.detect = (o) => {
          const contexts = [], asked = [];
          HTMLCanvasElement.prototype.getContext = function (...args) { const gl = o.none ? null : getContext.apply(this, args); if (gl) contexts.push(gl); return gl; };
          proto.getParameter = function (id) {
            if (id === this.RENDERER) return o.hidden ? "WebKit WebGL" : o.card;
            if (id === 0x9246) return o.card;
            return id === this.MAX_TEXTURE_SIZE ? o.size || 8192 : real.getParameter.call(this, id);
          };
          proto.getExtension = function (id) { asked.push(id); return id === "WEBGL_debug_renderer_info" ? (o.blocked ? null : { UNMASKED_RENDERER_WEBGL: 0x9246 }) : real.getExtension.call(this, id); };
          proto.getShaderPrecisionFormat = function () { if (o.fails) throw new Error("test"); return o.precision === null ? null : { precision: o.precision ?? 23 }; };
          window.matchMedia = (q) => ({ matches: /coarse/.test(q) && Boolean(o.touch) });
          Object.defineProperty(navigator, "deviceMemory", { value: o.memory, configurable: true });
          Object.defineProperty(navigator, "hardwareConcurrency", { value: o.cores, configurable: true });
          let preset;
          try { preset = suitableQuality(); } catch (err) { preset = "error"; }
          Object.assign(proto, { getParameter: real.getParameter, getExtension: real.getExtension, getShaderPrecisionFormat: real.getShaderPrecisionFormat });
          HTMLCanvasElement.prototype.getContext = getContext; window.matchMedia = real.matchMedia;
          return [preset, contexts.length, contexts.filter((gl) => !gl.isContextLost()).length, asked.includes("WEBGL_debug_renderer_info")];
        };
        const phone = { card: "Adreno (TM) 640", hidden: true, touch: true };
        const cases = {
          "computer": [{ card: "ANGLE (NVIDIA GeForce)", hidden: true, cores: 8, memory: 8 }, "high"],
          "computer with Firefox": [{ card: "GeForce GTX 980, or similar" }, "high"],
          "computer without a graphics card": [{ card: "ANGLE (Google, Vulkan (SwiftShader Device (Subzero)))", hidden: true }, "low"],
          "Linux without a driver": [{ card: "llvmpipe (LLVM 15)" }, "low"],
          "Windows without a driver": [{ card: "ANGLE (Microsoft, Microsoft Basic Render Driver)", hidden: true }, "low"],
          "strong phone": [{ ...phone, memory: 8, cores: 8 }, "medium"],
          "phone with little memory": [{ ...phone, memory: 2, cores: 8 }, "low"],
          "phone with 4 cores": [{ ...phone, memory: 4, cores: 4 }, "low"],
          "iPhone": [{ card: "Apple GPU", hidden: true, touch: true, cores: 4 }, "medium"], // Safari does not tell the memory
          "phone, cores unknown": [{ ...phone, memory: 4 }, "medium"],
          "name is blocked": [{ card: "", hidden: true, blocked: true }, "high"],
          "old card": [{ card: "Mali-400 MP", size: 2048 }, "low"],
          "no exact numbers": [{ card: "Mali-400 MP", precision: 0 }, "low"],
          "context lost at once": [{ card: null, precision: null }, "low"],
          "no WebGL": [{ none: true }, "low"],
          "an error": [{ card: "x", fails: true }, "error"],
        };
        return Object.entries(cases).map(([name, [o, want]]) => [name, want, o, ...detect(o)]);
      });
      for (const [name, want, o, got, made, left, asked] of out) {
        assert.equal(got, want, name);
        assert.deepEqual([made, left], [o.none ? 0 : 1, 0], `${name}: a second context stays`);
        if (!o.hidden) assert.equal(asked, false, `${name}: Firefox warns about this extension`);
      }
      // One look at the start, and none for somebody who has chosen
      const count = async (graphics) => {
        const { page, close } = await env.open({ graphics });
        await page.addInitScript(() => {
          const { getContext } = HTMLCanvasElement.prototype;
          window.contexts = [];
          HTMLCanvasElement.prototype.getContext = function (...args) { const c = getContext.apply(this, args); if (/webgl/.test(args[0])) contexts.push(c); return c; };
        });
        await page.reload();
        await page.waitForFunction(() => models);
        const n = await page.evaluate(() => [contexts.length, contexts.filter((gl) => !gl.isContextLost()).length]);
        await close();
        return n;
      };
      assert.deepEqual(await count(null), [2, 1]);
      assert.deepEqual(await count("medium"), [1, 1]);
      return `${out.length} devices`;
    },
  },

  /* ---------- Menu ---------- */
  ...Object.entries({ "320x568": 2, "390x844": 3, "844x390": 3, "1280x720": 1 }).map(([size, deviceScaleFactor]) => ({
    name: "options:menu-" + size,
    async run(env) {
      const [width, height] = size.split("x").map(Number), phone = deviceScaleFactor > 1;
      const { page } = await env.open({ context: { viewport: { width, height }, deviceScaleFactor, isMobile: phone, hasTouch: phone } });
      const press = (what) => phone ? what.tap() : what.click();
      const look = async (opener) => {
        await press(page.locator(opener));
        const found = await page.evaluate(() => {
          const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
          const panel = document.getElementById("graphics-panel"), list = document.getElementById("graphics-list"), all = [...panel.querySelectorAll("*")];
          const picks = [...list.querySelectorAll("label")].map((el) => el.getBoundingClientRect());
          renderScene();
          // The middle of the hero, where he is seen on the screen
          const p = projectToScreen(G.player.x, G.player.y + 1, G.player.z, engine.vp, innerWidth, innerHeight), at = box(engine.canvas);
          return {
            panel: box(panel), done: box(document.getElementById("btn-graphics-done")),
            wide: all.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline").map((el) => el.id || el.className),
            outside: all.filter((el) => { const r = el.getBoundingClientRect(), b = panel.getBoundingClientRect(); return r.width && (r.left < b.left - 0.5 || r.right > b.right + 0.5); }).length,
            low: Math.min(...picks.map((r) => r.height)), narrow: Math.min(...picks.map((r) => r.width)),
            size: document.getElementById("gfx-res-help").textContent.includes(` ${engine.canvas.width} × ${engine.canvas.height}`), tip: !document.getElementById("graphics-tip").hidden,
            hero: [p.x + at[0], p.y + at[1]], rows: list.querySelectorAll("[role=radiogroup]").length,
            others: ["hud", "screen-start", "screen-pause", "btn-interact"].filter((id) => getComputedStyle(document.getElementById(id)).display !== "none"),
          };
        });
        const [left, top, right, bottom] = found.panel, upright = height > width;
        assert(left >= 0 && top >= 0 && right <= width && bottom <= height, `the panel is outside: ${found.panel}`);
        assert.deepEqual([found.wide, found.outside, found.others, found.rows], [[], 0, [], 8]);
        assert.deepEqual([found.size, found.tip], [true, opener === "#btn-start-gfx"], "the size of the canvas, and the hint to try it in a run");
        assert(found.done[2] <= right && found.done[3] - found.done[1] >= 44, `the button to close it: ${found.done}`);
        assert(found.low >= (phone ? 44 : 32) && found.narrow >= 44, `too small to tap: ${found.narrow} x ${found.low}`);
        assert(upright ? top > height * 0.35 : left > width * 0.4, "no room is left for the picture");
        if (opener === "#btn-pause-gfx") assert(found.hero[0] > 20 && found.hero[1] > 20 && (upright ? found.hero[1] < top - 30 : found.hero[0] < left - 30), `the hero is covered: ${found.hero}`);
      };
      await look("#btn-start-gfx");
      // With text twice as large nothing is cut off
      const cut = await page.evaluate(() => {
        const panel = document.getElementById("graphics-panel"), all = [...panel.querySelectorAll("*")], sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
        all.forEach((el, i) => { el.style.fontSize = sizes[i] * 2 + "px"; });
        const right = panel.getBoundingClientRect().right;
        const found = all.filter((el) => el.getBoundingClientRect().width && (el.getBoundingClientRect().right > right + 0.5 || (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline")));
        all.forEach((el) => { el.style.fontSize = ""; });
        return found.map((el) => el.id || el.className || el.textContent);
      });
      assert.deepEqual(cut, [], "cut off with large text");
      // The size in the text follows the window
      for (const wide of [width - 24, width]) {
        await page.setViewportSize({ width: wide, height });
        await page.waitForFunction((wide) => innerWidth === wide && document.getElementById("gfx-res-help").textContent.includes(` ${engine.canvas.width} × ${engine.canvas.height}`), wide);
      }
      await press(page.locator("#btn-graphics-done"));
      await press(page.locator("#btn-play"));
      await page.waitForFunction(() => G.elapsed > 0.1);
      await press(page.locator("#btn-pause"));
      await page.evaluate(() => { window.run = G; });
      await look("#btn-pause-gfx");
      // The last option can be reached and changes the picture at once
      for (const [option, value, key, want] of [["Effects", "Basic", "fx", "basic"], ["Resolution", "1×", "res", 1], ["Automatic resolution", "Off", "auto", false]]) {
        await press(menu(page, option, value));
        assert.equal((await inUse(page))[key], want);
        assert(await menu(page, option, value).isChecked());
      }
      assert(await menu(page, "Preset", "Custom").isChecked());
      await press(page.locator("#btn-graphics-done"));
      assert.deepEqual(await page.evaluate(() => [appMode, G === run, engine.quality]), ["pause", true, "custom"]);
      await press(page.locator("#btn-resume"));
      // The button in the game goes through the presets, and back to the own mix
      const seen = [];
      for (let i = 0; i < 4; i++) { await press(page.locator("#btn-gfx")); seen.push(await page.innerText("#btn-gfx")); }
      assert.deepEqual(seen, ["LOW", "MED", "HIGH", "OWN"]);
      const button = await page.locator("#btn-gfx").boundingBox();
      if (phone) assert(button.width >= (width < 340 ? 34 : 40) && button.height >= 36, JSON.stringify(button)); // see smoke:hud-buttons-have-room
      assert.equal(await page.evaluate(() => G === run && appMode), "play");
    },
  })),
  {
    name: "options:menu-keyboard", // and what a screen reader is told
    async run(env) {
      const { page } = await env.open();
      const { keyboard } = page, focus = () => page.evaluate(() => { const el = document.activeElement; return [el.id || el.name, el.checked ? el.nextElementSibling.textContent : ""]; });
      await page.focus("#btn-play");
      await keyboard.press("Enter");
      await page.waitForFunction(() => G.elapsed > 0.1);
      await keyboard.press("Escape");
      await page.focus("#btn-pause-gfx");
      await keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "GRAPHICS" });
      assert(await dialog.isVisible());
      assert(await menu(page, "Preset", "Custom").isDisabled(), "there is no own mix yet");
      assert.deepEqual(await focus(), ["gfx-preset", "High"], "the focus is not in the menu");
      const t = await page.evaluate(() => G.elapsed);
      // Arrows choose, and the letters of the game do nothing here
      await keyboard.press("ArrowLeft");
      assert.deepEqual([(await inUse(page)).quality, await focus()], ["medium", ["gfx-preset", "Medium"]]);
      assert.match(await page.locator("#gfx-preset").getByRole("status").innerText(), /phones and tablets/);
      for (const key of ["KeyW", "Space", "KeyC", "Digit1"]) await keyboard.press(key);
      assert.deepEqual(await page.evaluate(() => [appMode, G.elapsed, Object.values(keys).some(Boolean)]), ["pause", t, false]);
      // Tab goes from option to option and never to something behind the menu
      const names = [];
      for (let i = 0; i < 8; i++) { await keyboard.press("Tab"); names.push((await focus())[0]); }
      assert.deepEqual(names.slice(0, 7), ["res", "fx", "aa", "shade", "outline", "shadow", "auto"].map((id) => "gfx-" + id));
      assert(!await page.evaluate(() => { const el = document.activeElement; return el !== document.body && !el.closest("#screen-graphics"); }), names[7]);
      await page.locator("#gfx-outline input:checked").focus();
      await keyboard.press("ArrowRight");
      assert.deepEqual([(await inUse(page)).quality, (await inUse(page)).outline], ["custom", "all"]);
      assert(await page.evaluate(() => getComputedStyle(document.activeElement.nextElementSibling).outlineStyle) !== "none", "nobody sees where the focus is");
      // Every option has a name, a line that explains it, and one button that is on
      const rows = await page.evaluate(() => [...document.querySelectorAll("#graphics-list [role=radiogroup]")].map((row) => [
        document.getElementById(row.getAttribute("aria-labelledby")).textContent, document.getElementById(row.getAttribute("aria-describedby")).textContent.trim().length > 10,
        row.querySelectorAll("input:checked").length]));
      for (const [name, explained, on] of rows) assert.deepEqual([explained, on], [true, 1], name);
      // Both keys close it, the focus goes back, and the game still waits
      for (const key of ["Escape", "KeyP"]) {
        await keyboard.press(key);
        assert(!await dialog.isVisible());
        assert.deepEqual([(await focus())[0], await page.evaluate(() => appMode)], ["btn-pause-gfx", "pause"], key);
        await keyboard.press("Enter");
      }
      await keyboard.press("Escape");
      await keyboard.press("Escape");
      await page.waitForFunction((t) => appMode === "play" && G.elapsed > t, t);
    },
  },

  {
    name: "options:menu-full-screen",
    async run(env) {
      const { page } = await env.open();
      const { keyboard } = page;
      const full = (on) => page.waitForFunction((x) => Boolean(document.fullscreenElement) === x && $("btn-pause-full").textContent.endsWith(x ? "On" : "Off"), on, { timeout: 5000 });
      const state = () => page.evaluate(() => [graphicsMenuIsOpen(), appMode, document.activeElement.name || document.activeElement.id]);
      await page.click("#btn-play");
      await page.waitForFunction(() => G.elapsed > 0.1);
      await keyboard.press("Escape");
      await page.click("#btn-pause-gfx");
      // The key works here, too, and the menu stays with its focus
      for (const on of [true, false, true]) { await keyboard.press("KeyF"); await full(on); assert.deepEqual(await state(), [true, "pause", "gfx-preset"]); }
      await keyboard.press("ArrowLeft");
      assert.equal((await inUse(page)).quality, "medium");
      // Where the browser gives Esc to the page, it closes the menu and nothing else
      await keyboard.press("Escape");
      assert.deepEqual(await state(), [false, "pause", "btn-pause-gfx"]);
      await full(true);
      // Mostly it keeps the key for itself and only leaves full screen
      await keyboard.press("Enter");
      await page.evaluate(() => document.exitFullscreen());
      await full(false);
      assert.deepEqual(await state(), [true, "pause", "gfx-preset"]);
      await keyboard.press("Escape");
      assert.deepEqual(await state(), [false, "pause", "btn-pause-gfx"]);
    },
  },

  /* ---------- Automatic resolution ---------- */
  {
    name: "options:auto-devices", // with made-up devices and a made-up clock
    async run(env) {
      const { page } = await env.open();
      const out = await page.evaluate(() => {
        /* Plays `minutes` on a device and returns what happened. d: { hz: of the display, cpu, gpu: ms per picture with all pixels,
           fixed: ms of the graphics card that do not depend on the pixels, sync: pictures wait for the display, extra(t): ms on
           top, load(t): of the graphics card, playing(t), run: ms until the next run starts } */
        window.simulate = (d, minutes = 10) => {
          const changes = [], auto = new AutoResolution((scale) => changes.push([Math.round(t / 1000), Number(scale.toFixed(3))]));
          let t = 0, ms = 0, late = 0, n = 0, chance = d.seed || 1;
          const random = () => (chance = chance * 16807 % 2147483647) / 2147483647;
          auto.restart(true);
          while (t < minutes * 60000) {
            const work = Math.max(d.cpu || 3, (d.fixed || 0) + (d.gpu || 3) * (d.load ? d.load(t) : 1) * auto.scale ** 2) * (1 + (d.noise || 0) * (random() - 0.5));
            ms = Math.max(work, 1000 / (d.hz || 60));
            if (d.sync) ms = Math.ceil(ms * (d.hz || 60) / 1000 - 0.02) * 1000 / (d.hz || 60);
            if (d.extra) ms += d.extra(t, n);
            if (d.run && Math.floor((t + ms) / d.run) > Math.floor(t / d.run)) auto.startRun();
            t += ms; n++;
            auto.next(ms, d.playing ? d.playing(t) : true);
            if (t > minutes * 60000 - 20000) late = Math.max(late, ms);
          }
          return { changes, scale: Number(auto.scale.toFixed(3)), over: auto.state === "useless", late: Math.round(late) };
        };
        const minute = 60000;
        return {
          good: simulate({}), "120 Hz": simulate({ hz: 120 }), "120 Hz, every second picture": simulate({ hz: 120, gpu: 12, sync: true }), "240 Hz": simulate({ hz: 240 }),
          slow: simulate({ gpu: 28 }), "slow, in steps": simulate({ gpu: 28, sync: true }), "a little slow, in steps": simulate({ gpu: 19, sync: true }), "90 Hz, slow": simulate({ hz: 90, gpu: 40, sync: true }),
          "very slow": simulate({ gpu: 150 }), "hopeless": simulate({ gpu: 400, cpu: 130 }),
          "30 Hz": simulate({ hz: 30 }), "30 Hz later": simulate({ extra: (t) => t > 3 * minute ? 1000 / 60 : 0 }), processor: simulate({ cpu: 40, gpu: 5 }),
          hitches: simulate({ extra: (t, n) => n % 180 === 0 ? 400 : n % 97 === 0 ? 70 : 0 }),
          background: simulate({ extra: (t, n) => n % 600 === 599 ? 30000 : 0 }, 60),
          "background while paused": simulate({ gpu: 30, playing: () => false }),
          "slow after each choice of a card": simulate({ playing: (t) => t % 9000 > 1500, extra: (t) => t % 9000 > 1500 && t % 9000 < 3300 ? 50 : 0 }),
          "every third picture late": simulate({ extra: (t, n) => n % 3 ? 0 : 1000 / 60 }, 1),
          "hot phone": simulate({ gpu: 12, sync: true, load: (t) => t > 2 * minute ? 2 : 1 }),
          "up and down": simulate({ gpu: 13, load: (t) => Math.floor(t / 45000) % 2 ? 2.2 : 1 }, 60),
          "not only pixels": simulate({ gpu: 22, fixed: 8, sync: true }), "hot for three minutes": simulate({ gpu: 13, sync: true, load: (t) => t < 3 * minute ? 2 : 1 }),
          "slow once after going up": simulate({ gpu: 13, sync: true, load: (t) => t < 25000 || (t > 85000 && t < 90000) ? 2 : 1 }), "50 Hz, hot": simulate({ hz: 50, gpu: 14, sync: true, load: (t) => t < minute ? 2 : 1 }),
          "a new run": simulate({ gpu: 13, sync: true, run: 2.5 * minute, load: (t) => t < 25000 || (t > 85000 && t < 100000) ? 2 : 1 }, 4),
          "the battery is full again": simulate({ gpu: 28, sync: true, extra: (t) => t < minute ? 1000 / 60 : 0 }),
        };
      });
      if (process.env.SHOW) for (const [name, x] of Object.entries(out)) console.log(name.padEnd(30), JSON.stringify(x));
      const never = ["good", "120 Hz", "120 Hz, every second picture", "240 Hz", "hitches", "background", "background while paused", "slow after each choice of a card"];
      for (const name of never) assert.deepEqual([out[name].changes, out[name].scale], [[], 1], name);
      // It helps where the graphics card is the limit, and stays at a size
      for (const name of ["slow", "slow, in steps", "a little slow, in steps", "hot phone"]) {
        const { scale, late, changes, over } = out[name];
        assert(scale < 1 && scale >= 0.6 && late <= 23 && !over && changes.length <= 6, `${name}: ${JSON.stringify(out[name])}`);
      }
      // 40 ms become 22, two pictures of the display. The next steps do not reach the 11 ms that would be one, so they are taken back
      assert.deepEqual([out["90 Hz, slow"].scale, out["90 Hz, slow"].over, out["90 Hz, slow"].late], [0.722, true, 22]);
      assert(out.slow.changes[0][0] <= 6, `it takes ${out.slow.changes[0][0]} s to react`);
      assert.deepEqual([out["very slow"].scale, out["very slow"].over], [0.6, false]);
      assert.equal(out["every third picture late"].scale < 1 || out["every third picture late"].over, true, "a third of the pictures is late, and nothing happens");
      // Only the smallest size gets to 60 pictures there, two steps bring nothing
      assert.deepEqual([out["not only pixels"].scale, out["not only pixels"].late], [0.6, 17]);
      // It gives up where fewer pixels do not help: down to the smallest size, and back to the sharp picture. It tries that once more soon, and then minutes later
      for (const name of ["30 Hz", "30 Hz later", "processor"]) {
        const { scale, over, changes } = out[name];
        assert.deepEqual([scale, over, changes.length], [1, true, 8], `${name}: ${JSON.stringify(out[name])}`);
        assert(changes[6][0] - changes[5][0] >= 240 && changes[4][0] - changes[3][0] >= 45 && changes[3][0] - changes[0][0] <= 15, `${name}: ${JSON.stringify(changes)}`);
      }
      // What went wrong once is tried again, but not at once: the picture does not stay unsharp for the whole evening
      for (const name of ["hot for three minutes", "slow once after going up", "50 Hz, hot", "a new run"]) assert.equal(out[name].scale, 1, `${name}: ${JSON.stringify(out[name])}`);
      assert(out["slow once after going up"].changes.some(([t]) => t > 300), "it tries again too early");
      assert(out["the battery is full again"].scale < 1 && out["the battery is full again"].late <= 17, JSON.stringify(out["the battery is full again"]));
      assert(out["up and down"].changes.length <= 10, `it goes up and down: ${JSON.stringify(out["up and down"])}`);

      // A swarm that grows while it tries: it never gives up where the smallest size would be a third faster
      const wrong = await page.evaluate(() => {
        const bad = [];
        for (const fixed of [0, 4, 8]) for (const secs of [10, 20, 40]) for (const sync of [true, false]) for (let gpu = 18; gpu <= 34; gpu += 2) for (const rise of [1.2, 1.5, 2]) {
          const d = { fixed, gpu: gpu - fixed, sync, noise: sync ? 0 : 0.1, load: (t) => 1 + (gpu * (rise - 1)) / (gpu - fixed) * Math.min(1, Math.max(0, (t - 20000) / secs / 1000)) };
          const r = simulate(d, 3), ms = (scale) => { const work = Math.max(1000 / 60, fixed + (gpu * rise - fixed) * scale ** 2); return sync ? Math.ceil(work * 0.06 - 0.02) / 0.06 : work; };
          if (r.over && ms(0.6) < ms(r.scale) * 0.7) bad.push({ fixed, secs, sync, gpu, rise, changes: r.changes });
        }
        return bad;
      });
      assert.equal(wrong.length, 0, `gives up ${wrong.length} times, for example ${JSON.stringify(wrong[0])}`);

      // Any device, with noise and a load that changes: three attempts in half an hour at most, each a few steps up and down again
      const most = await page.evaluate(() => {
        let worst = { changes: [] }, chance = 77;
        const random = (from, to) => from + (chance = chance * 16807 % 2147483647) / 2147483647 * (to - from);
        for (let i = 0; i < 150; i++) {
          const period = random(5000, 90000), strength = random(1, 3);
          const d = { hz: [30, 60, 90, 120][i % 4], cpu: random(2, 25), gpu: random(3, 45), sync: i % 3 > 0, noise: random(0, 0.8), seed: i + 1, load: (t) => Math.floor(t / period) % 2 ? strength : 1 };
          const r = simulate(d, 30);
          if (r.scale < 0.6 || r.scale > 1 || r.changes.some(([, s]) => s < 0.6 || s > 1)) throw new Error("out of range: " + JSON.stringify(r));
          if (r.changes.length > worst.changes.length) worst = { ...r, d };
        }
        return worst;
      });
      assert(most.changes.length <= 20, `no end: ${JSON.stringify(most)}`);
      return `at most ${most.changes.length} changes in half an hour`;
    },
  },
  {
    name: "options:auto-in-the-game", slow: true, // the canvas gets smaller, the run does not notice
    async run(env) {
      const { page } = await env.open(small({ auto: true, context: { viewport: { width: 400, height: 240 }, deviceScaleFactor: 2 } }));
      const play = (auto) => page.evaluate((auto) => {
        useGraphics({ ...QUALITIES.high.values, auto });
        __T.begin(9); __T.pump(0);
        const run = G, sizes = [];
        let pictures = 0;
        inputState.joyX = 0.6; inputState.joyY = -0.4;
        for (let i = 0; i < 700; i++) {
          G.player.hp = 100;
          if (appMode === "upgrade") pickUpgrade(0, true); else pictures++;
          // A phone whose graphics card needs 30 ms for all pixels. Without the automatic it gets the same times: only the canvas may differ
          __T.pump(1000 / 60 * (i < 260 ? 2 : i < 520 ? 1.5 : 1));
          if (sizes.at(-1) !== engine.canvas.width) sizes.push(engine.canvas.width);
        }
        const { player: p } = G;
        return { state: JSON.stringify([G === run, appMode, pictures, G.elapsed, p.x, p.y, p.z, G.kills, G.enemies.map((e) => [e.x, e.z, e.hp]), __T.simDraws]), sizes, ratio: engine.pixelRatio, text: fxCanvas.width };
      }, auto);
      const off = await play(false), on = await play(true);
      assert.equal(on.state, off.state, "the run is another one");
      assert.deepEqual(off.sizes, [800]);
      assert(on.sizes.length >= 2 && on.sizes[1] === 680, `the canvas: ${on.sizes}`);
      assert.equal(on.text, off.text, "the texts change, too");
      // Every new run may try again what was given up
      assert.equal(await page.evaluate(() => { const { startRun: real } = autoResolution; let n = 0; autoResolution.startRun = function () { n++; return real.call(this); }; restartRun(); autoResolution.startRun = real; return n; }), 1, "a new run does not tell it to the automatic resolution");
      // A pause and other settings keep the size, another resolution starts again
      const after = await page.evaluate(() => {
        engine.setScale(1); autoResolution.scale = 1; autoResolution.restart(true); autoResolution.change(0.85);
        const list = [engine.canvas.width];
        setModeUI("pause"); for (let i = 0; i < 200; i++) __T.pump(40);
        list.push(engine.canvas.width);
        chooseOption("shadow", "characters"); list.push(engine.canvas.width);
        chooseOption("aa", false); list.push(engine.canvas.width);
        engine.resize(); list.push(engine.canvas.width);
        chooseOption("res", 1.5); list.push(engine.canvas.width);
        autoResolution.change(0.85); chooseOption("auto", false); list.push(engine.canvas.width);
        return list;
      });
      assert.deepEqual(after, [680, 680, 680, 680, 680, 600, 600]);
    },
  },
];
