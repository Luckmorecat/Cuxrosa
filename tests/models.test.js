/* The models (models:*): closed, cheap, easy to tell from each other and from the ground, and their poses can be read from far
   away. Everything is measured, for each hero, foe and boss that there is, so a new one is checked as soon as it is defined.
   SHOW=1 prints the numbers. */
"use strict";
const assert = require("assert");
const { none } = require("./lib/game.js");

// Adds tools to the page that look at models without the graphics card
async function open(env) {
  const game = await env.open({ frozen: true, context: { viewport: { width: 640, height: 360 } } });
  await game.page.evaluate(() => {
    const cache = {};
    const made = (name) => cache[name] || (cache[name] = ((baked) => ({ baked, rig: buildModel(name, MODEL_BUILDERS[name].model, baked) }))([]));
    window.stand = (state = {}) => ({ ...STANDING, memory: {}, ...state });
    // The corners of all triangles of a model in a pose, 9 numbers each. size: how large it is drawn
    window.cornersOf = (name, state, size = 1) => {
      const { rig, baked } = made(name), out = [];
      out.painted = []; // is that triangle an eye or something else that lies on a surface? One may see its edge from behind
      runPose(rig, stand(state));
      place(0, 0, 0, 0, 0, 0, size);
      arrange(rig);
      for (const { mesh, drawn: r, hidden } of rig.parts) {
        if (hidden) continue;
        const f = new Float32Array(baked[mesh].vertices);
        for (let i = 0; i < baked[mesh].indices.length; i += 3) out.painted.push(i >= baked[mesh].lined);
        for (const i of baked[mesh].indices) { const x = f[i * 6], y = f[i * 6 + 1], z = f[i * 6 + 2]; for (const k of [0, 4, 8]) out.push(r[k] * x + r[k + 1] * y + r[k + 2] * z + r[k + 3]); }
      }
      return out;
    };
    /* Draws them from far away into size x size pixels: 0 nothing, 1 the front of a triangle, 2 the back of one. area: [middle x,
       middle y, half the width] of what is seen, without it the model fills the picture */
    window.picture = (corners, yaw, pitch, size, area) => {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), flat = [];
      for (let i = 0; i < corners.length; i += 3) {
        const x = corners[i] * cy - corners[i + 2] * sy, z = corners[i] * sy + corners[i + 2] * cy, y = corners[i + 1];
        flat.push(x, y * cp - z * sp, y * sp + z * cp);
      }
      if (!area) {
        const xs = flat.filter((_, i) => i % 3 === 0), ys = flat.filter((_, i) => i % 3 === 1), low = (l) => l.reduce((a, b) => Math.min(a, b)), high = (l) => l.reduce((a, b) => Math.max(a, b));
        area = [(low(xs) + high(xs)) / 2, (low(ys) + high(ys)) / 2, Math.max(high(xs) - low(xs), high(ys) - low(ys)) * 0.51];
      }
      const px = new Uint8Array(size * size), depth = new Float32Array(size * size).fill(-Infinity), scale = size / 2 / area[2];
      for (let i = 0; i < flat.length; i += 9) {
        const [ax, ay, az, bx, by, bz, cx, cy2, cz] = flat.slice(i, i + 9).map((v, k) => k % 3 === 0 ? (v - area[0]) * scale + size / 2 : k % 3 === 1 ? (v - area[1]) * scale + size / 2 : v);
        const whole = (bx - ax) * (cy2 - ay) - (by - ay) * (cx - ax);
        if (Math.abs(whole) < 1e-6 || (whole < 0 && corners.painted && corners.painted[i / 9])) continue;
        for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy2) - 0.5)); y < size && y + 0.5 <= Math.max(ay, by, cy2); y++) {
          for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)); x < size && x + 0.5 <= Math.max(ax, bx, cx); x++) {
            const v = ((x + 0.5 - ax) * (cy2 - ay) - (y + 0.5 - ay) * (cx - ax)) / whole, w = ((bx - ax) * (y + 0.5 - ay) - (by - ay) * (x + 0.5 - ax)) / whole;
            if (v < 0 || w < 0 || v + w > 1) continue;
            const d = az + v * (bz - az) + w * (cz - az), at = y * size + x;
            if (d > depth[at]) { depth[at] = d; px[at] = whole > 0 ? 1 : 2; }
          }
        }
      }
      return px;
    };
    // How much two silhouettes have in common: 1 all, 0 nothing
    window.alike = (a, b) => { let both = 0, one = 0; for (let i = 0; i < a.length; i++) { if (a[i] && b[i]) both++; if (a[i] || b[i]) one++; } return both / one; };
    window.fighters = () => [...Object.values(HEROES), ...Object.values(FOE_DEFS), ...Object.values(BOSS_DEFS)].filter((def, i, all) => all.findIndex((d) => d.mesh === def.mesh) === i);
  });
  return game;
}
const show = (rows) => { if (process.env.SHOW) console.log(rows.map((row) => "        " + (Array.isArray(row) ? row.map((v) => typeof v === "number" ? +v.toFixed(3) : v).join("  ") : row)).join("\n")); };

module.exports = [
  {
    name: "models:limits",
    async run(env) {
      const { page } = await open(env);
      // The limits are in MODEL_LIMITS in definitions.js. Above them each picture takes too much time
      const rows = await page.evaluate(() => Object.keys(MODEL_BUILDERS).map((name) => [name, models[name].tris, models[name].parts.length, tooMuchOf(models[name])]));
      show(rows);
      // Eyes and paint are not drawn a second time for the outline
      const twice = await page.evaluate(() => fighters().map((def) => [def.id, models[def.mesh].parts.reduce((sum, { mesh }) => sum + mesh.lined, 0) / models[def.mesh].parts.reduce((sum, { mesh }) => sum + mesh.count, 0)]));
      for (const [id, share] of twice) assert(share > 0.5 && (share < 0.98 || share === 1), `${id}: ${(share * 100).toFixed(0)}% of the triangles have an outline`); // all: it has no eyes and no paint
      assert(twice.filter(([, share]) => share < 0.98).length > 6, "eyes and paint have an outline");
      for (const [,,, much] of rows) assert(!much, much);
      const wrong = await page.evaluate(() => {
        const rig = (kind, tris, parts, shapes, name = "x") => tooMuchOf({ name, def: Object.values(kind)[0], tris, parts: Array.from({ length: parts }, (_, i) => ({ mesh: Math.min(i, shapes - 1) })) });
        return [rig(FOE_DEFS, 700, 10, 8), rig(FOE_DEFS, 701, 1, 1), rig(HEROES, 1090, 11, 8), rig(PROPS, 301, 9, 9), rig([{}], 720, 1, 1, "bossPortal")];
      });
      assert.deepEqual(wrong, ["", 'the model "x" has 701 triangles, but a foe may have 700', 'the model "x" has 11 parts, but 10 is the most', 'the model "x" has 301 triangles, but a prop may have 300, and 9 different shapes of parts, but 8 is the most', ""]);
      return `${rows.length} models`;
    },
  },
  {
    name: "models:closed", // nowhere does one look into a model and see the back of a triangle: it would be a hole
    async run(env) {
      const { page } = await open(env);
      const rows = await page.evaluate(() => {
        const out = [];
        for (const name in MODEL_BUILDERS) {
          const alive = fighters().some((def) => def.mesh === name);
          const states = { standing: {}, ...(alive && { striking: { attack: 0.5 }, "winding up": { windup: 0.6 }, hurt: { hurt: 1 } }), ...(MODEL_BUILDERS[name].model.pose && !alive && { open: { open: 0.5 }, used: { used: true } }) };
          let worst = [0, ""];
          for (const [what, state] of Object.entries(states)) {
            const corners = cornersOf(name, state);
            for (let i = 0; i < 8; i++) for (const pitch of [0, 0.44, 1.2]) {
              const px = picture(corners, i * Math.PI / 4 + 0.1, pitch, 90);
              let all = 0, back = 0;
              for (const v of px) { if (v) all++; if (v === 2) back++; }
              if (back / all > worst[0]) worst = [back / all, `${what}, seen from ${i * 45} degrees and ${pitch} above`];
            }
          }
          out.push([name, ...worst]);
        }
        return out;
      });
      show(rows);
      for (const [name, share, where] of rows) assert(share < 0.004, `${name}: ${(share * 100).toFixed(1)}% of it is the back of triangles (${where}). Is a tube or a turned shape open there?`);
    },
  },
  {
    name: "models:silhouettes", // black and 48 pixels high, everybody can still be told from everybody else
    async run(env) {
      const { page } = await open(env);
      const rows = await page.evaluate(() => {
        const all = fighters(), out = [];
        const views = (def) => [0.5, 1.6, 2.7].map((yaw) => picture(cornersOf(def.mesh, { speed: 1, phase: 1 }), yaw, 0.44, 48));
        const seen = all.map(views);
        for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) out.push([all[j].mesh, all[i].mesh, seen[i].reduce((sum, px, k) => sum + alike(px, seen[j][k]), 0) / seen[i].length]);
        return out;
      });
      show(rows);
      for (const [a, b, share] of rows) assert(share < 0.72, `${a} and ${b} look the same from far away: they share ${(share * 100).toFixed(0)}% of their shape, 72% is too much`);
    },
  },
  {
    name: "models:bars-and-crowns", // health bars, crowns and numbers are just above the head, however a foe moves
    async run(env) {
      const { page } = await open(env);
      const rows = await page.evaluate(() => {
        const out = [], top = (name, state, size) => { const c = cornersOf(name, state, size); let y = -Infinity; for (let i = 1; i < c.length; i += 3) y = Math.max(y, c[i]); return y; };
        __T.begin(2);
        for (const def of [...Object.values(FOE_DEFS), ...Object.values(BOSS_DEFS)]) for (const elite of BOSS_DEFS[def.id] ? [false] : [false, true]) {
          G.enemies = [];
          const e = BOSS_DEFS[def.id] ? addBoss(def, 3, 3, { phase: 1, shielded: false, stunTimer: 0 }) : (spawnFoe(def.id, 3, 3, elite), G.enemies[0]);
          let walking = 0;
          for (let i = 0; i < 12; i++) walking += top(def.mesh, { speed: 1, phase: i, time: i * 0.7 }, e.scale) / 12;
          out.push([def.id + (elite ? ", elite" : ""), e.hTop, top(def.mesh, {}, e.scale), walking]);
        }
        const crown = cornersOf("crown", {}).filter((_, i) => i % 3 === 1);
        return { out, crown: [CROWN_AT - 0.06 + Math.min(...crown), CROWN_AT + 0.06 + Math.max(...crown)], bars: [ABOVE_HEAD, ABOVE_CROWN] };
      });
      show(rows.out);
      for (const [name, says, stands, walks] of rows.out) {
        assert(Math.abs(says - stands) < 0.15, `${name} is ${stands.toFixed(2)} m high, but its health bar is there for ${says.toFixed(2)} m`);
        assert(Math.abs(says - walks) < 0.4, `${name} is ${walks.toFixed(2)} m high while it walks, but its health bar is there for ${says.toFixed(2)} m`);
      }
      const { crown, bars } = rows;
      assert(crown[0] > 0.05 && crown[0] < 0.6 && bars[0] > 0.1 && bars[0] < 0.6 && bars[1] > crown[1], JSON.stringify([crown, bars]));
    },
  },
  {
    name: "models:wind-ups", // who is about to attack stands there in another way, so that it does not take colours to see it
    async run(env) {
      const { page } = await open(env);
      const rows = await page.evaluate(() => {
        const out = [], next = (atkStep) => ({ e: { atkStep } });
        // Seen from the front by somebody 17 metres away, with the size and place that the model has when it walks
        const compare = (name, what, state) => {
          const { mesh, scale = 1 } = fighters().find((def) => def.id === name), high = models[mesh].top * scale;
          const views = [0, 0.8, -0.8].map((yaw) => {
            const see = (s) => picture(cornersOf(mesh, { time: 0.4, ...s }, scale), yaw, 0.44, 64, [0, high * 0.45, high * 1.1]);
            let most = 0;
            for (let i = 0; i < 6; i++) most = Math.max(most, alike(see(state), see({ speed: 1, phase: i * 1.05 })));
            return 1 - most;
          });
          out.push([name, what, Math.min(...views)]);
        };
        for (const def of fighters()) if (/startCharge/.test(String(def.update))) compare(def.id, "before a charge", { windup: 0.6 });
        compare("archer", "before a shot", { soon: 0.8, distance: 12 });
        compare("lich", "before a spell", { soon: 0.8 });
        compare("boar", "before a stomp", { soon: 0.95 });
        compare("king", "before a slam", { soon: 0.75, ...next(2) });
        compare("king", "before embers", { soon: 0.9, ...next(1) });
        compare("king", "behind his shield", { shielded: true });
        compare("king", "stunned", { stunned: true });
        return out;
      });
      show(rows);
      for (const [name, what, share] of rows) assert(share > 0.2, `${name} ${what}: only ${(share * 100).toFixed(0)}% of its shape differs from a walk, it takes more than 20%`);
      for (const who of ["golem", "boar", "king"]) assert(rows.some(([name, what]) => name === who && what === "before a charge"), who);
    },
  },
  {
    name: "models:stand-out-from-the-ground", // in every light. Everything that moves or can be collected
    slow: true,
    async run(env) {
      const { page } = await open(env);
      const rows = await page.evaluate(() => {
        document.getElementById("hud").style.display = "none";
        // The grass and the path of each map, with the foes that it names. One that no map names is looked at on the first
        const grounds = [], maps = Object.values(MAPS), names = (map) => [...map.waves.flatMap((w) => Object.keys(w.foes)), ...map.miniBosses.map((m) => m.boss), map.mainBoss, (BOSS_DEFS[map.mainBoss].escort || {}).foe];
        for (const map of maps) for (const [ground, stone] of [["grass", 0], ["stone", 1]]) {
          if (stone && !map.path) continue;
          const id = `flat-${ground} of ${map.id}`, others = maps.filter((other) => other !== map).flatMap(names);
          defineMap({ ...map, id, height: () => 0, groundColor: () => map.groundColor(0, 0, 0, 1), path: map.path && { ...map.path, amount: () => stone }, rock: undefined, portal: { x: 0, z: -map.radius * 0.8, arena: 10 } });
          grounds.push([id, (def) => HEROES[def.id] === def || names(map).includes(def.id) || (map === maps[0] && !others.includes(def.id))]);
        }
        // Differences between colours as people see them: CIE L*a*b*
        const light = Float64Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
        const f = (t) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
        const lab = (px, i) => {
          const r = light[px[i]], g = light[px[i + 1]], b = light[px[i + 2]];
          const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
          return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
        };
        const shot = (things, theme, flash) => {
          fxTime = 3; lighting.run = null; lighting.update(theme);
          engine.beginFrame({ x: 0, y: 8, z: 12, atX: 0, atY: 1.6, atZ: 0 });
          things.forEach(([name, size, y, state], i) => { place((i % 5 - 2) * 3.6, y, i < 5 ? 0 : -5, 0, i * 0.9 - 0.4, 0, size); drawModel(models[name], Infinity, AS_IT_IS, flash, DARK, 0, state && stand(state)); });
          engine.send(); engine.drawTerrain(); engine.drawMarks(); engine.drawModels();
          const { gl } = engine, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
          return px;
        };
        const out = [];
        const things = (isThere) => [
          ...fighters().filter(isThere).map((def) => [def.mesh, def.scale || 1, def.hover ? def.hover.height : 0, { speed: 1, phase: 1 }]),
          ...Object.values(PICKUPS).map(({ mesh, size }) => [mesh, size * 1.5, 0.8, null]), ["arrow", 1.5, 0.8, null], ["banana", 1.5, 0.8, null],
        ];
        for (const [ground, isThere] of grounds) {
          useMap(MAPS[ground]);
          for (const theme of ["day", "swarm", "boss"]) for (const thing of things(isThere)) {
            const empty = shot([], theme, 0);
            let far = 0, all = 0, sum = 0;
            const alone = Array.from({ length: 5 }, () => thing), seen = shot(alone, theme, 0), white = shot(alone, theme, 0.9); // in five directions
            for (let i = 0; i < seen.length; i += 4) {
              if (seen[i] === white[i] && seen[i + 1] === white[i + 1] && seen[i + 2] === white[i + 2] && seen[i] === empty[i] && seen[i + 1] === empty[i + 1]) continue;
              const a = lab(seen, i), b = lab(empty, i), d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
              all++; sum += d;
              if (d > 25) far++;
            }
            out.push([thing[0], `${theme}, ${ground}`, sum / all, far / all]);
          }
        }
        return out;
      });
      show(rows);
      none(rows.filter(([, , mean, share]) => !(mean > 35 && share > 0.78)), ([name, where, mean, share]) => `${name} (${where}): it differs from the ground by ${mean.toFixed(0)}, and ${(share * 100).toFixed(0)}% of it can be seen well. It takes 35, and 78%`);
      return `the weakest: ${rows.reduce((a, b) => b[2] < a[2] ? b : a).slice(0, 3).map((v) => typeof v === "number" ? v.toFixed(0) : v).join(", ")}`;
    },
  },
  {
    name: "models:pickups-differ", // in shape or in colour, best in both
    async run(env) {
      const { page } = await open(env);
      const rows = await page.evaluate(() => {
        const out = [], list = Object.entries(PICKUPS).map(([kind, { mesh, size }]) => {
          const mb = new MeshBuilder();
          MODEL_BUILDERS[mesh].model(mb);
          const mean = [0, 0, 0];
          for (const { colors } of mb.triangles) for (const c of colors) for (let k = 0; k < 3; k++) mean[k] += c[k] / mb.triangles.length / 3;
          return { kind, mesh, mean, px: picture(cornersOf(mesh, {}, size), 0.4, 0.2, 32, [0, 0, 1]) };
        });
        for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) out.push([list[j].kind, list[i].kind, 1 - alike(list[i].px, list[j].px), Math.hypot(...list[i].mean.map((v, k) => v - list[j].mean[k])), list[i].mesh === list[j].mesh ? "same" : "other"]);
        return out;
      });
      show(rows);
      for (const [a, b, shape, colour, model] of rows) assert(model === "other" && (shape > 0.35 || colour > 0.4), `${a} and ${b}: shape ${shape.toFixed(2)}, colour ${colour.toFixed(2)}`);
    },
  },
  {
    name: "models:smooth-hero", // no part of him jumps from one place to another within a picture, whatever he does. A blow is quick
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        __T.begin(4);
        Object.assign(G, { props: [], pots: [], shrines: [], chests: [], enemies: [], spawnTimer: 1e6 });
        const p = G.player, rig = models[G.hero.mesh], last = new Map(), worst = {}, did = new Set();
        camYaw = 0;
        for (let i = 0; i < 700; i++) {
          __T.steer(...(i < 60 ? [0, 0] : i < 160 ? [0, -1] : i < 260 ? [1, -0.2] : i < 420 ? [-1, 0] : i < 560 ? [0.4, 1] : [0, 0]));
          if (i === 200 || i === 216 || i === 400 || i === 480) inputState.jumpQueue = 1;
          inputState.slideHeld = i > 300 && i < 330 || i > 500 && i < 530;
          if (i % 90 === 80) G.slashes.push({ x: p.x, y: p.y + 1.15, z: p.z, yaw: p.yaw + 0.8, range: 6.2, life: 0.2, maxLife: 0.2 });
          if (i === 450) p.flash = 0.2;
          stepGameplay(1 / 60); passFxTime(1 / 60);
          const s = stateOfHero(p);
          for (const what of ["flip", "landed", "attack", "hurt"]) if (s[what] > 0) did.add(what);
          for (const what of ["airborne", "sliding"]) if (s[what]) did.add(what);
          runPose(rig, s); place(0, 0, 0, 0, 0, 0, 1); arrange(rig);
          for (const { name, rows: r } of rig.parts) {
            const now = [r[3], r[7], r[11]], was = last.get(name);
            if (was && i > 2) { const d = Math.hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2]); if (!(worst[name] && worst[name][0] > d)) worst[name] = [d, i]; }
            last.set(name, now);
          }
        }
        return { worst, did: [...did].sort() };
      });
      show(Object.entries(out.worst).map(([name, [d, i]]) => [name, d, `in picture ${i}`]));
      assert.deepEqual(out.did, ["airborne", "attack", "flip", "hurt", "landed", "sliding"], "he has to do everything for this test");
      for (const [name, [d, i]] of Object.entries(out.worst)) assert(d < (/sword|shield/.test(name) ? 1 : 0.55), `${name} jumps ${d.toFixed(2)} m in picture ${i}`);
    },
  },
  {
    name: "models:poses-are-soft", // on every display at the same pace. What hangs loosely comes later
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const box = { build(mb) { mb.addBox(0, 0, 0, 1, 1, 1, "#ffffff"); } }, from = 3;
        const rig = buildModel("soft", { parts: { stiff: box, ear: { ...box, loose: 0.5 } }, pose(p, s) { p.stiff.rx = p.ear.rx = p.stiff.y = s.soon; } }, []);
        // How far each part has got on its way from 0 to 1, after so many tenths of a second
        const way = (perSecond, tenths) => {
          const e = {};
          runPose(rig, stand({ e, time: from }));
          for (let i = 1; i <= Math.round(perSecond * tenths / 10); i++) runPose(rig, stand({ e, time: from + i / perSecond, soon: 1 }));
          const { stiff, ear } = rig.poses;
          return [stiff.rx, stiff.y, ear.rx];
        };
        const loose = fighters().filter((def) => models[def.mesh].parts.some((part) => part.loose > 0)).map((def) => def.id);
        return { rates: [20, 60, 140].map((perSecond) => [perSecond, ...way(perSecond, 1), ...way(perSecond, 3)]), loose };
      });
      show(out.rates);
      const [, ...usual] = out.rates[1];
      for (const [perSecond, ...now] of out.rates) now.forEach((v, i) => assert(Math.abs(v - usual[i]) < 0.001, `with ${perSecond} pictures per second a part has got ${v.toFixed(3)} of its way, with 60 it is ${usual[i].toFixed(3)}`));
      const [turned, moved, ear, , , later] = usual;
      assert(turned > 0.8 && turned < 0.95 && Math.abs(moved - turned) < 0.001, `a stiff part has got ${turned} of its way after a tenth of a second`);
      assert(ear > 0.3 && ear < turned - 0.1 && later > 0.95, `a loose one ${ear}, and later ${later}`);
      assert(["goblin", "sir-bonk"].every((id) => out.loose.includes(id)), `ears and capes hang loosely: ${out.loose}`);
    },
  },
  {
    name: "models:what-a-pose-is-told", // each foe remembers for itself, and a hit does not hide what somebody is about to do
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        __T.begin(3);
        Object.assign(G, { enemies: [], weapons: {}, spawnTimer: 1e6 });
        for (const x of [30, 34]) spawnFoe("golem", x, 0);
        const [a, b] = G.enemies, rig = models.golem, told = (e, what) => stateOfFoe(e, rig)[what];
        told(a, "memory").since = 1;
        const memory = [told(b, "memory").since, told(a, "memory").since, stateOfHero(G.player).memory.since];
        a.flash = b.flash = 0.17;
        Object.assign(b, { state: "windup", windupTime: 0.7, stateTimer: 0.3 });
        return { memory, hurt: told(a, "hurt"), windingUp: told(b, "hurt"), windup: told(b, "windup") };
      });
      assert.deepEqual(out.memory, [undefined, 1, undefined]);
      assert(out.hurt === 1 && out.windingUp > 0 && out.windingUp <= 0.25 && out.windup > 0.5, JSON.stringify(out));
    },
  },
  {
    name: "models:bosses-announce", // when the hero is next to them, too. And what looks like the start of a wave is one
    async run(env) {
      const { page } = await open(env);
      const rows = await page.evaluate(() => {
        const out = [];
        hurtPlayer = () => {};
        for (const def of Object.values(BOSS_DEFS)) {
          __T.begin(7);
          Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
          const p = G.player, e = addBoss(def, p.x + 6, p.z, { phase: 1, shielded: false, stunTimer: 0 }), rig = models[def.mesh];
          const hammer = rig.parts.find(({ name }) => name === "hammer"), waves = new Set();
          let coming = 0, hidden = 0, touches = 0, started = -9, stomps = 0, wrong = 0, missed = 0, shown = true, was = false;
          for (let i = 0; i < 60 * 45; i++) {
            const a = Math.atan2(p.x - e.x, p.z - e.z), r = e.radius + 1;
            Object.assign(p, { x: e.x + Math.sin(a) * r, z: e.z + Math.cos(a) * r }); p.y = terrainHeight(p.x, p.z); e.hp = e.maxHp;
            stepGameplay(1 / 60); passFxTime(1 / 60);
            for (const h of G.hazards) if (h.kind === "shockwave" && !waves.has(h)) { waves.add(h); if (!shown) missed++; started = i; shown = false; }
            const s = stateOfFoe(e, rig);
            if (s.touch) touches++;
            if (s.soon > 0) { coming++; if (s.attack > 0) hidden++; }
            runPose(rig, s); place(0, 0, 0, 0, 0, 0, 1); arrange(rig);
            // The head of the hammer is near the ground, 3 m from the hand. And the boar gets flat when he comes down
            const now = e.state === "chase" && (hammer ? hammer.drawn[5] * 3 + hammer.drawn[7] < 1.3 : def.id === "boar" && rig.poses.whole.sy < 0.9);
            if (now && !was) { stomps++; if (i - started > 24) wrong++; }
            if (now) shown = true;
            was = now;
          }
          out.push([def.id, coming, hidden, touches, waves.size, stomps, wrong, missed]);
        }
        return out;
      });
      show([["boss", "attack coming", "hidden", "touches", "waves", "blows on the ground", "without a wave", "waves without a blow"], ...rows]);
      for (const [id, coming, hidden, touches, waves, stomps, wrong, missed] of rows) {
        assert(coming > 200 && touches > 200, `${id}: there has to be something to see, ${coming} ${touches}`);
        assert(hidden === 0, `${id}: a blow at the hero hides ${hidden} of ${coming} steps in which an attack is coming`);
        if (["king", "boar"].includes(id)) assert(waves > 5 && wrong === 0 && missed === 0 && stomps >= waves - 1, `${id}: ${stomps} blows on the ground for ${waves} waves, ${wrong} without a wave, ${missed} waves without one`);
      }
    },
  },
  {
    name: "models:hits-share-the-brake", // a fast weapon lights a foe up only now and then, and a line that says something stays
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const draw = drawModel, told = [];
        drawModel = (rig, lines, tint, flash, glow, line, ...rest) => { if (rig.name === "goblin") told.push([+flash.toFixed(3), line, glow === STATES.hit.glow]); draw(rig, lines, tint, flash, glow, line, ...rest); };
        const play = (change) => { // hit all the time for a second
          __T.begin(3);
          Object.assign(G, { props: [], pots: [], shrines: [], chests: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
          spawnFoe("goblin", G.player.x + 4, G.player.z);
          told.length = 0;
          for (let i = 0; i < 60; i++) { Object.assign(G.enemies[0], { flash: 0.12, ...change }); renderScene(); passFxTime(1 / 60); }
          const lit = told.filter(([, , hit]) => hit);
          return { lit: lit.length, white: told.filter(([flash]) => flash > 0).length, line: Math.max(0, ...lit.map(([, line]) => line)) };
        };
        return { usual: play({}), elite: play({ elite: true }), slowed: play({ slowTimer: 1 }), windup: play({ state: "windup", windupTime: 0.7, stateTimer: 0.5 }) };
      });
      show(Object.entries(out).map(([k, v]) => `${k}: ${JSON.stringify(v)}`));
      const { usual, elite, slowed, windup } = out;
      for (const [who, { lit, white, line }, most] of [["he", usual, 0.5], ["an elite", elite, 0.65], ["a slowed foe", slowed, 0.5]]) {
        assert(lit > 6 && lit < 20 && white > 6 && white < 25 && line > 0.4 && line <= most, `hit all the time, ${who} is lit in ${lit} and lighter in ${white} of 60 pictures, the line is up to ${line}`);
      }
      assert(windup.lit === 0 && windup.white > 6, JSON.stringify(out)); // that he is about to charge matters more
    },
  },
  {
    name: "models:blows-reach-the-hero", // when a boss strikes at the hero next to him, something comes down to him, or he is hurt by nothing
    async run(env) {
      const { page } = await open(env);
      const rows = await page.evaluate(() => {
        const heights = (corners, from) => corners.filter((_, i) => i % 3 === 1 && corners[i + 1] > from), lowest = (list) => list.reduce((a, b) => Math.min(a, b), 99);
        const hero = heights(cornersOf(Object.values(HEROES)[0].mesh, {}), -9).reduce((a, b) => Math.max(a, b));
        return Object.values(BOSS_DEFS).map((def) => [def.id, lowest([0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2].map((attack) => lowest(heights(cornersOf(def.mesh, { touch: true, attack }, def.scale), def.radius + 0.5)))), hero]);
      });
      show([["boss", "lowest over the hero", "height of the hero"], ...rows]);
      for (const [id, low, hero] of rows) assert(low < hero, low === 99 ? `${id}: with s.attack and s.touch no part of him gets over the hero, half a metre in front of his radius` : `${id}: his blow stays ${low.toFixed(2)} m above the ground, the hero is ${hero.toFixed(2)} m high`);
    },
  },
  {
    name: "models:in-sight", // the ball that decides who is left out has room for every pose, and a dome for its boss
    async run(env) {
      const { page } = await open(env);
      const rows = await page.evaluate(() => Object.entries(models).filter(([, rig]) => rig.parts).map(([name, rig]) => {
        const alive = fighters().some((def) => def.mesh === name), tenths = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
        const states = alive ? [{ speed: 1, phase: 1 }, { charging: true }, { stunned: true }, { shielded: true }, { sliding: true }, ...tenths.flatMap((v) => [{ soon: v }, { attack: v }, { windup: v }, { fallen: v }, { hurt: v }, ...[1, 2, 3].flatMap((atkStep) => [{ soon: v, e: { atkStep } }, { attack: v, e: { atkStep } }])])] : tenths.map((open) => ({ open }));
        let most = 0, worst = "standing";
        for (const state of [{}, ...states]) {
          const c = cornersOf(name, { ...state, e: null, ...(state.e && MODEL_BUILDERS[name].def.id === "king" && { e: state.e }) });
          for (let i = 0; i < c.length; i += 3) { const d = Math.hypot(c[i], c[i + 1] - rig.middle, c[i + 2]); if (d > most) { most = d; worst = JSON.stringify(state); } }
        }
        return [name, most, rig.reach, worst];
      }));
      show(rows);
      none(rows.filter(([, most, reach]) => !(most <= reach)), ([name, most, reach, where]) => `${name} reaches ${most.toFixed(2)} m far, but is left out as if it were ${reach.toFixed(2)} m: ${where}`);
      // The dome of a boss, and the one that he gets if he does not bring one. Also of bosses that are wide or long, and low
      const domes = await page.evaluate(() => {
        for (const [id, x, z] of [["test-wide", 7, 2], ["test-long", 2, 7]]) defineBoss({ ...BOSS_DEFS.king, id, mesh: undefined, height: undefined, shield: undefined, model: (mb) => mb.addBox(0, 1, 0, x, 2, z, "#a3a3a3") });
        models = buildAllModels(engine);
        return Object.values(BOSS_DEFS).flatMap((def) => {
          const own = def.shield, { min, max, top } = models[def.mesh];
          def.shield = undefined;
          fitToModels(models);
          const usual = def.shield;
          def.shield = own;
          return [["his", own], ["the usual", usual]].map(([which, { y, r, h }]) => [`${def.id}: ${which} dome`, r / def.scale, Math.max(-min[0], max[0], -min[2], max[2]), (y + h) / def.scale, top]);
        });
      });
      show(domes);
      none(domes.filter(([, wide, half, high, top]) => !(wide > half && high > top)), ([what, wide, half, high, top]) => `${what} reaches ${wide.toFixed(2)} m to the side and ${high.toFixed(2)} m up, but he reaches ${half.toFixed(2)} and ${top.toFixed(2)}`);
    },
  },
  {
    name: "models:trees-differ", // a kind of prop with several models shows all of them
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const drawn = {}, draw = drawModel;
        // On every map that has props. A prop that no map uses cannot be there
        const maps = Object.values(MAPS).filter((map) => map.props.length);
        for (const { id } of maps) {
          __T.begin(3);
          startRun({ map: id });
          drawModel = (rig) => { drawn[rig.name] = (drawn[rig.name] || 0) + 1; };
          try { renderScene(); } finally { drawModel = draw; }
        }
        return [...new Set(maps.flatMap((map) => map.props.map(({ prop }) => prop)))].flatMap((id) => PROP_MODELS[id]).map((name) => [name, drawn[name] || 0]);
      });
      show(out);
      for (const [name, count] of out) assert(count > 3, `"${name}" is there ${count} times, a map should have more than 3 of each kind`);
    },
  },
  {
    name: "models:come-and-go", // foes grow, vanish with a jump, and chests open: only in the picture, and only while the clock runs
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const drawn = [], draw = drawModel;
        drawModel = (rig, lines, tint, flash, glow, line, state, ...rest) => { drawn.push([rig.name, +target.sy.toFixed(3), state ? state.open : 0, flash, line]); draw(rig, lines, tint, flash, glow, line, state, ...rest); };
        const seen = (name) => { drawn.length = 0; renderScene(); return drawn.filter(([n]) => n === name).map(([, size, open]) => name === "chest" ? open : size); };
        __T.begin(3);
        Object.assign(G, { props: [], pots: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
        const p = G.player, chest = { x: p.x + 2, y: p.y, z: p.z + 2, free: false, opened: false, ry: 0, bob: 0 };
        G.chests = [chest];
        const log = {}, wait = (seconds) => passFxTime(seconds), line = () => drawn.find(([name]) => name === "goblin")[4];
        renderScene();
        spawnFoe("goblin", p.x + 4, p.z);
        log.frozen = seen("goblin"); // the clock stands still: it is simply there
        G.enemies = [];
        wait(0.02); renderScene(); wait(0.02);
        spawnFoe("goblin", p.x + 4, p.z);
        const e = G.enemies[0], rules = JSON.stringify(e);
        log.first = seen("goblin"); wait(0.1); log.later = seen("goblin"); wait(0.4); log.grown = seen("goblin");
        log.untouched = JSON.stringify(e) === rules;
        e.dead = true; G.enemies = [];
        wait(0.02); log.leaves = seen("goblin"); log.lines = [line()]; wait(0.12); seen("goblin"); log.lines.push(line()); wait(0.08); log.nearlyGone = seen("goblin"); wait(0.1); log.gone = seen("goblin");
        // Many can vanish at the same time
        for (let i = 0; i < 5; i++) spawnFoe("goblin", p.x + 4, p.z + i);
        const many = G.enemies;
        renderScene(); for (const foe of many) foe.dead = true; G.enemies = [];
        wait(0.02); log.five = seen("goblin").length;
        log.white = Math.max(...drawn.map(([, , , flash]) => flash)); // together they must not be a flash
        log.closed = seen("chest");
        chest.opened = true;
        wait(0.02); seen("chest"); wait(0.3); log.opens = seen("chest"); log.stillInAPause = seen("chest"); wait(0.6); log.vanished = seen("chest");
        drawModel = draw;
        return log;
      });
      show(Object.entries(out).map(([k, v]) => `${k}: ${JSON.stringify(v)}`));
      const [full] = out.frozen;
      assert(full > 0.5 && out.first[0] < full * 0.3 && out.later[0] > out.first[0] && out.grown[0] === full, JSON.stringify(out));
      assert(out.untouched && out.leaves.length === 1 && out.nearlyGone[0] < full * 0.6 && out.gone.length === 0 && out.five === 5 && out.white > 0.1 && out.white <= 0.2, JSON.stringify(out));
      assert(out.lines[0] > 0 && out.lines[1] === 0, `the last blow has to show like any other, for a moment: ${out.lines}`);
      assert(out.closed[0] === 0 && out.opens[0] > 0.3 && out.opens[0] < 0.5 && out.stillInAPause[0] === out.opens[0] && out.vanished.length === 0, JSON.stringify(out));
    },
  },
  {
    name: "models:bosses-rise", // out of the ground, in full size. Only in the picture: nothing about them changes for the rules
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => Object.values(BOSS_DEFS).map((def) => {
        const draw = drawModel, seen = () => { let y; drawModel = (rig, ...rest) => { if (rig === models[def.mesh]) y = [target.y, target.sy]; draw(rig, ...rest); }; try { renderScene(); } finally { drawModel = draw; } return y; };
        __T.begin(3);
        Object.assign(G, { props: [], pots: [], shrines: [], chests: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
        const p = G.player, add = () => { G.enemies = []; return addBoss(def, p.x, p.z - 8, { phase: 1, shielded: false, stunTimer: 0 }); };
        renderScene();
        let e = add();
        const frozen = seen()[0] - e.y; // the clock stands still: he is simply there
        passFxTime(0.02); renderScene(); passFxTime(0.02);
        e = add();
        const rules = JSON.stringify(e), way = [];
        let jump = 0;
        for (let i = 0; i <= 75; i++) {
          const [y, size] = seen();
          way.push(y - e.y);
          if (i) jump = Math.max(jump, Math.abs(way[i] - way[i - 1]));
          if (size !== e.scale) throw new Error(`${def.id} grows`);
          passFxTime(1 / 60);
        }
        return { id: def.id, height: e.hTop, frozen, first: way[0], later: way[25], last: way[75], jump, untouched: JSON.stringify(e) === rules };
      }));
      show(out.map((o) => Object.values(o)));
      for (const { id, height, frozen, first, later, last, jump, untouched } of out) {
        assert(frozen === 0 && last === 0 && untouched, `${id}: ${frozen} ${last} ${untouched}`);
        assert(first < -height && later > first && later < 0, `${id}, ${height} m high: at first ${first} m, later ${later} m`);
        assert(jump < height * 0.12, `${id}: he jumps ${jump.toFixed(2)} m within a picture`);
      }
    },
  },
  {
    name: "models:hero-falls", // when he has lost: from the ground and out of the air. The run is over at once, the summary waits a moment
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const list = {}, end = document.getElementById("screen-end").classList, rig = () => models[G.hero.mesh];
        const lose = () => { Object.assign(G.player, { hp: 1, invuln: 0, shield: 0 }); hurtPlayer(500); };
        const start = () => { startRun(); Object.assign(G, { props: [], pots: [], shrines: [], chests: [], enemies: [], weapons: {}, spawnTimer: 1e6 }); for (let i = 0; i < 30; i++) { advance(1 / 60); renderScene(); } };
        // How high above the ground he reaches, and how deep into it
        const extent = () => {
          renderScene();
          const p = G.player, ground = terrainHeight(p.x, p.z), at = [], draw = drawModel;
          drawModel = (r, ...rest) => { draw(r, ...rest); if (r === rig()) { const cy = target.y - ground; for (const part of r.parts) at.push([cy, part.drawn[7] - ground]); } };
          try { renderScene(); } finally { drawModel = draw; }
          return { feet: at[0][0], low: Math.min(...at.map((a) => a[1])), high: Math.max(...at.map((a) => a[1])) };
        };
        const fall = (name) => {
          const p = G.player, before = extent();
          spawnFoe("goblin", p.x + 1, p.z);
          const [foe] = G.enemies, blow = () => stateOfFoe(foe, models.goblin).attack;
          Object.assign(foe, { speed: 0, y: p.y });
          const struck = blow();
          lose();
          const rules = JSON.stringify(G), way = [], at = { mode: appMode, title: document.getElementById("end-title").textContent, shown: end.contains("active") };
          let shownAfter = 0, jump = 0;
          for (let i = 1; i <= 70; i++) {
            advance(1 / 60);
            way.push(extent().high);
            if (i > 1) jump = Math.max(jump, Math.abs(way[i - 1] - way[i - 2]));
            if (!shownAfter && end.contains("active")) shownAfter = i / 60;
          }
          list[name] = { ...at, before, after: extent(), shownAfter, jump, struck, strikes: blow(), same: JSON.stringify(G) === rules };
        };
        start(); fall("standing");
        start(); G.player.vy = 14; G.player.grounded = false; for (let i = 0; i < 16; i++) { advance(1 / 60); renderScene(); } fall("in the air");
        // In a new run he stands again. And who wins does not fall, and does not wait
        start();
        list.again = extent();
        summonMainBoss();
        G.player.hp = 0;
        mainBossDefeated();
        list.won = { shown: end.contains("active") };
        for (let i = 0; i < 30; i++) { advance(1 / 60); renderScene(); }
        list.won.high = extent().high;
        return list;
      });
      show(Object.entries(out).map(([k, v]) => `${k}: ${JSON.stringify(v)}`));
      for (const how of ["standing", "in the air"]) {
        const o = out[how];
        assert(o.mode === "end" && /BONKED/.test(o.title) && !o.shown && o.same, `${how}: ${JSON.stringify(o)}`);
        assert(o.shownAfter > 0.8 && o.shownAfter < 1, `${how}: the summary comes after ${o.shownAfter} s`);
        assert(o.after.high < 1 && o.after.low > 0, `${how}: his parts lie between ${o.after.low} and ${o.after.high} m above the ground`);
        assert(o.struck > 0 && o.strikes === 0, `${how}: the foe next to him strikes ${o.struck}, and when he lies there ${o.strikes}`);
        assert(o.jump < 0.45, `${how}: he jumps ${o.jump.toFixed(2)} m within a picture`);
      }
      assert(out["in the air"].before.feet > 1.5 && Math.abs(out["in the air"].after.feet) < 0.01, JSON.stringify(out["in the air"]));
      assert(out.again.high > 1.3 && out.won.high > 1.3 && out.won.shown, JSON.stringify([out.again, out.won]));
    },
  },
];
