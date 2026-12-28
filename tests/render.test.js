/* The renderer (render:*): what it does on devices that lack something, that it leaves out nothing that could be seen, that
   warnings can be seen everywhere, and that everything on the ground lies exactly on it. Pictures are compared inside the page. */
"use strict";
const assert = require("assert");
const { none } = require("./lib/game.js");

const frozen = { frozen: true, context: { viewport: { width: 640, height: 360 } } };

// Adds small tools to the page: shot() draws and returns the pixels, compare() says how much two of them differ
async function open(env, options = frozen) {
  const game = await env.open(options);
  await game.page.evaluate(() => {
    document.getElementById("hud").style.display = "none";
    window.shot = () => {
      forgetPoses(); // the clock stands still, so nobody could get from one pose to the next
      renderScene();
      const { gl } = engine, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const err = gl.getError();
      if (err) throw new Error("WebGL reports error " + err);
      return px;
    };
    // Share of pixels where a colour differs by more than `most`
    window.differ = (a, b, most = 0) => {
      if (a.length !== b.length) throw new Error("pictures of different size");
      let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > most) n++;
      return n / (a.length / 4);
    };
    // What protanopia and deuteranopia make of a colour (Machado and others, 2009)
    window.EYES = {
      usual: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
      deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
    };
    const lab = (px, i, m) => {
      const c = [0, 1, 2].map((k) => { const v = px[i + k] / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      const [x, y, z] = [0, 3, 6].map((r) => clamp(m[r] * c[0] + m[r + 1] * c[1] + m[r + 2] * c[2], 0, 1));
      const f = (t) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
      const X = f((0.4124 * x + 0.3576 * y + 0.1805 * z) / 0.9505), Y = f(0.2126 * x + 0.7152 * y + 0.0722 * z), Z = f((0.0193 * x + 0.1192 * y + 0.9505 * z) / 1.089);
      return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
    };
    // How different pixel i of one picture and pixel j of another are for that eye (CIE76)
    window.apart = (a, i, b, j, eye) => { const p = lab(a, i, EYES[eye]), q = lab(b, j, EYES[eye]); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
    window.colours = (px) => { const seen = new Set(); for (let i = 0; i < px.length; i += 28) seen.add(px[i] << 16 | px[i + 1] << 8 | px[i + 2]); return seen.size; };
    // A scene of the sandbox, without waiting for the display
    window.stage = (name) => {
      const s = makeScenes(__T.begin)[name];
      s.stage();
      for (let i = 0; i < (s.steps || 0); i++) { G.player.hp = G.stats.maxHp; stepGameplay(1 / 60); }
      shakeAmt = 0;
    };
    // How much of the hero can be told from what would be there without him, as a share of what one sees of him when nothing else is there
    window.heroShare = () => {
      const others = ["putPlaces", "putPortalSwirl", "putFoes", "putPickups", "putProjectiles", "putEffects"], all = [...others, "putHero"], real = all.map((name) => window[name]);
      const without = (names) => { all.forEach((name, i) => { window[name] = names.includes(name) ? () => {} : real[i]; }); try { return shot(); } finally { all.forEach((name, i) => { window[name] = real[i]; }); } };
      const count = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return n; };
      const alone = count(without(others), without(all)), seen = count(without([]), without(["putHero"]));
      if (alone < 100) throw new Error(`the hero is only ${alone} pixels large`);
      return seen / alone;
    };
    // The same as if nothing became glass because of him
    window.unaware = (work) => { const aim = aimSight; aimSight = () => {}; try { return work(); } finally { aimSight = aim; } };
    window.emptyMap = (seed = 4) => {
      __T.begin(seed);
      Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
      camYaw = 0; camPitch = 0.44; camDist = 17.5;
      return G.player;
    };
    window.setUse = (changes) => { Object.assign(engine.use, changes); engine.setup(); };
  });
  return game;
}
const SHAPES = [["desktop", 640, 360], ["sideways", 422, 195], ["upright", 195, 422]];
const QUALITIES = ["high", "medium", "low"], SCENES = ["crowd", "boss-swarm", "effects-heavy", "effects-foes", "valley", "slope", "pickups"];

module.exports = [
  {
    name: "render:shapes", // every shape has its outside outside: the back of a triangle is not drawn
    async run(env) {
      const { page } = await open(env);
      const wrong = await page.evaluate(() => {
        const bad = [];
        const volume = (triangles) => triangles.reduce((sum, { corners: [a, b, c] }) => sum + dot3(a, [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]]) / 6, 0);
        const near = (what, got, want) => { if (!(Math.abs(got - want) < want * 0.03)) bad.push(`${what}: ${got.toFixed(3)} instead of ${want.toFixed(3)}`); };
        // Volumes of round shapes: the polygon with n corners in the circle
        const base = (n) => n / 2 * Math.sin(2 * Math.PI / n);
        const SHAPES = {
          "sharp box": [(mb) => { mb.style({ round: 0 }); mb.addBox(1, 2, 3, 1, 2, 3, "#ffffff", 0.3, 0.4, 0.5); }, 6],
          "small box": [(mb) => mb.addBox(1, 2, 3, 0.1, 2, 3, "#ffffff", 1, 2, 3), 0.6],
          "prism": [(mb) => mb.addPrism(1, 2, 3, 1, 1, 2, 8, "#ffffff", 0.3, 0.4, 0.5), base(8) * 2],
          "pyramid": [(mb) => mb.addPyramid(1, 2, 3, 1, 3, 5, "#ffffff", 0, 0, 2), base(5)],
          "ball": [(mb) => mb.addBall(1, 2, 3, 1, 2, 0.5, "#ffffff", 32, 24, 0.5, 1, 0), 4 / 3 * Math.PI],
          "turned": [(mb) => mb.addTurned(0, 0, 0, [[0, 0], [1, 0], [1, 1], [0, 1]], 6, "#ffffff"), base(6)],
          "octa": [(mb) => mb.addOcta(1, 2, 3, 1, 2, 3, "#ffffff"), 8],
        };
        for (const [name, [make, want]] of Object.entries(SHAPES)) { const mb = new MeshBuilder(); make(mb); near(name, volume(mb.triangles), want); }
        const round = new MeshBuilder();
        round.addBox(0, 0, 0, 1, 1, 1, "#ffffff");
        const v = volume(round.triangles);
        if (!(v > 0.85 && v < 1)) bad.push("box: " + v);
        // And light and outline go outwards, for all models of the game
        for (const [name, { model }] of Object.entries(MODEL_BUILDERS)) {
          const baked = [];
          buildModel(name, model, baked);
          for (const { vertices, indices } of baked) {
            const f = new Float32Array(vertices), s = new Int8Array(vertices);
            let inwards = 0;
            for (let i = 0; i < indices.length; i += 3) {
              const c = [0, 1, 2].map((k) => indices[i + k]), n = unit3(normal3(...c.map((j) => [f[j * 6], f[j * 6 + 1], f[j * 6 + 2]])));
              for (const j of c) for (const at of [12, 16]) if (dot3(n, unit3([0, 1, 2].map((k) => s[j * 24 + at + k]))) < -0.05) inwards++;
            }
            if (inwards) bad.push(`${name}: ${inwards} corners point inwards`);
          }
        }
        return bad;
      });
      assert.deepEqual(wrong, []);
    },
  },
  {
    name: "render:parts-and-poses",
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const box = (mb) => mb.addBox(0, 0, 0, 1, 1, 1, "#ffffff");
        const baked = [], rig = buildModel("test", {
          parts: {
            body: { at: [0, 1, 0], build: box }, arm: { on: "body", at: [1, 0, 0], build: box }, club: { on: "arm", at: [0, 0, 2], free: true, build: box },
            other: { on: "body", at: [-1, 0, 0], same: "arm", turned: true }, sword: { on: "other", at: [0, 0, 2], build: box },
          },
          pose(p, s) { p.body.ry = s.angle; p.arm.rx = s.angle; p.other.hidden = s.angle > 1; p.whole.y = 5; if (s.big) p.whole.squash(0.25); },
        }, baked);
        // Where a corner of a part ends up
        const at = (name, x, y, z) => { const r = rig.parts.find((p) => p.name === name).drawn; return [0, 4, 8].map((k) => +(r[k] * x + r[k + 1] * y + r[k + 2] * z + r[k + 3]).toFixed(3) + 0); };
        const pose = (state) => { runPose(rig, state); place(10, 0, 0, 0, 0, 0, 1); arrange(rig); };
        const seen = {};
        pose(null);
        seen.standing = [at("body", 0, 0, 0), at("arm", 0, 0, 0), at("club", 0, 0, 0), at("other", 1, 0, 1), at("sword", 1, 0, 1)];
        pose({ angle: Math.PI / 2 });
        // The body turns to its left, so the arm at its left hand is behind it. The club goes along, but stays as it is
        seen.turned = [at("arm", 0, 0, 0), at("club", 0, 0, 0), at("club", 0, 0, 1)];
        seen.hidden = rig.parts.map((p) => p.hidden);
        pose({ angle: 0, big: true });
        seen.squashed = [at("body", 0, 0, 0), at("arm", 0, 0, 0)];
        return { seen, meshes: baked.length, tris: rig.tris, size: [rig.min, rig.max] };
      });
      assert.deepEqual(out.seen.standing, [[10, 1, 0], [11, 1, 0], [11, 1, 2], [8, 1, -1], [10, 1, 3]], "half around are only the shapes of the part itself, not what hangs on it");
      assert.deepEqual(out.seen.turned, [[10, 6, -1], [10, 4, -1], [10, 4, 0]]);
      assert.deepEqual(out.seen.hidden, [false, false, false, true, true], "what hangs on a hidden part is hidden, too");
      assert.deepEqual(out.seen.squashed, [[10, 5.25, 0], [12, 5.25, 0]]);
      assert.deepEqual([out.meshes, out.tris], [4, 5 * 44], "the same shapes are kept only once, but drawn twice");
      assert.deepEqual(out.size.flat().map((v) => +v.toFixed(3)), [-1.5, 0.5, -0.5, 1.5, 1.5, 2.5]);
    },
  },
  {
    name: "render:feet-on-the-ground", // no part of a model sinks into it while it stands or runs, and a weapon is held up
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const list = [];
        for (const [name, { model }] of Object.entries(MODEL_BUILDERS)) {
          if (typeof model === "function" || !model.pose) continue;
          const baked = [], rig = buildModel(name, model, baked), hover = [...Object.values(FOE_DEFS), ...Object.values(BOSS_DEFS)].find((def) => def.mesh === name && def.hover);
          if (hover) continue; // its rags hang down
          const STATES = {
            stands: () => ({}), runs: () => ({ speed: 1 }), "runs fast": () => ({ speed: 1.5 }), turns: (k) => ({ speed: 1, turn: Math.sin(k * 25) }), strikes: (k) => ({ speed: 0.5, attack: 1 - k, aim: 3 * Math.sin(k * 25) }),
            "winds up": (k) => ({ windup: 0.02 + k * 0.98 }), charges: () => ({ speed: 1.5, charging: true }), "is about to attack": (k) => ({ soon: k }), "is hurt": (k) => ({ speed: 1, hurt: 1 - k }), slides: () => ({ speed: 1.4, sliding: true }), lands: (k) => ({ landed: 1 - k }),
          };
          for (const speed in STATES) {
            for (let i = 0; i < 36; i++) {
              runPose(rig, { ...STANDING, time: i * 0.37, phase: i / 36 * 8 * Math.PI, memory: {}, ...STATES[speed](i / 36) });
              place(0, 0, 0, 0, 0, 0, 1);
              arrange(rig);
              for (const { name: part, mesh, drawn: r } of rig.parts) {
                const f = new Float32Array(baked[mesh].vertices);
                let low = Infinity;
                for (let k = 0; k < f.length; k += 6) low = Math.min(low, r[4] * f[k] + r[5] * f[k + 1] + r[6] * f[k + 2] + r[7]);
                list.push([`${name}.${part} when it ${speed}`, low]);
              }
            }
          }
        }
        return list;
      });
      assert(out.length > 1000);
      const deepest = new Map(); // of each part in each state
      for (const [what, low] of out) if (!(low > -0.03) && !(deepest.get(what) <= low)) deepest.set(what, low);
      none([...deepest], ([what, low]) => `${what}: ${(-low).toFixed(2)} m below the ground, 0.03 are allowed`);
    },
  },
  {
    name: "render:hero-runs-downhill", // the rules let go of the ground at every bump, the picture must not
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const runs = [];
        for (const [x, z, dx, dz] of [[0, 30, 0, -1], [0, 60, 0, -1], [-55, 0, 1, 0], [50, 20, -1, 0], [-40, -40, 1, 1]]) {
          __T.begin(1);
          Object.assign(G, { props: [], pots: [], shrines: [], chests: [], spawnTimer: 1e6 });
          const p = G.player;
          Object.assign(p, { x, z, y: terrainHeight(x, z) });
          camYaw = 0;
          const seen = { rules: 0, picture: 0 }, last = {};
          for (let i = 0; i < 240; i++) {
            __T.steer(dx, dz);
            stepGameplay(1 / 60);
            const now = { rules: !p.grounded, picture: stateOfHero(p).airborne };
            for (const k in now) { if (i && now[k] !== last[k]) seen[k]++; last[k] = now[k]; }
          }
          runs.push(seen);
        }
        // But a jump is one from the first moment on
        __T.steer(0, 0);
        for (let i = 0; i < 60; i++) stepGameplay(1 / 60);
        const jump = [stateOfHero(G.player).airborne];
        inputState.jumpQueue = 1;
        stepGameplay(1 / 60);
        jump.push(stateOfHero(G.player).airborne);
        for (let i = 0; i < 20; i++) stepGameplay(1 / 60);
        jump.push(stateOfHero(G.player).airborne);
        for (let i = 0; i < 60; i++) stepGameplay(1 / 60);
        jump.push(stateOfHero(G.player).airborne);
        // And he falls as soon as his feet are well above the ground
        const above = (y) => { Object.assign(G.player, { y: terrainHeight(G.player.x, G.player.z) + y, grounded: false, vy: -3 }); return stateOfHero(G.player).airborne; };
        return { runs, jump, falls: [above(0.2), above(0.5)] };
      });
      assert(out.runs.some((r) => r.rules > 10), "these slopes are no test any more");
      for (const { picture } of out.runs) assert(picture <= 2, `the pose changes ${picture} times in 4 s`);
      assert.deepEqual(out.jump, [false, true, true, false]);
      assert.deepEqual(out.falls, [false, true]);
    },
  },
  {
    name: "render:states-can-be-seen", // what tells the player something is in the picture, in every graphics setting
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate((QUALITIES) => {
        const list = [];
        const light = (px, i) => px[i] + px[i + 1] + px[i + 2];
        for (const q of QUALITIES) {
          __GAME__.setQuality(q);
          __T.begin(4);
          Object.assign(G, { props: [], pots: [], chests: [], shrines: [], weapons: {}, spawnTimer: 1e6 });
          const p = G.player, w = engine.canvas.width, h = engine.canvas.height;
          Object.assign(p, { x: 0, z: 0, y: terrainHeight(0, 0) });
          camYaw = 0; camPitch = 0.5; camDist = 14;
          // How much of the picture around a place changes. It does not count shadows, they are on the ground below
          const around = (a, b, x, y, z, size) => {
            const { x: cx, y: cy } = projectToScreen(x, y, z, engine.vp, w, h);
            let n = 0, all = 0;
            for (let j = Math.round(cy - size); j <= cy + size; j++) for (let i = Math.round(cx - size); i <= cx + size; i++) {
              const k = ((h - 1 - j) * w + i) * 4;
              all++;
              if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) > 60) n++;
            }
            return n / all;
          };
          // Foes
          const usual = { state: "chase", elite: false, flash: 0, slowTimer: 0, windupTime: 0.8, stateTimer: 0.8 };
          for (const id of Object.keys(FOE_DEFS)) {
            G.enemies = [];
            spawnFoe(id, 2, -5);
            const e = G.enemies[0];
            const picture = (change) => { Object.assign(e, usual, change); return shot(); };
            const before = picture({}), at = [e.x, e.y + e.hTop * 0.5, e.z, 14];
            for (const [name, change] of Object.entries({ "winding up, light": { state: "windup" }, "winding up, red": { state: "windup", stateTimer: 0.3 }, elite: { elite: true }, slowed: { slowTimer: 1 } })) list.push([`${q}: ${id}, ${name}`, around(before, picture(change), ...at)]);
            // The bar of an elite begins above its crown
            list.push([`${q}: ${id}, bar and crown`, ABOVE_CROWN > CROWN_AT + 0.06 + models.crown.max[1] ? 1 : 0]);
            // Lighter, but not white: a hundred foes that are hit together must not be a flash. Its outline shows the hit
            const hit = picture({ flash: 0.12 }), c = projectToScreen(at[0], at[1], at[2], engine.vp, w, h);
            // The middle of its body, without lines. Half of its pixels change more than `more`, so a part that moves does not matter
            const width = { ...LINE }, middle = [];
            Object.assign(LINE, { width: 0, least: 0, most: 0 });
            const [bare, bareHit] = [picture({}), picture({ flash: 0.12 })];
            Object.assign(LINE, width);
            for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const k = ((h - 1 - Math.round(c.y) - j) * w + Math.round(c.x) + i) * 4; middle.push(light(bareHit, k) - light(bare, k)); }
            const more = middle.sort((a, b) => a - b)[60];
            list.push([`${q}: ${id}, hit`, around(before, hit, ...at)], [`${q}: ${id}, lighter when hit, by ${more.toFixed(0)} of 765`, more > 20 && more < 0.3 * 765 ? 1 : 0]);
            // Elites and slowed foes show a hit, too, though they have a line of their own
            for (const [name, look] of Object.entries({ elite: { elite: true }, "slowed foe": { slowTimer: 1 } })) {
              const pose = stateOfFoe;
              stateOfFoe = () => null; // the same pose in both, and
              const own = picture(look);
              hitsSeen.set(e, fxTime); bodiesAt = -9; // between the moments in which bodies get lighter: only its outline can show it
              list.push([`${q}: ${id}, ${name} is hit`, around(own, picture({ ...look, flash: 0.12 }), ...at)]);
              stateOfFoe = pose;
            }
          }
          // Shots, high above their shadow
          G.enemies = [];
          const empty = shot();
          for (const kind of ["arrow", "ember"]) {
            G.projectiles = [{ kind, fromPlayer: false, x: 1, y: p.y + 4, z: -3, vx: 5, vy: 0, vz: 0, r: 0.5, life: 1, dmg: 1 }];
            list.push([`${q}: ${kind}`, around(empty, shot(), 1, p.y + 4, -3, 4)]);
          }
          G.projectiles = [];
          // The shield of the boss: beside and above him
          const boss = addBoss(BOSS_DEFS[MAP.mainBoss], 0, -12, { phase: 1, shielded: false, stunTimer: 0 }), open = shot(), { r, y } = boss.def.shield;
          boss.shielded = true;
          const closed = shot();
          for (const side of [-1, 1]) list.push([`${q}: shield, side ${side}`, around(open, closed, boss.x + side * r * 0.85, boss.y + y + 1.5, boss.z, 3)]);
        }
        return list;
      }, QUALITIES);
      if (process.env.SHOW) console.log(out.join("\n"));
      for (const [what, share] of out) assert(share > 0.12, `${what}: only ${(share * 100).toFixed(1)}% of the picture there show it`);
    },
  },
  {
    name: "render:wind-up-for-every-eye", // also for eyes that cannot tell red from green, and without flicker that harms
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const list = [], flashes = [], moving = stateOfFoe;
        stateOfFoe = () => null;
        for (const light of ["day", "swarm"]) {
          for (const id of Object.keys(FOE_DEFS)) {
            __T.begin(4);
            Object.assign(G, { props: [], pots: [], chests: [], shrines: [], weapons: {}, spawnTimer: 1e6, finalSwarm: light === "swarm" });
            G.enemies = [];
            spawnFoe(id, G.player.x + 2, G.player.z - 6);
            const e = G.enemies[0], pics = {}, width = { ...LINE };
            camYaw = 0; camPitch = 0.5; camDist = 14;
            const picture = (name, change) => { Object.assign(e, { state: "chase", elite: false, flash: 0, windupTime: 0.7 }, change); pics[name] = shot(); };
            picture("calm", {});
            picture("light", { state: "windup", stateTimer: 0.7 });
            picture("red", { state: "windup", stateTimer: 0.25 });
            picture("elite", { elite: true });
            picture("hit", { flash: 0.12 });
            Object.assign(LINE, { width: 0, least: 0, most: 0 });
            picture("bare", {});
            Object.assign(LINE, width);
            G.enemies = [];
            const none = shot();
            // The outline of the foe: there it differs from the foe without one, and it is not that of the hero. Everybody stands
            // still here, because colours at the same place are compared
            const far = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]), ring = [];
            const c = projectToScreen(e.x, e.y + e.hTop / 2, e.z, engine.vp, 640, 360);
            for (let i = 0; i < none.length; i += 4) if (Math.abs(i / 4 % 640 - c.x) < 50 && Math.abs(359 - (i / 2560 | 0) - c.y) < 50 && far(pics.calm, pics.bare, i) > 60 && far(pics.calm, none, i) > 60) ring.push(i);
            for (const eye in EYES) for (const [a, b] of [["light", "calm"], ["red", "calm"], ["light", "red"], ["light", "elite"], ["red", "elite"], ["light", "hit"]]) {
              const d = ring.map((i) => apart(pics[a], i, pics[b], i, eye)).sort((x, y) => x - y);
              list.push([`${light}, ${id}, ${eye}: ${a} against ${b}`, d[d.length >> 1] || 0, ring.length]);
            }
          }
        }
        stateOfFoe = moving;
        // From how it starts to how it ends, for every length
        for (const windupTime of [0.2, 0.34, 0.5, 0.72, 0.8, 1, 1.3, 2.5]) {
          const looks = [];
          for (let t = 0; t <= windupTime; t += 1 / 240) looks.push(windupLook({ windupTime, stateTimer: windupTime - t }));
          const starts = looks.flatMap((l, i) => l === STATES.windupLight && looks[i - 1] !== l ? [i / 240] : []);
          flashes.push({ windupTime, first: looks[0] === STATES.windupLight, both: looks.includes(STATES.windup), least: Math.min(...starts.slice(1).map((t, i) => t - starts[i]), 9) });
        }
        return { list, flashes };
      });
      if (process.env.SHOW) console.log(out.list.join("\n"));
      for (const [what, d, n] of out.list) assert(d > 25 && n > 60, `${what}: ${d.toFixed(0)} at ${n} pixels`);
      for (const f of out.flashes) assert(f.first && f.both && f.least > 1 / 2 - 0.005, `a wind-up of ${f.windupTime} s: ${JSON.stringify(f)}`);
    },
  },
  {
    name: "render:zones-are-where-they-work", // walks to the edge of each and looks where the rules draw the line
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const result = {};
        // What putMark() is told
        const marks = (kind) => {
          const real = putMark, seen = [];
          putMark = (...args) => { if (args[1] === kind) seen.push({ x: args[2], z: args[3], inside: args[5], outside: args[6] }); real(...args); };
          try { renderScene(); } finally { putMark = real; }
          return seen;
        };
        const calm = () => { __T.begin(5); Object.assign(G, { props: [], pots: [], chests: [], spawnTimer: 1e6 }); };
        const stand = (x, z) => { Object.assign(G.player, { x, z, y: terrainHeight(x, z), vx: 0, vz: 0, hp: 100 }); stepGameplay(1 / 60); };
        const works = (zone, progress) => [-0.05, 0.05].map((d) => { stand(zone.x + zone.outside + d, zone.z); return progress() > 0; });
        calm();
        const shrine = G.shrines[0];
        result.shrine = works(marks(MARK.zone).find((m) => m.x === shrine.x), () => { const v = shrine.progress; shrine.progress = 0; return v; });
        calm();
        result.portal = works(marks(MARK.zone).find((m) => m.x === PORTAL_X && m.z === PORTAL_Z), () => { const v = G.portalProgress; G.portalProgress = 0; return v; });
        calm();
        summonMainBoss();
        G.altars = [{ x: PORTAL_X, z: PORTAL_Z + 15, y: 0, r: 4.2, progress: 0, done: false }];
        G.enemies = [];
        const [altar] = G.altars;
        result.altar = works(marks(MARK.zone).find((m) => m.z === altar.z), () => { const v = altar.progress; altar.progress = 0; return v; });
        // Burning ground: flames of any shape, so what counts is how much of the picture they cover, compared with the circle that burns
        calm();
        Object.assign(G, { shrines: [], altars: [], enemies: [], weapons: {}, mainBossSummoned: false });
        const p = G.player, r = 2;
        Object.assign(p, { x: 0, z: 0, y: terrainHeight(0, 0) });
        camYaw = 0; camPitch = 1.5; camDist = 14; shakeAmt = 0;
        const flames = [];
        for (let i = 0; i < 12; i++) {
          const h = { kind: "firepatch", x: 4, z: 3 - i * 0.4, y: 0, r, life: 0.9, maxLife: 1.4, tick: 9 };
          const at = (x, z) => projectToScreen(h.x + x, groundAt(h.x + x, h.z + z), h.z + z, engine.vp, 640, 360);
          G.hazards = [];
          const off = shot();
          G.hazards = [h];
          const on = shot(), middle = at(0, 0), side = at(r, 0), front = at(0, r);
          const seen = { all: 0, wide: 0, deep: 0 };
          for (let k = 0; k < on.length; k += 4) {
            if (Math.abs(on[k] - off[k]) + Math.abs(on[k + 1] - off[k + 1]) + Math.abs(on[k + 2] - off[k + 2]) < 40) continue;
            const x = Math.abs(k / 4 % 640 - middle.x) / Math.abs(side.x - middle.x), y = Math.abs(359 - Math.floor(k / 2560) - middle.y) / Math.abs(front.y - middle.y);
            seen.all++; seen.wide = Math.max(seen.wide, x); seen.deep = Math.max(seen.deep, y);
          }
          flames.push([seen.all / (Math.PI * Math.abs(side.x - middle.x) * Math.abs(front.y - middle.y)), seen.wide, seen.deep]);
        }
        result.flames = [0, 1, 2].map((k) => k ? Math.max(...flames.map((f) => f[k])) : flames.reduce((sum, f) => sum + f[0], 0) / flames.length);
        summonMainBoss();
        G.enemies = [];
        // The hero is stopped just before the bright line, which is 0.175 of the way from the inside of the ring to its outside
        G.altars = [];
        const [ring] = marks(MARK.border);
        stand(PORTAL_X, PORTAL_Z + 60);
        result.border = ring.inside + 0.175 * (ring.outside - ring.inside) - Math.hypot(G.player.x - ring.x, G.player.z - ring.z);
        return result;
      });
      for (const zone of ["shrine", "portal", "altar"]) assert.deepEqual(out[zone], [true, false], `${zone}: works 5 cm inside and outside of its edge`);
      const [area, wide, deep] = out.flames;
      if (process.env.SHOW) console.log(out.flames.join(" "));
      assert(area > 0.85 && area < 1.15, `burning ground: ${area.toFixed(2)} of the circle that burns`);
      assert(wide > 1.12 && deep > 1.12, `the longest flames reach ${wide.toFixed(2)} radii to the side and ${deep.toFixed(2)} to the front, are they cut off?`);
      assert(out.border > 0.5 && out.border < 1.5, `the hero is stopped ${out.border.toFixed(2)} m before the line`);
    },
  },
  {
    name: "render:nothing-covers-a-warning", // the hero's own fire and blasts lie below everything that hurts him, whatever came first
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        __T.begin(3);
        Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], spawnTimer: 1e6 });
        const p = G.player, y = terrainHeight(p.x, p.z);
        G.weapons = { aura: { level: 5 } };
        camYaw = 0; camPitch = 0.8; camDist = 20;
        const DANGER = {
          meteor: { kind: "meteor", x: p.x + 5, z: p.z, y, r: 4.5, life: 0.7, maxLife: 1.25 },
          lane: { kind: "lane", x: p.x + 5, z: p.z - 6, y, ang: 0, len: 12, width: 3, life: 0.4, maxLife: 0.8 },
          shockwave: { kind: "shockwave", x: p.x + 5, z: p.z, y, r: 4, maxR: 20, speed: 9, life: 1 },
        };
        const own = [];
        for (let i = 0; i < 9; i++) own.push({ kind: "firepatch", x: p.x + 1 + i, z: p.z + 0.5, y, r: 2, life: 1.2, maxLife: 1.4, tick: 9 });
        own.push({ kind: "blast", x: p.x + 8, z: p.z - 3, y, r: 4, life: 0.15, maxLife: 0.22 });
        const list = [];
        for (const [name, h] of Object.entries(DANGER)) {
          G.hazards = [h, ...own];
          const later = shot();
          G.hazards = [...own, h];
          const sooner = shot();
          G.hazards = [h];
          const alone = shot();
          // Dark and bright edge, in the middle of it and on the side where the fire is
          let kept = 0, all = 0;
          for (let i = -8; i <= 8; i++) {
            const v = i / 8 * 1.9 + 0.5, at = { meteor: [Math.sqrt(4.5 ** 2 - v * v) - 0.13, v], lane: [1.3, v], shockwave: [Math.sqrt(5.35 ** 2 - v * v) - 0.25, v] }[name];
            const s = projectToScreen(h.x + at[0], groundAt(h.x + at[0], p.z + v), p.z + v, engine.vp, 640, 360), k = ((359 - Math.round(s.y)) * 640 + Math.round(s.x)) * 4;
            all++;
            if (Math.abs(later[k] - alone[k]) + Math.abs(later[k + 1] - alone[k + 1]) + Math.abs(later[k + 2] - alone[k + 2]) < 40) kept++;
          }
          list.push([name, differ(later, sooner), kept / all]);
        }
        return list;
      });
      for (const [name, order, kept] of out) {
        assert.equal(order, 0, `${name}: it matters which came first`);
        assert(kept > 0.9, `${name}: only ${(kept * 100).toFixed(0)}% of its edge look as without the fire`);
      }
    },
  },
  {
    name: "render:foes-at-the-camera", // one sees through them what lies below, but their outline still says what they are about to do
    async run(env) {
      const said = [];
      for (const [shape, width, height] of [["landscape", 844, 390], ["portrait", 390, 844]]) {
        const { page } = await open(env, { frozen: true, context: { viewport: { width, height } } });
        const out = await page.evaluate(() => {
          const list = [], change = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
          let black; // the pixels of his outline at High
          for (const [name, values] of [["high", QUALITIES.high.values], ["low", QUALITIES.low.values], ["high without outlines", { ...QUALITIES.high.values, outline: "off" }], ["low without outlines", { ...QUALITIES.low.values, outline: "off" }]]) {
            useGraphics(values);
            __T.begin(4);
            Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
            const p = G.player, valley = MAPS["sunlit-valley"];
            useMap({ ...valley, path: { ...valley.path, amount: () => 0 } }); // grass: the path is as light as one of the outlines
            camYaw = 0; camPitch = 0.44; camDist = 17.5;
            spawnFoe("golem", p.x + 1, p.z + 10);
            const [golem] = G.enemies, foes = G.enemies, lane = { kind: "lane", x: golem.x, z: golem.z, y: golem.y, ang: Math.PI + 0.1, len: 14, width: 2.4, life: 0.5, maxLife: 0.72 };
            Object.assign(golem, { yaw: Math.PI, windupTime: 0.72 });
            const picture = (look, danger = true, solid = false) => {
              G.enemies = look ? foes : []; G.hazards = danger ? [lane] : [];
              if (look) Object.assign(golem, { elite: false, state: "chase", stateTimer: 0.72 }, look);
              if (solid) engine.isNear = () => false;
              try { return shot(); } finally { delete engine.isNear; }
            };
            const WINDUP = { state: "windup", stateTimer: 0.3 };
            // What he covers of the lane, and where one can still tell that there is a lane
            const empty = picture(null, false), marked = picture(null), hidden = picture(WINDUP, true, true), seen = picture(WINDUP), calm = picture(WINDUP, false);
            let mark = 0, covered = 0, left = 0;
            for (let i = 0; i < empty.length; i += 4) {
              if (change(empty, marked, i) < 60) continue;
              mark++;
              if (change(marked, hidden, i) < 30) continue;
              covered++;
              if (change(calm, seen, i) > 45) left++;
            }
            // The pixels where his outline has the colour that says something: are they still there?
            const lines = Object.entries({ red: [WINDUP, STATES.windup], light: [{ state: "windup", stateTimer: 0.5 }, STATES.windupLight], gold: [{ elite: true }, STATES.elite] }).map(([line, [look, state]]) => {
              const { glow, line: share } = state, is = (px, i) => glow.every((v, k) => Math.abs(px[i + k] - v * 255) < 45), dark = (px, i) => px[i] + px[i + 1] + px[i + 2] < 150;
              const before = picture(look, false, true), after = picture(look, false);
              state.line = 0.001; // the same outline, but dark
              const ink = picture(look, false, true);
              state.line = share;
              let n = 0, kept = 0;
              for (let i = 0; i < before.length; i += 4) if (dark(ink, i) && is(before, i)) { n++; if (is(after, i)) kept++; }
              return [line, n, kept / n];
            });
            // Without anything to say he has an outline all the same, or one would lose him. But a paler one: how dark is the place of his black one?
            const plain = picture({}, false), sum = (px, i) => px[i] + px[i + 1] + px[i + 2];
            if (!black) { black = []; const solid = picture({}, false, true); for (let i = 0; i < solid.length; i += 4) if (sum(solid, i) < 150) black.push([i, sum(empty, i) - sum(solid, i)]); }
            const ink = black.reduce((all, [i]) => all + sum(empty, i) - sum(plain, i), 0) / black.reduce((all, [, dark]) => all + dark, 0);
            // Shots that fly behind him: he stands nearer to the camera than they do
            const shots = ["arrow", "ember"].map((kind) => {
              const flying = [-1, 0, 1].map((x) => ({ kind, fromPlayer: false, x: golem.x + x, y: golem.y + 1.2, z: golem.z - 2, vx: 0, vy: 0, vz: 10, r: 0.65, life: 1, dmg: 1 }));
              const fly = (...with_) => { G.projectiles = flying; const px = picture(...with_); G.projectiles = []; return px; };
              const alone = fly(null, false), behind = fly({}, false, true), through = fly({}, false);
              let under = 0, tell = 0;
              for (let i = 0; i < alone.length; i += 4) if (change(empty, alone, i) >= 60 && change(alone, behind, i) >= 30) { under++; if (change(plain, through, i) > 25) tell++; }
              return [kind, under, tell / under];
            });
            // The crown of an elite goes with it
            golem.elite = true; G.enemies = foes; renderScene();
            const crown = engine.batchSize[models.crown.parts[0].mesh.id * PASSES + GLASSY];
            golem.elite = false;
            list.push({ name, covered: covered / mark, left: left / covered, lines, ink, shots, crown });
          }
          return list;
        });
        for (const { name, covered, left, lines, ink, shots, crown } of out) {
          const where = `${shape}, ${name}`;
          if (process.env.SHOW) console.log(where, `covered ${covered.toFixed(2)}, left ${left.toFixed(2)}, ink ${ink.toFixed(2)}`, lines.join(" "), shots.join(" "));
          assert(covered > 0.25, `${where}: he has to stand on the lane, but covers only ${(covered * 100).toFixed(0)}% of it`);
          assert(left > 0.5, `${where}: only ${(left * 100).toFixed(0)}% of the danger lane are left below a golem at the camera`);
          for (const [line, n, kept] of lines) assert(n > 1000 && kept > 0.95, `${where}: ${(kept * 100).toFixed(0)}% of ${n} pixels of his ${line} outline are left`);
          for (const [kind, n, tell] of shots) assert(n > 1000 && tell > 0.65, `${where}: ${(tell * 100).toFixed(0)}% of ${n} pixels tell of an ${kind} behind him`);
          assert(crown === 1, `${where}: the crown of an elite at the camera is solid`);
          assert(ink > 0.3 && ink < 0.8, `${where}: his outline is ${ink.toFixed(2)} times as dark as a solid one`);
        }
        said.push(`${shape}: ${out.map((o) => `${(o.left * 100).toFixed(0)}%`).join(" ")} of the lane are left below him`);
      }
      return said.join(", ");
    },
  },
  {
    name: "render:glass-changes-nothing-elsewhere", // effects and shots in front of solid foes stay, although a foe of their kind is like glass
    async run(env) {
      const { page } = await open(env, { frozen: true, context: { viewport: { width: 844, height: 390 } } });
      const out = await page.evaluate((names) => names.map((q) => {
        useGraphics(QUALITIES[q].values);
        __T.begin(4);
        Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
        const p = G.player;
        camYaw = 0; camPitch = 0.44; camDist = 17.5;
        for (const [x, z] of [[-3.5, 2.5], [2.2, 3.2], [0.2, 3.6], [4, 2], [-1.8, 3.4]]) spawnFoe("goblin", p.x + x, p.z + z);
        const far = G.enemies;
        G.enemies = []; spawnFoe("goblin", p.x + 5, p.z + 10);
        const near = G.enemies, slashes = [{ x: p.x, y: p.y + 1.15, z: p.z, yaw: 0, range: 6.2, life: 0.12, maxLife: 0.2 }];
        const shots = ["ember", "arrow"].map((kind, i) => ({ kind, fromPlayer: false, x: p.x + 1.4 - i * 2.4, y: p.y + 1, z: p.z + 5, vx: 0, vy: 0, vz: 10, r: 0.65, life: 1, dmg: 1 }));
        const picture = (glass, busy) => {
          G.enemies = glass ? [...far, ...near] : far;
          G.slashes = busy ? slashes : []; G.projectiles = busy ? shots : [];
          return shot();
        };
        const usual = picture(false, true), glass = picture(true, true), calm = picture(false, false), foe = picture(true, false), used = engine.hasGlass;
        const change = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        let seen = 0, other = 0;
        for (let i = 0; i < usual.length; i += 4) if (change(usual, calm, i) > 40 && change(calm, foe, i) === 0) { seen++; if (change(usual, glass, i) > 40) other++; }
        return { q, used, seen, other };
      }), QUALITIES);
      for (const { q, used, seen, other } of out) {
        assert(used && seen > 4000, `${q}: there has to be something to see, ${used} ${seen}`);
        assert(other < seen * 0.02, `${q}: ${other} of ${seen} pixels of the effects look different while a goblin is at the camera`);
      }
      return out.map(({ q, seen, other }) => `${q}: ${other} of ${seen} pixels differ`).join(", ");
    },
  },
  {
    name: "render:one-call-draws-body-and-line", // with an outline of its own for every mesh a crowd would take twice as many
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        __T.begin(4);
        Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
        camYaw = 0; camPitch = 0.5; camDist = 14;
        const calls = (outline, elite) => {
          useGraphics({ ...QUALITIES.low.values, outline });
          G.enemies = []; renderScene();
          const none = engine.drawCalls;
          for (const x of [-3, 0, 3]) spawnFoe("golem", G.player.x + x, G.player.z - 6, elite && x === 0);
          for (const e of G.enemies) e.elite = elite && e.x === G.player.x;
          renderScene();
          return engine.drawCalls - none;
        };
        const meshes = new Set(models.golem.parts.map((p) => p.mesh));
        return { meshes: meshes.size, lined: [...meshes].filter((mesh) => mesh.lined).length, on: calls("characters", false), off: calls("off", false), some: calls("off", true) };
      });
      // An elite has its line without outlines, too: then those with and those without one are two calls. And it wears a crown
      assert(out.lined > 2 && out.on === out.meshes && out.off === out.meshes && out.some === out.meshes + out.lined + 1, JSON.stringify(out));
    },
  },
  {
    name: "render:foes-become-glass-softly", slow: true, // nothing jumps when one comes near, and it costs no calls
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const list = [], { solid, thin } = GLASS, STEP = 0.004, START = 0.2; // where even the king is still solid
        aimSight = () => {}; // only the camera counts here
        for (const outline of ["characters", "off"]) {
          useGraphics({ ...QUALITIES.low.values, outline });
          for (const def of [...Object.values(FOE_DEFS), ...Object.values(BOSS_DEFS)]) {
            __T.begin(4);
            Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
            const p = G.player;
            camYaw = 0; camPitch = 0.44; camDist = 17.5;
            for (const [x, z] of def.role ? [[3, 1], [4, -0.5]] : [[0, 6.6], [0.3, 6.6 - def.radius * 0.9]]) if (def.role) addBoss(def, p.x + x, p.z + z, { phase: 1, shielded: false, stunTimer: 0 }); else spawnFoe(def.id, p.x + x, p.z + z, x > 0);
            // Two of them, one in front of the other. Nobody moves, but the place from which on they are glass comes over them
            let last = null, most = 0, many = 0, share = 0, first = 0;
            const calls = new Set();
            for (let from = START; from < 0.95; from += STEP) {
              GLASS.solid = from; GLASS.thin = from * thin / solid;
              const px = shot(), glassy = engine.batchSize.filter((_, i) => i % PASSES === GLASSY).reduce((a, b) => a + b, 0);
              calls.add(engine.drawCalls);
              if (last) {
                let n = 0;
                for (let i = 0; i < px.length; i += 4) { const d = Math.max(Math.abs(px[i] - last[i]), Math.abs(px[i + 1] - last[i + 1]), Math.abs(px[i + 2] - last[i + 2])); if (d > most) most = d; if (d > 20) n++; }
                share = Math.max(share, n / (px.length / 4));
              }
              if (glassy && !first) first = from;
              many = Math.max(many, glassy); last = px;
            }
            Object.assign(GLASS, { solid, thin });
            list.push({ name: `${def.id}, outlines: ${outline}`, outline, most, share, many, all: 2 * models[def.mesh].parts.length, first, calls: calls.size });
          }
        }
        return list;
      });
      if (process.env.SHOW) console.log(out);
      for (const { name, outline, most, share, many, all, first, calls } of out) {
        assert(many >= Math.min(9, all) && first > 0.21, `${name}: ${many} of its parts became glass, the first at ${first}`);
        // Thin outlines get wider pixel by pixel. Everything else changes little by little
        if (outline === "off") assert(share < 0.004, `${name}: ${(share * 100).toFixed(2)}% of the picture jump`); else assert(most <= 10, `${name}: a pixel jumps by ${most} of 255`);
        if (outline !== "off") assert.equal(calls, 1, `${name}: glass changes the number of draw calls`);
      }
    },
  },
  {
    name: "render:hero-behind-the-portal", slow: true, // start a run and hold W: after some five seconds he runs through the portal
    async run(env) {
      const said = [];
      for (const [shape, width, height] of SHAPES) {
        const { page } = await open(env, { frozen: true, context: { viewport: { width, height } } });
        const out = await page.evaluate(() => [false, true].map((follows) => {
          emptyMap(7);
          autoCam = follows; keys.KeyW = true;
          const now = [], before = [];
          for (let step = 0; step < 60 * 7.5; step++) {
            stepGameplay(1 / 60); passFxTime(1 / 60);
            if (step > 60 * 3.5 && step % 9 === 0) { now.push(heroShare()); before.push(unaware(heroShare)); }
          }
          autoCam = keys.KeyW = false;
          return { follows, at: G.player.z - PORTAL_Z, least: Math.min(...now), lost: before.filter((v) => v < 0.3).length * 9 / 60 };
        }));
        for (const { follows, at, least, lost } of out) {
          const where = `${shape}, ${follows ? "automatic" : "free"} camera`;
          assert(at < -14 && lost > 0.4, `${where}: he has to run behind the portal, but is at ${at.toFixed(1)}, and solid it would hide him for ${lost.toFixed(1)} s`);
          assert(least > 0.5, `${where}: only ${(least * 100).toFixed(0)}% of him can be seen`);
        }
        said.push(`${shape}: at least ${out.map(({ least }) => `${(least * 100).toFixed(0)}%`).join(" ")}`);
      }
      return said.join(", ");
    },
  },
  {
    name: "render:hero-is-never-hidden", slow: true, // by nothing that a map can have, and by no boss
    async run(env) {
      const said = [];
      for (const [shape, width, height] of SHAPES) {
        const { page } = await open(env, { frozen: true, context: { viewport: { width, height } } });
        const out = await page.evaluate(() => {
          const list = [], spot = (p, away) => { const z = p.z + away; return { x: p.x, z, y: terrainHeight(p.x, z) }; };
          // Right before him, and half-way to the camera if it is high enough there. Everything that a map has, also what the next one brings
          const things = {
            altar: (s, at) => { s.altars = [{ ...at, r: 4, progress: 0, done: false }]; }, usedAltar: (s, at) => { s.altars = [{ ...at, r: 4, progress: 1, done: true }]; },
            shrine: (s, at) => { s.shrines = [{ ...at, r: 4.5, progress: 0, used: false }]; },
            chest: (s, at) => { s.chests = [{ ...at, free: false, opened: false, ry: 0.4, bob: 0 }]; }, goldenChest: (s, at) => { s.chests = [{ ...at, free: true, opened: false, ry: 0.4, bob: 0 }]; },
          };
          for (const id in PROPS) PROP_MODELS[id].forEach((name, i) => { things[name] = (s, at) => {
            const kinds = PROP_MODELS[id];
            while (Math.floor(chance(at.x * 0.37 + at.z) * kinds.length) !== i) at.x += 0.001;
            s.props = [{ kind: id, ...at, sc: 1.3, r: PROPS[id].radius(1.3), ry: 0.7 }];
          }; });
          for (const def of [FOE_DEFS.golem, ...Object.values(BOSS_DEFS)]) things[def.id] = (s, at) => {
            if (def.role) addBoss(def, at.x, at.z, { phase: 1, shielded: false, stunTimer: 0 }); else spawnFoe(def.id, at.x, at.z);
            Object.assign(s.enemies[0], { x: at.x, z: at.z, y: at.y, yaw: Math.PI, atkCd: 99 });
          };
          for (const theme of ["day", "boss"]) for (const name in things) for (const [away, pitch] of [["near", 0.44], ["near", 0.25], ["far", 0.25]]) {
            const p = emptyMap(), rig = models[name] || models[({ usedAltar: "altar" })[name]] || models[(FOE_DEFS[name] || BOSS_DEFS[name]).mesh];
            if (theme === "boss") Object.assign(G, { mainBossSummoned: true, finalSwarm: true });
            camPitch = pitch;
            const wide = BOSS_DEFS[name] ? BOSS_DEFS[name].radius + 0.6 : Math.max(1.6, Math.min(2.2, rig.max[2] + 0.5));
            things[name](G, spot(p, away === "near" ? wide : 5.5));
            renderScene(); lighting.run = null; // the light of now, at once
            list.push([`${name}, ${away}, camera ${pitch}, ${theme}`, heroShare(), unaware(heroShare)]);
          }
          // Around the portal in the arena of the boss, on its steps and down the hill, with the camera on all sides
          for (const [x, z] of [[0, -4], [-3.4, -9], [4, -2.5], [-6.5, 0], [4.5, 2], [0, 4], [4, 8], [6, -8]]) for (let yaw = 0; yaw < 6.2; yaw += Math.PI / 4) {
            const p = emptyMap();
            Object.assign(G, { mainBossSummoned: true, finalSwarm: true }); camYaw = yaw;
            Object.assign(p, { x: PORTAL_X + x, z: PORTAL_Z + z, y: terrainHeight(PORTAL_X + x, PORTAL_Z + z) });
            renderScene(); lighting.run = null;
            list.push([`portal, ${x} ${z}, camera at ${yaw.toFixed(1)}`, heroShare(), unaware(heroShare)]);
          }
          { // the camera is inside the portal, whose red outline shows from everywhere
            const p = emptyMap();
            Object.assign(G, { mainBossSummoned: true, finalSwarm: true }); camYaw = Math.PI / 2; camDist = 9;
            Object.assign(p, { x: PORTAL_X - 8, z: PORTAL_Z, y: terrainHeight(PORTAL_X - 8, PORTAL_Z) });
            renderScene(); lighting.run = null;
            list.push(["camera in the portal", heroShare(), unaware(heroShare)]);
          }
          return list;
        });
        if (process.env.SHOW) for (const [what, now, before] of out) console.log(shape, what, now.toFixed(2), before.toFixed(2));
        for (const [what, now] of out) assert(now > 0.5, `${shape}, ${what}: only ${(now * 100).toFixed(0)}% of the hero can be seen`);
        const hidden = out.filter(([, , before]) => before < 0.3).length;
        assert(hidden > out.length * 0.35, `${shape}: solid, only ${hidden} of ${out.length} would hide him`);
        said.push(`${shape}: ${(Math.min(...out.map(([, now]) => now)) * 100).toFixed(0)}% at least`);
      }
      return said.join(", ");
    },
  },
  {
    name: "render:danger-behind-what-hides-the-hero", // warnings on the ground and enemy shots can be told through it
    async run(env) {
      const { page } = await open(env, { frozen: true, context: { viewport: { width: 844, height: 390 } } });
      const out = await page.evaluate((PRESETS) => PRESETS.flatMap((q) => [false, true].flatMap((boss) => ["portal", "tree", "altar", "pillar"].map((what) => {
        useGraphics(QUALITIES[q].values);
        const p = emptyMap(), change = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        if (boss) Object.assign(G, { mainBossSummoned: true, finalSwarm: true });
        if (what === "portal") { p.x = PORTAL_X; p.z = PORTAL_Z - 5; p.y = terrainHeight(p.x, p.z); }
        // He is in the gate, seen from the side: the shots are nearer to the camera than its middle, but behind the pillar
        if (what === "pillar") { p.x = PORTAL_X; p.z = PORTAL_Z; p.y = terrainHeight(p.x, p.z); camYaw = Math.PI / 2; }
        const at = { x: p.x, z: p.z + 3.5, y: terrainHeight(p.x, p.z + 3.5) };
        if (what === "tree") G.props = [{ kind: "tree", ...at, r: 1.2, sc: 1.2, ry: 1 }];
        if (what === "altar") G.altars = [{ ...at, r: 4, progress: 1, done: true }]; // a used one, without its own marks
        renderScene(); lighting.run = null;
        const lane = { kind: "lane", x: p.x - 1, z: p.z + 6, y: p.y, ang: Math.PI + 0.1, len: 14, width: 2.4, life: 0.5, maxLife: 0.72 };
        const enemyShot = (kind, x, y, z) => ({ kind, fromPlayer: false, x: p.x + x, y: p.y + y, z: p.z + z, vx: 0, vy: 0, vz: 10, r: 0.65, life: 1, dmg: 1 });
        const shots = what === "pillar" ? [-1.2, 0, 1.2].map((z) => enemyShot("ember", 0.6, 1.4, z)) : (what === "altar" ? [0.1] : [-1.4, 1.1]).flatMap((x) => [enemyShot("arrow", x, 0.9, 0.6), enemyShot("ember", x, 2, 0.6)]);
        const picture = (danger) => { G.hazards = danger === "lane" ? [lane] : []; G.projectiles = danger === "shots" ? shots : []; return shot(); };
        const places = [putPlaces, putPortalSwirl], free = (danger) => { putPlaces = putPortalSwirl = () => {}; try { return picture(danger); } finally { [putPlaces, putPortalSwirl] = places; } };
        return { where: `${what}, ${q}, ${boss ? "boss" : "day"}`, tell: ["lane", "shots"].map((danger) => {
          const none = free(), alone = free(danger), solid = [unaware(() => picture()), unaware(() => picture(danger))], now = [picture(), picture(danger)];
          let under = 0, told = 0;
          for (let i = 0; i < none.length; i += 4) if (change(none, alone, i) >= 60 && change(...solid, i) < 20) { under++; if (change(...now, i) > 25) told++; }
          return [danger, under, told / under];
        }) };
      }))), QUALITIES);
      // An orb between two trees, in front of one that is only just beginning to be like glass
      const between = await page.evaluate(() => {
        const p = emptyMap(), tree = (x, z) => ({ kind: "tree", x: p.x + x, z: p.z + z, y: terrainHeight(p.x + x, p.z + z), r: 1.2, sc: 1.1, ry: 1 });
        camPitch = 0.3; G.props = [tree(4.5, 2), tree(-0.6, 9)];
        const orb = { kind: "ember", fromPlayer: false, x: p.x + 4.6, y: p.y + 1.6, z: p.z + 4.6, vx: 0, vy: 0, vz: -9, r: 0.65, life: 1, dmg: 1 };
        const size = () => { const [without, withIt] = [[], [orb]].map((list) => { G.projectiles = list; return shot(); }); return differ(without, withIt, 20); };
        const now = size(), hiding = engine.sortedFloats.filter((v, i) => i % INSTANCE_WORDS === 14 && i < engine.stats.instances * INSTANCE_WORDS && v < 1).length;
        return { hiding, share: now / unaware(size) };
      });
      if (process.env.SHOW) { for (const { where, tell } of out) console.log(where, tell.join(" ")); console.log("between two trees", between); }
      assert(between.hiding > 1 && between.share > 0.95, `only ${(between.share * 100).toFixed(0)}% of an orb between two trees can be seen, ${between.hiding} parts are like glass`);
      for (const { where, tell } of out) for (const [danger, under, told] of tell) assert(under > 100 && told > 0.75, `${where}: ${(told * 100).toFixed(0)}% of ${under} pixels tell of the ${danger} behind it`);
      return `at least ${(Math.min(...out.flatMap(({ tell }) => tell.map((t) => t[2]))) * 100).toFixed(0)}% of what it covers`;
    },
  },
  {
    name: "render:hits-on-glass-are-calm", // a foe right before the hero gets a hit all the time, and through glass one sees the lines of all its parts
    async run(env) {
      const { page } = await open(env, { frozen: true, context: { viewport: { width: 195, height: 422 } } });
      const out = await page.evaluate(() => {
        const p = emptyMap();
        spawnFoe("golem", p.x, p.z + 2.5);
        const [golem] = G.enemies, { hit } = STATES, lit = () => { // how much of the picture its outline lights up
          golem.flash = 0.12;
          const seen = shot(); STATES.hit = { ...hit, line: 0, glow: STATES.usual.glow };
          try { return differ(seen, shot(), 40); } finally { STATES.hit = hit; }
        };
        const glass = lit(), used = engine.hasGlass;
        return { glass, used, solid: unaware(lit) };
      });
      assert(out.used && out.solid > 0.003 && out.glass === 0, `the outline of a golem like glass lights up when it is hit: ${JSON.stringify(out)}`);
    },
  },
  {
    name: "render:only-what-hides-the-hero", // becomes glass, and softly: no jump, no flicker behind a row of trees, and hardly any calls more
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate((PRESETS) => {
        const how = (rig) => { const batch = rig.parts[0].mesh.id * PASSES; return ["PLAIN", "LINED", "GLASSY", "WARNING", "HIDING"].filter((_, pass) => engine.batchSize[batch + pass]).join(); };
        const tree = (x, z, sc = 1.1) => ({ kind: "tree", x, y: terrainHeight(x, z), z, r: 1.2, sc, ry: 1 }), all = () => [...new Set(PROP_MODELS.tree.map((name) => how(models[name])).filter(Boolean))].join();
        const where = {};
        for (const [name, x, z] of [["before", 0, 3], ["beside", 5.5, 3], ["behind", 0, -3], ["near the camera, beside", 6, 9]]) { const p = emptyMap(); G.props = [tree(p.x + x, p.z + z)]; renderScene(); where[name] = all(); }
        { const p = emptyMap(); p.x = PORTAL_X; p.z = PORTAL_Z + 2.2; p.y = terrainHeight(p.x, p.z); renderScene(); where["portal behind him"] = how(models.bossPortal); }
        { // The swirl is there while the portal is like glass, and also when that is only a tree behind the portal
          const p = emptyMap(), swirl = engine.shapes.portal.id * PASSES; p.x = PORTAL_X; p.z = PORTAL_Z - 5; p.y = terrainHeight(p.x, p.z); renderScene();
          where.swirl = [PLAIN, HIDING].map((pass) => engine.batchSize[swirl + pass]).join();
          p.x = PORTAL_X + 9; p.z = PORTAL_Z - 5; p.y = terrainHeight(p.x, p.z); G.props = [tree(p.x, p.z + 3)]; renderScene();
          where["swirl beside him"] = [how(models.bossPortal), all(), ...[PLAIN, HIDING].map((pass) => engine.batchSize[swirl + pass])].join();
        }
        { const p = emptyMap(); G.pots = [{ x: p.x, y: p.y, z: p.z + 2.5, alive: true, r: 0.9 }]; renderScene(); where.pot = how(models.clayPot); }
        { const p = emptyMap(); spawnFoe("goblin", p.x, p.z + 1.6); renderScene(); where.goblin = how(models.goblin); }
        { // He dies high in the air, and a tree is before the place where his body comes down
          const p = emptyMap(); G.props = [tree(p.x, p.z + 2.6)]; p.y += 7; p.hp = 0;
          where["before one who falls"] = [0, 1].map((seconds) => { passFxTime(seconds); renderScene(); return all(); }).join();
        }

        // He runs along behind a row of trees and then behind the portal. How solid is each thing from picture to picture?
        const paths = {}, solidOf = (rig) => { const batch = rig.parts[0].mesh.id * PASSES + HIDING; return engine.batchSize[batch] ? engine.sortedFloats[engine.batchFrom[batch] * INSTANCE_WORDS + 14] : 1; };
        for (const [name, rig] of [["tree", null], ["portal", models.bossPortal]]) {
          const p = emptyMap(); let last = 1, most = 0, turns = 0, way = 0, least = 1;
          const trees = Array.from({ length: 6 }, (_, i) => tree(i * 4 - 10, 15.5));
          if (!rig) G.props = trees;
          const x0 = -14, z = rig ? PORTAL_Z - 5 : 12;
          for (let x = x0; x < -x0; x += 9 / 60) {
            Object.assign(p, { x, z, y: terrainHeight(x, z) });
            if (rig) renderScene(); else { G.props = [trees[2]]; renderScene(); } // the others are the same, one after the other
            const now = rig ? solidOf(rig) : Math.min(...PROP_MODELS.tree.map((n) => solidOf(models[n])));
            most = Math.max(most, Math.abs(now - last)); least = Math.min(least, now);
            if (now !== last && Math.sign(now - last) !== way) { turns++; way = Math.sign(now - last); }
            last = now;
          }
          paths[name] = { most, turns, least };
        }
        // The camera shakes, but not what is like glass
        const shaken = new Set();
        { const p = emptyMap(); G.props = [tree(p.x + 4.2, p.z + 3)]; for (let i = 0; i < 9; i++) { shakeAmt = i && 1.5; renderScene(); shaken.add(Math.min(...PROP_MODELS.tree.map((n) => solidOf(models[n])))); } shakeAmt = 0; }

        // What hops before him does not pulse. Of several like glass the furthest comes first, in whatever order they are put
        const hops = {}, real = solidity;
        for (const what of ["golden chest", "foe"]) {
          const p = emptyMap(), seen = new Set(), at = { x: p.x, z: p.z + (what === "foe" ? 5 : 2.3) }; at.y = terrainHeight(at.x, at.z);
          if (what === "foe") { spawnFoe("goblin", at.x, at.z); const e = G.enemies[0]; Object.assign(e, at, { yaw: Math.PI, atkCd: 99, scale: 1.75, def: { ...e.def, waddle: 0.4 } }); came.set(e, -1); }
          else G.chests = [{ ...at, free: true, opened: false, ry: 0, bob: 0 }];
          const rig = models[what === "foe" ? "goblin" : "goldenChest"], heights = new Set();
          solidity = (r, isFoe) => { const v = real(r, isFoe); if (r === rig) { seen.add(v); heights.add(target.y); } return v; };
          for (let bob = 0; bob < 3; bob += 0.3) { (G.enemies[0] || G.chests[0]).bob = bob; renderScene(); }
          solidity = real; hops[what] = { seen: [...seen], heights: heights.size };
        }
        // A long thin wall that stands across the line: both its ends are far away from that
        const p = emptyMap(), rig = { reach: 7, high: { midX: 0, midZ: 0, halfX: 6, halfZ: 0.2 }, min: [-6, 0, -0.2], max: [6, 5, 0.2] };
        renderScene(); place(p.x, p.y, p.z + 7, 0, Math.PI / 4, 0, 1);
        const wall = solidity(rig), order = [];
        { const p = emptyMap(), kind = (t) => Math.floor(chance(t.x * 0.37 + t.z) * PROP_MODELS.tree.length);
          G.props = [5, 2, 8, 3.5, 6.5].map((z) => { const t = tree(p.x, p.z + z); while (kind(t) !== 0) t.x += 0.001; return t; }); renderScene();
          const batch = models[PROP_MODELS.tree[0]].parts[0].mesh.id * PASSES + HIDING;
          for (let i = 0; i < engine.batchSize[batch]; i++) order.push(engine.sortedFloats[(engine.batchFrom[batch] + i) * INSTANCE_WORDS + 11] - p.z); }

        // Nobody moves, only the glass gets thinner. A beam, and shots in front of the tree and behind it, stay as they are
        const jumps = {}, calls = {};
        for (const q of PRESETS) {
          useGraphics(QUALITIES[q].values);
          const p = emptyMap();
          G.props = [tree(p.x, p.z + 4)];
          G.altars = [{ x: p.x + 1.5, z: p.z + 6, y: terrainHeight(p.x + 1.5, p.z + 6), r: 4, progress: 0, done: false }];
          G.projectiles = ["ember", "arrow"].flatMap((kind, i) => [1, 7].map((away) => ({ kind, fromPlayer: false, x: p.x + 0.8 - i * 1.6, y: p.y + 1, z: p.z + away, vx: 0, vy: 0, vz: 10, r: 0.65, life: 1, dmg: 1 })));
          let last = null, most = 0;
          for (let s = 1; s > GLASS.least; s -= 0.02) {
            solidity = (rig) => rig.name.startsWith("tree") || rig === models.altar ? s : 1;
            const px = shot();
            (calls[q] = calls[q] || []).push(engine.drawCalls);
            if (last) most = Math.max(most, differ(px, last, 14));
            last = px;
          }
          solidity = real; jumps[q] = most; calls[q] = [Math.min(...calls[q]), Math.max(...calls[q])];
        }
        return { where, paths, shaken: [...shaken], hops, wall, order, jumps, calls };
      }, QUALITIES);
      const { where, paths, shaken, hops, wall, order, jumps, calls } = out;
      if (process.env.SHOW) console.log(JSON.stringify(out));
      assert.deepEqual(where, { before: "HIDING", beside: "LINED", behind: "LINED", "near the camera, beside": "LINED", "portal behind him": "LINED", swirl: "0,1", "swirl beside him": "LINED,HIDING,1,0", pot: "LINED", goblin: "LINED", "before one who falls": "LINED,HIDING" });
      for (const name in paths) {
        const { most, turns, least } = paths[name];
        assert(least < 0.3 && turns === 2, `${name}: it has to become glass once and solid again, but changes ${turns} times, down to ${least}`);
        assert(most < 0.15, `${name}: from one picture to the next it changes by ${most.toFixed(2)}`);
      }
      assert(shaken.length === 1 && shaken[0] > 0.3 && shaken[0] < 0.95, `a tree flickers when the camera shakes: ${shaken}`);
      for (const what in hops) assert(hops[what].heights > 5 && hops[what].seen.length === 1 && hops[what].seen[0] > 0.3 && hops[what].seen[0] < 0.95, `the glass of a ${what} that hops pulses: ${JSON.stringify(hops[what])}`);
      assert(wall < 0.3, `a wall right across the line is ${wall.toFixed(2)} solid`);
      assert(order.length === 5 && order.every((z, i) => !i || z > order[i - 1]), `the furthest has to come first, but they come like this: ${order.map((z) => z.toFixed(1))}`);
      for (const q of QUALITIES) {
        assert(jumps[q] < 0.0005, `${q}: ${(jumps[q] * 100).toFixed(2)}% of the picture jump while a tree becomes glass`); // thin outlines get wider pixel by pixel
        // 5 of them are known: sprites and strips are drawn up to three times instead of once (behind it, what can hurt him, in front of it), arrows twice. 2 are spare
        assert(calls[q][1] - calls[q][0] <= 7, `${q}: glass takes ${calls[q][1] - calls[q][0]} draw calls more`);
      }
      return `${QUALITIES.map((q) => calls[q].join(" to ")).join(", ")} calls`;
    },
  },
  {
    name: "render:same-sight-in-every-setting", // how far one sees, and how far foes have an outline
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate((QUALITIES) => {
        // Without the richer colours of the high setting both have to be the same
        const plain = { saturation: 1, contrast: 1, corners: 0 }, { themes } = MAPS["sunlit-valley"], result = {};
        for (const q of QUALITIES) {
          __GAME__.setQuality(q);
          __T.begin(3);
          useMap({ ...MAPS["sunlit-valley"], themes: { ...themes, day: { ...themes.day, ...plain } } });
          Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
          const p = G.player;
          Object.assign(p, { x: 0, z: 40, y: terrainHeight(0, 40) });
          camYaw = 0; camPitch = 0.35; camDist = 17.5;
          const px = shot(), fog = Object.values(engine.programs).filter((o) => o.places.uFog).map((o) => [...engine.gl.getUniform(o.program, o.places.uFog)]);
          const ground = [];
          for (let z = -5; z > -60; z -= 5) for (let x = -20; x <= 20; x += 10) {
            const s = projectToScreen(x, groundAt(x, z), z, engine.vp, 640, 360), k = ((359 - Math.round(s.y)) * 640 + Math.round(s.x)) * 4;
            if (Math.hypot(x - PORTAL_X, z - PORTAL_Z) > 12) ground.push([px[k], px[k + 1], px[k + 2]]);
          }
          // A foe walks away: its outline has to be nearly gone before it ends. The hero has one, too, and would be counted
          const lines = [], hero = putHero;
          putHero = () => {};
          for (let d = 18; d < 50; d += 0.25) { // plus 16 to the camera
            G.enemies = [];
            spawnFoe("golem", 0, 40 - d);
            const e = G.enemies[0];
            const before = engine.look.lines.character, on = shot();
            engine.look.lines.character = 0;
            const off = shot();
            engine.look.lines.character = before;
            let ink = 0;
            for (let i = 0; i < on.length; i++) ink += Math.abs(on[i] - off[i]);
            lines.push([d + 16, ink]);
          }
          putHero = hero;
          // But one that says something is there at any distance
          const says = { elite: { elite: true }, "wind-up": { state: "windup", windupTime: 0.7, stateTimer: 0.7 }, last: { state: "windup", windupTime: 0.7, stateTimer: 0.25 } }, far = {};
          for (const [name, change] of Object.entries(says)) {
            G.enemies = [];
            spawnFoe("golem", 0, -18); // 74 m from the camera
            const e = Object.assign(G.enemies[0], change), on = shot(), width = { ...LINE };
            Object.assign(LINE, { width: 0, least: 0, most: 0 });
            const off = shot(), c = (Object.assign(LINE, width), projectToScreen(e.x, e.y + e.hTop / 2, e.z, engine.vp, 640, 360));
            let n = 0;
            for (let k = 0; k < on.length; k += 4) if (Math.abs(k / 4 % 640 - c.x) < 30 && Math.abs(359 - Math.floor(k / 2560) - c.y) < 30 && Math.abs(on[k] - off[k]) + Math.abs(on[k + 1] - off[k + 1]) + Math.abs(on[k + 2] - off[k + 2]) > 40) n++;
            far[name] = n;
          }
          const last = Math.max(...lines.map(([d, ink]) => ink ? d : 0));
          result[q] = { fog, ground, last, far, near: lines[0][1], end: Math.max(...lines.map(([d, ink]) => d > last - 3 ? ink : 0)) };
        }
        return { result, fog: MAP.fog };
      }, QUALITIES);
      const { high } = out.result, fog = [out.fog[0], Math.fround(1 / (out.fog[1] - out.fog[0]))];
      assert(high.ground.length > 40 && high.last > 45);
      for (const [q, seen] of Object.entries(out.result)) {
        if (process.env.SHOW) console.log(q, seen.far, seen.near, seen.end, seen.last);
        assert(seen.fog.length >= 4); for (const f of seen.fog) assert.deepEqual(f, fog, q);
        high.ground.forEach((c, i) => assert(c.every((v, k) => Math.abs(v - seen.ground[i][k]) <= 2), `the ground far away: ${c} and ${seen.ground[i]} (${q})`));
        assert(Math.abs(high.last - seen.last) < 0.3, `outlines end at ${high.last} and ${seen.last} m (${q})`);
        for (const what in seen.far) assert(seen.far[what] > 20, `the outline of a foe far away, ${what}: ${seen.far[what]} pixels (${q})`);
        assert(seen.near > 0 && seen.end < seen.near * 0.1, `an outline still has ${(seen.end / seen.near * 100).toFixed(0)}% of its strength 3 m before it ends (${q})`);
      }
    },
  },
  {
    name: "render:calm-far-ground", // blades of grass far away would flicker, and patches would stand in rows
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        __T.begin(3);
        Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
        Object.assign(G.player, { x: 0, z: 20, y: terrainHeight(0, 20) });
        camYaw = 0; camPitch = 1.45;
        const { ground } = engine, usual = { ...ground };
        const picture = (change, dist) => { camDist = dist; Object.assign(ground, usual, change); engine.mapVersion++; const px = shot(); Object.assign(ground, usual); return px; };
        const change = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length; };
        return [12, 44].map((dist) => ["blades", "patches"].map((what) => change(picture({}, dist), picture({ [what]: 0 }, dist))));
      });
      if (process.env.SHOW) console.log(out.join("  "));
      const [near, far] = out;
      assert(near[0] > 0.01 && far[0] === 0, `blades: ${near[0]} near, ${far[0]} far`);
      assert(near[1] > 0.5 && far[1] < near[1] * 0.5, `patches: ${near[1]} near, ${far[1]} far`);
    },
  },
  {
    name: "render:light-from-the-sun", // the side of a hill that faces it is the bright one
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const valley = MAPS["sunlit-valley"], list = [];
        for (const [axis, sun] of [["x", [1, 0.6, 0]], ["x", [-1, 0.6, 0]], ["z", [0, 0.6, 1]], ["z", [0, 0.6, -1]]]) {
          const map = { ...valley, height: (x, z) => -0.5 * Math.abs(axis === "x" ? x : z), path: undefined, rock: undefined, themes: { ...valley.themes, day: { ...valley.themes.day, sun } } };
          useMap(map); __T.begin(3); MAP = null; useMap(map);
          Object.assign(G, { props: [], pots: [], chests: [], shrines: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
          Object.assign(G.player, { x: 0, z: 0, y: 0 });
          camYaw = 0; camPitch = 1.4; camDist = 24;
          const px = shot(), light = (x, z) => { const s = projectToScreen(x, groundAt(x, z), z, engine.vp, 640, 360), k = ((359 - Math.round(s.y)) * 640 + Math.round(s.x)) * 4; return px[k] + px[k + 1] + px[k + 2]; };
          const side = (d) => { let sum = 0; for (let i = -3; i <= 3; i++) sum += axis === "x" ? light(d, i) : light(i, d); return sum / 7; };
          list.push([`${axis} ${sun}`, side(6 * (sun[0] + sun[2])) / side(-6 * (sun[0] + sun[2]))]);
        }
        return list;
      });
      if (process.env.SHOW) console.log(out.join("\n"));
      for (const [what, ratio] of out) assert(ratio > 1.08, `sun from ${what}: that side is ${ratio.toFixed(2)} times as bright as the other`);
    },
  },
  {
    name: "render:attack-and-clock", // what a pose is told about an attack, and the clock that everything drawn follows
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        __T.begin(3);
        G.enemies = [];
        spawnFoe("goblin", 3, 3);
        const e = G.enemies[0], attack = () => stateOfFoe(e, models.goblin).attack, seen = [];
        e.atkCd = 0.4; seen.push(attack());
        e.atkCd = 0; seen.push(attack());
        e.atkCd = 1; seen.push(attack()); // it has struck
        passFxTime(0.15); e.atkCd = 0.85; seen.push(+attack().toFixed(2));
        passFxTime(0.3); e.atkCd = 0.55; seen.push(attack());
        let most = 0;
        for (let i = 0; i < 700; i++) { passFxTime(1); most = Math.max(most, fxTime); }
        // In a run: whoever reaches the hero strikes at the time when he is hurt, others do not
        __T.begin(3);
        Object.assign(G, { props: [], pots: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
        const p = G.player, blows = [];
        spawnFoe("goblin", p.x + 4, p.z);
        spawnFoe("goblin", p.x + 9, p.z);
        G.enemies[1].speed = 0;
        for (let i = 0; i < 90; i++) {
          const { hp } = p;
          stepGameplay(1 / 60); passFxTime(1 / 60);
          const now = G.enemies.map((foe) => stateOfFoe(foe, models.goblin).attack);
          if (p.hp < hp) blows.push(now);
        }
        // And it can be seen: the club goes from above the head to the front
        const rig = models.goblin, club = rig.parts.find((part) => part.name === "club"), tip = (s) => { runPose(rig, { ...STANDING, memory: {}, ...s }); place(0, 0, 0, 0, 0, 0, 1); arrange(rig); const r = club.drawn; return [r[5] * 0.9 + r[7], r[9] * 0.9 + r[11]]; }; // height, and how far in front
        return { seen, most, now: fxTime, blows, club: [tip({ attack: 0 }), tip({ attack: 0.7 }), tip({ attack: 0.45 })] };
      });
      if (process.env.SHOW) console.log(JSON.stringify(out.blows), JSON.stringify(out.club));
      assert(out.blows.length >= 2);
      for (const [near, far] of out.blows) assert(near > 0.35 && near < 0.75 && far === 0, `at that time the blow is at ${near}, and that of a foe far away at ${far}`);
      const [ready, back, front] = out.club;
      assert(back[1] < ready[1] - 0.2 && front[0] < back[0] - 0.8 && front[1] > back[1] + 0.8, `the club: ${JSON.stringify(out.club)}`);
      assert.deepEqual(out.seen, [0, 0, 1, 0.63, 0]);
      assert(out.most < 600 && out.now >= 0, `graphics cards cannot count small steps of ${out.most} s`);
    },
  },
  {
    name: "render:nothing-is-left-behind", // on the graphics card, when maps, models and settings change
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const alive = {};
        for (const what of ["Buffer", "Texture", "Program", "Shader"]) {
          const proto = WebGLRenderingContext.prototype, create = proto["create" + what], remove = proto["delete" + what];
          alive[what] = 0;
          proto["create" + what] = function (...a) { alive[what]++; return create.apply(this, a); };
          proto["delete" + what] = function (o) { if (o && this === engine.gl) alive[what]--; return remove.call(this, o); };
        }
        engine.setup();
        const first = JSON.stringify(alive), valley = MAPS["sunlit-valley"];
        for (let i = 0; i < 4; i++) {
          useMap({ ...valley, radius: 60 + i });
          renderScene();
          models = buildAllModels(engine);
          renderScene();
        }
        __GAME__.setQuality(engine.quality);
        renderScene();
        return [first, JSON.stringify(alive)];
      });
      assert.equal(out[1], out[0]);
    },
  },
  {
    name: "render:every-pose", // of every model, and it leaves the state alone
    async run(env) {
      const { page } = await open(env);
      const wrong = await page.evaluate(() => {
        __T.begin(2);
        G.enemies = [];
        const bad = [];
        for (const def of [...Object.values(FOE_DEFS), ...Object.values(BOSS_DEFS)]) {
          const e = FOE_DEFS[def.id] ? (spawnFoe(def.id, 3, 3), G.enemies.at(-1)) : addBoss(def, 3, 3, { phase: 1, shielded: false, stunTimer: 0 });
          for (const change of [{ vx: 9 }, { state: "windup", stateTimer: 0.3, windupTime: 0.8 }, { state: "charge" }, { state: "stunned" }, { shielded: true }, { flash: 0.1 }, { slowTimer: 1 }, { atkCd: 5 }]) {
            Object.assign(e, { vx: 0, vz: 0, state: "chase", stateTimer: 0, shielded: false, flash: 0, slowTimer: 0, atkCd: 1 });
            renderScene();
            Object.assign(e, change);
            const before = JSON.stringify(e);
            renderScene();
            if (JSON.stringify(e) !== before) bad.push(`${def.id} was changed by drawing it`);
          }
        }
        for (const change of [{ vx: 9, walkPhase: 1 }, { grounded: false, vy: 3 }, { grounded: false, vy: -3 }, { sliding: true }, { flash: 0.1 }, { invuln: 1 }]) { Object.assign(G.player, change); renderScene(); }
        return [...bad, ...contentProblems];
      });
      assert.deepEqual(wrong, []);
    },
  },
  {
    name: "render:drawing-changes-nothing", // no chance and no clock in it, so the same moment always gives the same picture
    async run(env) {
      const { page } = await open(env);
      const wrong = await page.evaluate((SCENES) => {
        const bad = [], { random } = Math, { now } = performance;
        for (const name of SCENES) {
          stage(name);
          const before = JSON.stringify(G), first = shot();
          Math.random = () => { throw new Error("drawing uses Math.random()"); };
          performance.now = () => { throw new Error("drawing uses the clock"); };
          try { if (differ(first, shot())) bad.push(name + ": the second picture differs"); } finally { Math.random = random; performance.now = now; }
          if (JSON.stringify(G) !== before) bad.push(name + ": the state was changed");
        }
        return bad;
      }, SCENES);
      assert.deepEqual(wrong, []);
    },
  },
  {
    name: "render:looks-change-no-rules", // the same run with and without pictures: a boss who rises, foes like glass, and the end of the hero
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const run = (pictures) => {
          __T.begin(970);
          G.weapons = {}; G.player.hp = 60;
          spawnMiniBoss(1); summonMainBoss();
          const log = [];
          let step = 0, risen = 0, glassy = 0;
          for (; step < 60 * 90 && appMode === "play"; step++) {
            if (G.pendingLevelUps) G.pendingLevelUps = 0;
            stepGameplay(1 / 60); passFxTime(1 / 60);
            if (pictures && (step < 90 || step % 5 === 0)) { renderScene(); if (G.enemies.some((e) => rising(e) < 0)) risen++; if (engine.batchSize.some((n, i) => n && i % PASSES === GLASSY)) glassy++; }
            if (step % 60 === 0) log.push(JSON.stringify([G, camYaw, __T.simDraws]));
          }
          const end = JSON.stringify(G);
          for (let i = 0; i < 60; i++) { advance(1 / 60); if (pictures) renderScene(); }
          return { step, mode: appMode, log, end, after: JSON.stringify(G) === end, risen, glassy };
        };
        const a = run(true), b = run(false);
        return { steps: [a.step, b.step], modes: [a.mode, b.mode], differ: a.log.findIndex((t, i) => t !== b.log[i]), end: a.end === b.end, after: a.after && b.after, risen: a.risen, glassy: a.glassy };
      });
      const { steps, modes, differ: second, end, after, risen, glassy } = out;
      assert(risen > 20 && glassy > 20 && steps[0] > 120, `there has to be something to see: ${JSON.stringify(out)}`);
      assert.deepEqual(modes, ["end", "end"]);
      assert(steps[0] === steps[1] && second === -1 && end && after, `pictures change the run: ${JSON.stringify(out)}`);
      return `the hero falls after ${steps[0]} steps`;
    },
  },
  {
    name: "render:without-instancing", // on about 1 device in 5000. The picture has to be the same
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(([SCENES, PRESETS]) => [...PRESETS, "no outlines"].flatMap((q) => SCENES.map((name) => {
        useGraphics(QUALITIES[q]?.values || { ...QUALITIES.high.values, outline: "off" });
        setUse({ instancing: true });
        stage(name);
        if (name === "crowd") { const { x, z } = G.player; G.props.push({ kind: "tree", x: x + Math.sin(camYaw) * 3.5, z: z + Math.cos(camYaw) * 3.5, y: terrainHeight(x, z), r: 1.2, sc: 1.1, ry: 0 }); }
        const usual = shot(), few = engine.drawCalls, glassy = engine.batchSize.some((n, i) => n && i % PASSES === GLASSY);
        if (!(glassy && engine.isHiding) && name === "crowd") throw new Error("there have to be a foe and a tree like glass");
        setUse({ instancing: false });
        const single = shot(), many = engine.drawCalls;
        if (engine.instanced) throw new Error("it is still used");
        return [`${q}/${name}`, differ(usual, single, 2), many > few, colours(usual) > 150];
      })), [SCENES, QUALITIES]);
      if (process.env.SHOW) console.log(out.join("\n"));
      for (const [where, share, more, picture] of out) assert(share < 0.0005 && more && picture, `${where}: ${(share * 100).toFixed(2)}% of the picture differ, more draws ${more}, picture ${picture}`);
    },
  },
  {
    name: "render:nothing-visible-is-left-out", // the same picture with and without leaving out what is not in sight
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(([SCENES, QUALITIES]) => {
        const list = [];
        for (const q of QUALITIES) {
          __GAME__.setQuality(q);
          for (const name of SCENES) {
            stage(name);
            for (let i = 0; i < 6; i++) {
              camYaw = i * 1.05 + 0.3; camPitch = [0.44, 0.1, 1.1][i % 3]; camDist = [17.5, 7, 26][(i >> 1) % 3];
              engine.use.culling = true;
              const some = shot(), out = engine.stats.outOfSight, drawn = engine.stats.instances;
              engine.use.culling = false;
              list.push([`${q}/${name}/${i}`, differ(some, shot()), out, engine.stats.instances - drawn]);
              engine.use.culling = true;
            }
          }
        }
        return list;
      }, [SCENES, QUALITIES]);
      for (const [where, share] of out) assert.equal(share, 0, `${where}: ${(share * 100).toFixed(3)}% of the picture are missing`);
      for (const [where, , left, fewer] of out) if (/crowd|swarm|heavy|valley/.test(where)) assert(left > 30 && fewer >= left, `${where}: only ${left} things are left out`);
    },
  },
  {
    /* What isBallLost() promises: if something is lost in the fog, all ground under it is wholly in there. Else a mark that stands out over
       a crest would show whether it is drawn, which happens in one picture of many */
    name: "render:ground-under-what-is-lost",
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        shot();
        let seed = 5;
        const { pieces, half, pieceX, pieceZ } = engine.ground, most = half + 40, chance = () => (seed = seed * 16807 % 2147483647) / 2147483647, any = () => (chance() * 2 - 1) * most, out = { lost: 0, wrong: [] };
        const border = (v, size) => Math.round((v + half) / size) * size - half; // the next one between two pieces
        const awayFrom = (p) => Math.hypot(Math.max(0, Math.abs(p.x - engine.eyeX) - p.halfX), Math.max(0, Math.abs(p.z - engine.eyeZ) - p.halfZ));
        for (let n = 0; n < 300; n++) {
          engine.eyeX = n % 3 === 1 ? border(any(), pieceX) : any(); engine.eyeZ = n % 3 === 2 ? border(any(), pieceZ) : any(); engine.eyeY = 20;
          const near = pieces.filter((p) => awayFrom(p) <= engine.fogEnd);
          for (let k = 0; k < 60; k++) {
            const x = k % 3 === 1 ? border(any(), pieceX) : any(), z = k % 3 === 2 ? border(any(), pieceZ) : any(), radius = [0.3, 2, 6, 20][k % 4];
            if (!engine.isBallLost(x, 0, z, radius)) continue;
            out.lost++;
            const under = near.find((p) => Math.abs(p.x - x) < p.halfX + radius - 1e-6 && Math.abs(p.z - z) < p.halfZ + radius - 1e-6);
            if (under) out.wrong.push([engine.eyeX, engine.eyeZ, x, z, radius].map((v) => v.toFixed(2)).join(" "));
          }
        }
        return out;
      });
      assert(out.lost > 3000, `only ${out.lost} of 18000 are lost in the fog`);
      assert.equal(out.wrong.length, 0, `ground before the fog lies under something that is lost. Eye, place and radius: ${out.wrong.slice(0, 3).join(" | ")}`);
      return `${out.lost} of 18000 lost`;
    },
  },
  {
    /* At the rim and behind the portal one looks over the whole valley. A picture from there must not cost much more than one from the
       middle: what is lost in the fog is not drawn. And nobody can tell, not even where marks stand out over a crest in front of it */
    name: "render:lost-in-the-fog",
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const most = {}, other = [], left = [], valley = MAPS["sunlit-valley"];
        let triangles;
        engine.drawGround = function (first, end) { triangles += (end - first) / 3; return Engine.prototype.drawGround.call(this, first, end); };
        engine.drawInstances = function (mesh, from, count, indices = mesh.count) { triangles += indices / 3 * count; return Engine.prototype.drawInstances.call(this, mesh, from, count, indices); };
        // Pictures from there into the valley
        const from = (x, z, yaw, look) => {
          Object.assign(G.player, { x, z, y: terrainHeight(x, z) });
          for (let i = 0; i < 5; i++) { camYaw = yaw + (i - 2) * 0.3; camPitch = [0.44, 0.22, 0.6][i % 3]; look(`${Math.round(x)}, ${Math.round(z)}, ${i}`); }
        };
        const fromRim = (look) => { const r = ARENA_RADIUS - 3; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; from(Math.sin(a) * r, Math.cos(a) * r, a, look); } };
        const fromPortal = (look) => { for (const x of [-8, 0, 8]) from(x, PORTAL_Z - 8, Math.PI, look); };

        // Triangles, with all foes in front of the hero
        const count = (where) => () => {
          const p = G.player;
          G.enemies.forEach((e, i) => { const a = camYaw + (i % 9 - 4) * 0.12, r = 5 + i * 0.4; e.x = p.x - Math.sin(a) * r; e.z = p.z - Math.cos(a) * r; e.y = terrainHeight(e.x, e.z); });
          triangles = 0; shot();
          most[where] = Math.max(most[where] || 0, triangles);
        };
        __GAME__.setQuality("low");
        stage("final-swarm"); fromRim(count("rim")); fromPortal(count("portal"));
        stage("boss-swarm"); fromPortal(count("king"));

        // The same picture as with everything, with trees and marks all over the valley: at a crest a mark stands out by a pixel, before the fog behind it
        const compare = (where) => (view) => {
          triangles = 0;
          const some = shot(), few = triangles;
          engine.use.culling = false;
          triangles = 0;
          if (differ(some, shot())) other.push(`${where} ${view}`);
          engine.use.culling = true;
          left.push(few / triangles);
        };
        const spread = (n, turn, make) => Array.from({ length: n }, (_, i) => { const a = i * turn, r = Math.sqrt(i / n) * ARENA_RADIUS; return make(Math.sin(a) * r, Math.cos(a) * r); });
        const marks = () => {
          G.hazards = spread(200, 2.4, (x, z) => ({ kind: "meteor", x, z, r: 4, life: 1, maxLife: 2 }));
          G.props = spread(1200, 3.9, (x, z) => ({ kind: "tree", x, z, y: terrainHeight(x, z), r: 1, sc: 1, ry: x }));
        };
        stage("valley"); marks(); fromRim(compare("rim")); fromPortal(compare("portal"));
        // In the light of the final swarm fog and sky have other colours
        stage("final-swarm"); G.enemies = []; marks(); from(0, PORTAL_Z - 8, Math.PI, compare("portal, swarm")); from(ARENA_RADIUS - 3, 0, Math.PI / 2, compare("rim, swarm"));
        const swarm = G.finalSwarm;
        // So low that it glows down to the horizon
        const low = { ...valley, themes: { ...valley.themes, day: { ...valley.themes.day, sun: [0, 0.3, 1] } } };
        const real = useMap; useMap = () => real(low);
        stage("valley"); G.map = low; from(0, 3 - ARENA_RADIUS, Math.PI, compare("low sun")); from(20, 5 - ARENA_RADIUS, Math.PI, compare("low sun"));
        const sun = lighting.sun[1];
        useMap = real; delete engine.drawGround; delete engine.drawInstances;
        return { most, swarm, other, share: left.reduce((a, b) => a + b) / left.length, sun };
      });
      if (process.env.SHOW) console.log(out);
      assert(out.swarm && out.sun < 0.3, "it has to be the swarm, and then the sun has to be low");
      assert.deepEqual(out.other, [], "these pictures are others when nothing is left out");
      // Never more than 105000, which the benchmark allows for the fight with the king, see BUDGETS. These limits are 3% above what it takes now
      const LIMITS = { rim: 100000, portal: 100000, king: 102000 };
      for (const where in LIMITS) assert(out.most[where] <= LIMITS[where], `${where}: up to ${out.most[where]} triangles in the lowest setting`);
      return Object.entries(out.most).map(([where, n]) => `${where} ${(n / 1000).toFixed(1)}k`).join(", ") + " triangles at most";
    },
  },
  {
    name: "render:ground-in-pieces", // only those in sight are drawn, and nobody can tell: at the edge, over the ridge, from high and low, on every map
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const valley = MAPS["sunlit-valley"], result = {}, only = { shrines: { angles: [1], jitter: 0, dist: [12, 13] }, pots: { count: 0, dist: [1, 2], clear: 1 }, chests: { count: 0, dist: [1, 2], clear: 1 }, props: [] };
        const hilly = (radius) => ({ ...only, radius, portal: { x: 0, z: -radius * 0.6, arena: 10 }, height: (x, z) => rim(Math.sin(x * 0.08) * 4 + Math.cos(z * 0.06) * 5, Math.hypot(x, z), radius) });
        for (const [name, change] of Object.entries({ valley: {}, small: hilly(22), sandbox: hilly(150), huge: hilly(400) })) {
          const map = { ...valley, ...change }, use = () => { MAP = null; useMap(map); };
          use(); __T.begin(3); use();
          Object.assign(G, { map, spawnTimer: 1e6 });
          const { pieces, indices, vertices, size, half, square } = models.terrain, corners = new Float32Array(vertices), wide = VERTEX_BYTES / 4, side = size + 1, bad = [];
          // Every square is in one piece, cut in two as in groundAt(), and all of a piece is in its box
          const seen = new Set();
          let next = 0;
          for (const p of pieces) {
            if (p.first !== next) bad.push("a gap between two pieces");
            next = p.end;
            for (let i = p.first; i < p.end; i += 6) {
              const a = indices[i];
              seen.add(a);
              if ([a, a + side, a + side + 1, a, a + side + 1, a + 1].some((c, k) => indices[i + k] !== c)) bad.push("other triangles than those of groundAt()");
              for (const c of [a, a + 1, a + side, a + side + 1]) {
                const [x, y, z] = [0, 1, 2].map((k) => corners[c * wide + k]);
                if (Math.abs(x - p.x) > p.halfX + 1e-3 || Math.abs(y - p.y) > p.halfY + 1e-3 || Math.abs(z - p.z) > p.halfZ + 1e-3) bad.push("a corner outside of the box");
              }
            }
          }
          if (next !== indices.length || seen.size !== size * size) bad.push("squares are missing");
          // Pictures from everywhere, some of them from the start screen
          const all = indices.length / 3, views = [], p = G.player;
          let calls, triangles;
          engine.drawGround = function (first, end) { if (first !== end) { calls++; triangles += (end - first) / 3; } return Engine.prototype.drawGround.call(this, first, end); };
          for (let i = 0, n = name === "valley" ? 24 : 12; i < n; i++) {
            const a = i * 2.4, r = i % 2 ? ARENA_RADIUS - 1.5 : i / n * ARENA_RADIUS;
            Object.assign(p, { x: Math.sin(a) * r, z: Math.cos(a) * r }); p.y = terrainHeight(p.x, p.z);
            camYaw = a + [0, Math.PI, 1.3, 2.2][i >> 1 & 3]; camPitch = [0.44, 0.1, 1.2][i % 3]; camDist = [17.5, 40, 7, 26, 17.5][i % 5]; // from outside over the ridge, too
            appMode = i % 6 === 5 ? "start" : "play"; menuTime = i * 7;
            calls = triangles = 0;
            const some = shot(), now = [calls, triangles];
            engine.use.culling = false;
            const whole = shot();
            engine.use.culling = true;
            if (triangles - now[1] !== all) bad.push("not everything is drawn without culling");
            views.push([differ(some, whole), ...now]);
          }
          appMode = "play";
          delete engine.drawGround;
          const mean = (k) => views.reduce((sum, v) => sum + v[k], 0) / views.length;
          result[name] = { bad: [...new Set(bad)], other: views.findIndex((v) => v[0]), calls: mean(1), most: Math.max(...views.map((v) => v[1])), rows: new Set(pieces.map((p) => p.z)).size, share: mean(2) / all, size, half, square };
        }
        return result;
      });
      if (process.env.SHOW) console.log(out);
      for (const [map, { bad, other, most, rows }] of Object.entries(out)) {
        assert.deepEqual(bad, [], map);
        assert.equal(other, -1, `${map}: view ${other} is another picture without the pieces that are not in sight`);
        // One for each row, and more where a row reaches into the fog: that part of it is drawn later
        assert(most <= rows * 2, `${map}: ${most} calls for the ground, there are ${rows} rows of pieces`);
      }
      assert(out.valley.calls <= 7 && out.valley.most <= 16, `the ground of the valley takes ${out.valley.calls.toFixed(1)} calls, at most ${out.valley.most}`);
      assert(out.valley.share < 0.25 && out.huge.share < 0.1, `${(out.valley.share * 100).toFixed(0)}% of the valley are drawn, ${(out.huge.share * 100).toFixed(0)}% of a huge map`);
      return `valley: ${(out.valley.share * 100).toFixed(0)}% of the ground with ${out.valley.calls.toFixed(1)} calls`;
    },
  },
  {
    name: "render:marks-lie-on-the-ground", // the graphics card finds the same height as the drawn ground
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const result = {};
        for (const [map, change] of Object.entries({ valley: {}, small: { radius: 40, portal: { x: 0, z: -20, arena: 18 } }, flat: { height: () => 0 }, high: { height: (x, z) => 300 + x * 0.2 + Math.sin(z * 0.2) } })) {
          useMap({ ...MAPS["sunlit-valley"], ...change });
          __T.begin(1);
          MAP = null; useMap({ ...MAPS["sunlit-valley"], ...change });
          const g = models.terrain;
          // Asks the shader: every point becomes one pixel, whose colour is the error in 1/100 m around 128
          const { gl } = engine, n = 64;
          const program = engine.makeProgram("test", {
            attributes: ["aWhere", "aPixel"],
            vertex: `attribute vec3 aWhere; attribute vec2 aPixel; varying float vError; ${GLSL.height}
              void main() { vError = groundY(aWhere.xy) - aWhere.z; gl_Position = vec4(aPixel, 0.0, 1.0); gl_PointSize = 1.0; }`,
            fragment: "precision highp float; varying float vError; void main() { gl_FragColor = vec4(clamp(vError * 100.0 / 255.0 + 128.0 / 255.0, 0.0, 1.0), 0.0, 0.0, 1.0); }",
          }, ["VTF"]);
          const points = [];
          const feet = [];
          for (let i = 0; i < n * n; i++) {
            // Everywhere, also on the lines and corners of the grid
            const a = i * 2.39996, r = Math.sqrt(i / (n * n)) * (ARENA_RADIUS - 1.5);
            let x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (i % 4 === 1) x = Math.round((x + g.half) / g.square) * g.square - g.half;
            if (i % 4 === 2) { const c = Math.floor((x + g.half) / g.square) * g.square - g.half; z = Math.floor((z + g.half) / g.square) * g.square - g.half + (x - c); }
            points.push(x, z, groundAt(x, z), (i % n + 0.5) / n * 2 - 1, (Math.floor(i / n) + 0.5) / n * 2 - 1);
            feet.push(Math.abs(groundAt(x, z) - terrainHeight(x, z)));
          }
          gl.useProgram(program.program);
          engine.updatePrograms(); gl.useProgram(program.program); engine.setUniforms(program.uniforms.map);
          const buffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
          for (let i = 2; i < 9; i++) gl.disableVertexAttribArray(i);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
          gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
          engine.instanced.vertexAttribDivisorANGLE(1, 0);
          gl.viewport(0, 0, n, n); gl.disable(gl.DEPTH_TEST);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.drawArrays(gl.POINTS, 0, n * n);
          const px = new Uint8Array(n * n * 4);
          gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
          let far = 0;
          for (let i = 0; i < px.length; i += 4) far = Math.max(far, Math.abs(px[i] - 128));
          feet.sort((a, b) => a - b);
          result[map] = { card: far, feet: feet[Math.floor(feet.length * 0.98)], worst: feet.at(-1), error: gl.getError() };
          engine.setup();
        }
        return result;
      });
      for (const [map, { card, feet, worst, error }] of Object.entries(out)) {
        assert.equal(error, 0, map);
        assert(card <= 1, `${map}: the graphics card is ${card} cm beside the drawn ground`);
        // Squares of 2 m cannot follow every bend of height(x, z)
        assert(feet < 0.1 && worst < 0.4, `${map}: feet are ${worst.toFixed(2)} m above or below the drawn ground, in 2% of all places more than ${feet.toFixed(2)}`);
      }
    },
  },
  {
    name: "render:marks-do-not-sink", // seen from above, no part of a mark is covered by the ground
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        __T.begin(4);
        G.props = []; G.pots = []; G.chests = []; G.shrines = []; G.spawnTimer = 1e6;
        const list = [], { gl } = engine, enable = gl.enable;
        for (const [x, z] of [[40, 10], [-38, 22], [20, -45], [-50, -20], [60, 30]]) {
          G.player.x = x; G.player.z = z; G.player.y = terrainHeight(x, z);
          G.hazards = [{ kind: "meteor", x: x + 5, z, y: 0, r: 4.5, life: 0.01, maxLife: 1.2 }, { kind: "lane", x: x - 4, z: z - 8, ang: 0.3, len: 16, width: 3, life: 0.4, maxLife: 0.8 }, { kind: "shockwave", x, z, r: 9, maxR: 20, speed: 9, life: 1 }];
          for (const pitch of [1.45, 0.8]) {
            camPitch = pitch; camDist = 26; camYaw = 0.4;
            const usual = shot();
            // Marks in front of everything
            const { drawMarks } = Engine.prototype;
            engine.drawMarks = function () { this.canBend = false; gl.disable(gl.DEPTH_TEST); drawMarks.call(this); this.canBend = true; };
            const over = shot();
            delete engine.drawMarks;
            G.hazards.push(...G.hazards.splice(0).map((h) => ({ ...h, delay: 1 }))); // none
            const none = shot();
            for (const h of G.hazards) delete h.delay;
            list.push([`${x}, ${z} from ${pitch}`, differ(usual, over, 4) / differ(over, none, 4)]);
          }
        }
        return list;
      });
      // From the side a hill may hide some of it, that is right
      for (const [where, share] of out) assert(share < (where.endsWith("1.45") ? 0.005 : 0.05), `${where}: ${(share * 100).toFixed(1)}% of the marks are under the ground`);
    },
  },
  {
    name: "render:warnings-can-be-seen", // on every ground, in every light and graphics setting, and with or without height texture
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate((QUALITIES) => {
        const lab = (r, g, b) => {
          const [x, y, z] = [r, g, b].map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          const f = (t) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
          const X = f((0.4124 * x + 0.3576 * y + 0.1805 * z) / 0.9505), Y = f(0.2126 * x + 0.7152 * y + 0.0722 * z), Z = f((0.0193 * x + 0.1192 * y + 0.9505 * z) / 1.089);
          return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
        };
        const far = (px, i, qx, j) => { const a = lab(px[i], px[i + 1], px[i + 2]), b = lab(qx[j], qx[j + 1], qx[j + 2]); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
        const GROUNDS = { grass: [0, 0], path: [1, 0], rock: [0, 1] };
        const HAZARDS = {
          meteor: { kind: "meteor", r: 4.5, life: 1, maxLife: 1.25 }, lane: { kind: "lane", ang: 0.5, len: 14, width: 2.4, life: 0.7, maxLife: 0.72 },
          shockwave: { kind: "shockwave", r: 5, maxR: 24, speed: 14, life: 1.2 },
        };
        const list = [];
        for (const q of QUALITIES) {
          for (const bend of [true, false]) {
            __GAME__.setQuality(q);
            setUse({ heightTexture: bend });
            // The ground of each map, all of it grass, path or rock
            for (const map of Object.values(MAPS)) for (const [ground, [path, rock]] of Object.entries(GROUNDS)) {
              if (ground !== "grass" && !map[ground]) continue;
              const only = { ...map, path: map.path && { ...map.path, amount: () => path }, rock: map.rock && { ...map.rock, amount: () => rock } };
              useMap(only);
              for (const light of ["day", "swarm", "boss"]) {
                __T.begin(6);
                useMap(only);
                Object.assign(G, { props: [], pots: [], chests: [], shrines: [], weapons: {}, finalSwarm: light !== "day", mainBossSummoned: light === "boss", spawnTimer: 1e6 });
                camYaw = 0.2; camPitch = 0.75; camDist = 17.5;
                const none = shot();
                for (const [kind, hazard] of Object.entries(HAZARDS)) {
                  const h = { ...hazard, x: kind === "lane" ? -3 : 0, z: kind === "lane" ? -9 : -2 };
                  h.y = terrainHeight(h.x, h.z);
                  G.hazards = [h];
                  const px = shot(), w = engine.canvas.width, H = engine.canvas.height;
                  G.hazards = [{ ...h, life: 0.01 }];
                  const late = kind === "shockwave" ? null : shot(); // the others fill up until they strike
                  G.hazards = [];
                  // All the ground that it covers, except below the hero: how different is it from before?
                  const inside = [], edge = [], clock = [];
                  const pixel = (x, z) => { const p = projectToScreen(x, groundAt(x, z), z, engine.vp, w, H), X = Math.round(p.x), Y = H - 1 - Math.round(p.y); return X < 6 || Y < 6 || X > w - 6 || Y > H - 6 ? -1 : (Y * w + X) * 4; };
                  const hero = (x, z) => Math.hypot(x, z) < 3;
                  const test = (x, z, into) => { const i = pixel(x, z); if (i >= 0 && !hero(x, z)) into(i); };
                  const fill = (i) => { inside.push(far(px, i, none, i)); if (late) clock.push(far(late, i, px, i)); };
                  // Dark and bright side by side: the largest difference around that point
                  const contrast = (i) => { let most = 0; for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) most = Math.max(most, far(px, i, px, i + (y * w + x) * 4)); edge.push(most); };
                  if (kind === "lane") {
                    const at = (u, v) => [h.x + Math.sin(h.ang) * v + Math.cos(h.ang) * u, h.z + Math.cos(h.ang) * v - Math.sin(h.ang) * u];
                    for (let v = 1; v < h.len; v += 0.5) { for (let u = -0.8; u <= 0.8; u += 0.4) test(...at(u, v), fill); for (const u of [-1.2, 1.2]) test(...at(u, v), contrast); }
                  } else {
                    const R = kind === "meteor" ? h.r : h.r + 1.35;
                    for (let a = 0; a < 6.28; a += 0.1) {
                      const at = (r) => [h.x + Math.sin(a) * r, h.z + Math.cos(a) * r];
                      for (const r of kind === "meteor" ? [1, 2, 3, 4] : [h.r - 0.8, h.r - 0.2, h.r + 0.3, h.r + 0.7, h.r + 1]) test(...at(r), fill);
                      test(...at(R - 0.05), contrast);
                    }
                  }
                  const low = (v) => v.sort((a, b) => a - b)[Math.floor(v.length * 0.05)];
                  let covered = 0;
                  for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - none[i]) + Math.abs(px[i + 1] - none[i + 1]) + Math.abs(px[i + 2] - none[i + 2]) > 12) covered++;
                  list.push({ where: `${q}/${bend ? "bent" : "flat"}/${ground}/${light}/${kind}/${map.id}`, fill: low(inside), edge: low(edge), clock: late && low(clock), n: [inside.length, edge.length], covered });
                }
              }
            }
          }
        }
        return list;
      }, QUALITIES);
      if (process.env.SHOW) console.log(out.map((x) => `${x.where.padEnd(50)} fill ${x.fill.toFixed(0)} edge ${x.edge.toFixed(0)} clock ${x.clock?.toFixed(0)} ${x.n} ${x.covered}`).join("\n"));
      // Measured as CIE76. 20 is a difference that nobody overlooks, black and white are 100 apart
      for (const { where, fill, edge, clock, n } of out) {
        assert(n[0] > 30 && n[1] > 20, `${where}: too few points in the picture (${n})`);
        if (!where.includes("/flat/")) assert(fill > 20, `${where}: 5% of its area differ from the ground by only ${fill.toFixed(1)}`);
        assert(edge > (where.includes("/flat/") ? 15 : 35), `${where}: 5% of its edge have a contrast of only ${edge.toFixed(1)}`);
        assert(clock === null || clock > 7, `${where}: when it strikes, 5% of its area differ from its beginning by only ${clock?.toFixed(1)}`);
      }
      // The same size in every setting
      for (const a of out.filter((x) => x.where.startsWith("high/"))) for (const q of QUALITIES) {
        const b = out.find((x) => x.where === a.where.replace("high", q));
        assert(Math.abs(a.covered / b.covered - 1) < 0.04, `${a.where}: covers ${a.covered} pixels, with ${q} graphics ${b.covered}`);
      }
    },
  },
  {
    name: "render:warnings-for-every-eye", // for some the filling has the colour of the grass. The edges remain, and the lines on what the clock of a circle has filled
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate((QUALITIES) => {
        const list = [], w = engine.canvas.width, H = engine.canvas.height;
        const pixel = (x, z) => { const p = projectToScreen(x, groundAt(x, z), z, engine.vp, w, H); return ((H - 1 - Math.round(p.y)) * w + Math.round(p.x)) * 4; };
        const low = (v) => v.sort((a, b) => a - b)[Math.floor(v.length * 0.05)];
        for (const q of QUALITIES) for (const map of Object.values(MAPS)) for (const [ground, [path, rock]] of Object.entries({ grass: [0, 0], path: [1, 0], rock: [0, 1] })) {
          if (ground !== "grass" && !map[ground]) continue;
          __GAME__.setQuality(q);
          const only = { ...map, path: map.path && { ...map.path, amount: () => path }, rock: map.rock && { ...map.rock, amount: () => rock } };
          for (const light of ["day", "swarm", "boss"]) {
            useMap(only);
            __T.begin(6);
            useMap(only);
            Object.assign(G, { props: [], pots: [], chests: [], shrines: [], weapons: {}, finalSwarm: light !== "day", mainBossSummoned: light === "boss", spawnTimer: 1e6 });
            camYaw = 0.2; camPitch = 0.75; camDist = 17.5;
            // Left of the hero and right of him, about to strike. at(along, across): a place on the mark
            const spots = {
              meteor: { hazard: { kind: "meteor", x: -6, z: -3, r: 4.5, life: 0.01, maxLife: 1.25 }, at: (a, r) => [-6 + Math.sin(a) * r, -3 + Math.cos(a) * r] },
              lane: { hazard: { kind: "lane", x: 5, z: -7, ang: 0, len: 12, width: 2.4, life: 0.01, maxLife: 0.72 }, at: (v, u) => [5 + u, -7 + v] },
            };
            G.hazards = Object.values(spots).map(({ hazard }) => ({ ...hazard, y: terrainHeight(hazard.x, hazard.z) }));
            const px = shot();
            for (const h of G.hazards) h.life = h.maxLife / 2;
            const early = shot();
            for (const [kind, { at }] of Object.entries(spots)) for (const eye in EYES) {
              // The strongest contrast between places that are up to 25 cm apart, on the way from one to the other
              const contrast = (from, to, px) => {
                const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.05), row = Array.from({ length: n + 1 }, (_, i) => pixel(lerp(from[0], to[0], i / n), lerp(from[1], to[1], i / n)));
                let most = 0;
                for (let i = 0; i <= n; i++) for (let j = i + 1; j <= Math.min(n, i + 5); j++) most = Math.max(most, apart(px, row[i], px, row[j], eye));
                return most;
              };
              const edge = [], lines = [], rest = [];
              if (kind === "meteor") {
                for (let a = 0; a < 6.28; a += 0.1) { edge.push(contrast(at(a, 3.9), at(a, 4.7), px)); rest.push(contrast(at(a, 2.7), at(a, 3.7), early)); } // half of it is filled then
                for (let u = -2; u <= 2; u += 0.5) for (let v = -2; v <= 2; v += 0.5) lines.push(contrast([-6 + u - 0.35, -3 + v - 0.35], [-6 + u + 0.35, -3 + v + 0.35], px)); // across the lines, from one to the next
              } else for (let v = 1; v < 11; v += 0.25) for (const side of [-1, 1]) edge.push(contrast(at(v, side * 0.8), at(v, side * 1.35), px));
              list.push({ where: `${q}/${ground}/${light}/${kind}/${map.id}/${eye}`, edge: low(edge), lines: kind === "meteor" ? low(lines) : null, rest: kind === "meteor" ? rest.sort((a, b) => a - b)[rest.length >> 1] : null });
            }
          }
        }
        return list;
      }, QUALITIES);
      if (process.env.SHOW) console.log(out.map((x) => `${x.where.padEnd(50)} edge ${x.edge.toFixed(0)} lines ${x.lines?.toFixed(0)} rest ${x.rest?.toFixed(0)}`).join("\n"));
      for (const { where, edge, lines, rest } of out) {
        assert(edge > 35, `${where}: 5% of its edge have a contrast of only ${edge.toFixed(1)}`);
        assert(lines === null || lines > 10, `${where}: 5% of the lines on it have a contrast of only ${lines?.toFixed(1)}`);
        assert(rest === null || rest < lines / 2, `${where}: the part that is not filled yet has a contrast of ${rest?.toFixed(1)}, the lines of ${lines?.toFixed(1)}: they do not say when`);
      }
    },
  },
  {
    name: "render:without-height-texture", // on about 1 device in 2500 marks are flat, but they are there and never under the ground
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate((SCENES) => SCENES.map((name) => {
        setUse({ heightTexture: true });
        stage(name);
        const usual = shot();
        setUse({ heightTexture: false });
        if (engine.canBend) throw new Error("it is still used");
        const flat = shot();
        return [name, differ(usual, flat, 20), colours(flat) > 150];
      }), SCENES);
      // Only marks may look different
      for (const [name, share, picture] of out) assert(picture && share < 0.12, `${name}: ${(share * 100).toFixed(1)}% of the picture differ`);
      assert(out.some(([, share]) => share > 0), "nothing differs, is the fallback used?");

      // The edge of the boss arena, 76 m across, is where it belongs all around
      const edge = await page.evaluate(() => [0, 1.5, 3, 4.5].map((yaw) => {
        __T.begin(3);
        Object.assign(G, { props: [], pots: [], chests: [], shrines: [], weapons: {}, spawnTimer: 1e6 });
        summonMainBoss();
        Object.assign(G, { enemies: [], altars: [] });
        const x = PORTAL_X - Math.sin(yaw) * 24, z = PORTAL_Z - Math.cos(yaw) * 24;
        Object.assign(G.player, { x, z, y: terrainHeight(x, z) });
        camYaw = yaw + Math.PI; camPitch = 0.5; camDist = 17.5; shakeAmt = 0;
        // In one row without gaps
        const mark = putMark, pieces = [];
        setUse({ heightTexture: false });
        putMark = (mesh, ...more) => { if (mesh === engine.marks.arc) pieces.push(more[3]); mark(mesh, ...more); };
        renderScene();
        putMark = mark;
        const gap = Math.max(...pieces.map((a, i) => (i ? a : a + 2 * Math.PI) - pieces.at(i - 1)));
        const real = putRing, [usual, flat] = [true, false].map((heightTexture) => {
          setUse({ heightTexture });
          const on = shot();
          putRing = () => {};
          const off = shot();
          putRing = real;
          return Uint8Array.from({ length: on.length / 4 }, (_, i) => Math.abs(on[i * 4] - off[i * 4]) + Math.abs(on[i * 4 + 1] - off[i * 4 + 1]) + Math.abs(on[i * 4 + 2] - off[i * 4 + 2]) > 40 ? 1 : 0);
        });
        let both = 0, any = 0;
        usual.forEach((v, i) => { both += v & flat[i]; any += v | flat[i]; });
        return [any, both / any, gap / ARC];
      }));
      for (const [, , gap] of edge) assert(Math.abs(gap - 1) < 1e-6, `the edge of the arena has a gap of ${gap} pieces`);
      for (const [pixels, share] of edge) assert(pixels > 500 && share > 0.5, `the edge of the arena: ${(share * 100).toFixed(0)}% of ${pixels} pixels are the same`);
    },
  },
  {
    name: "render:graphics-setting", // changing it in the middle of a run
    async run(env) {
      const { page } = await open(env, { ...frozen, smooth: true });
      const out = await page.evaluate(() => {
        stage("crowd");
        const seen = {}, first = shot(), canvas = engine.canvas, { gl } = engine;
        const picture = (name) => { seen[name] = [engine.gl.getContextAttributes().antialias, engine.drawCalls, document.querySelectorAll("#gl-canvas").length, engine.canvas === document.getElementById("gl-canvas"), glCanvas === engine.canvas]; };
        picture("high");
        const attributes = gl.getContextAttributes();
        __GAME__.setQuality("low");
        const low = shot();
        picture("low");
        seen.replaced = [engine.canvas !== canvas, gl.isContextLost(), engine.lost, colours(low) > 150];
        __GAME__.setQuality("high");
        const again = shot();
        picture("again");
        seen.same = differ(first, again);
        __GAME__.setQuality("high");
        seen.kept = engine.canvas === glCanvas && differ(first, shot()) === 0;
        return { ...seen, alpha: attributes.alpha, stencil: attributes.stencil, shine: attributes.preserveDrawingBuffer, errors: document.querySelectorAll("#fatal-error").length };
      });
      const { high, low, again } = out;
      assert.deepEqual([high[0], low[0], again[0]], [true, false, true], "smooth edges");
      assert(low[1] < high[1] && again[1] === high[1], `draws: ${high[1]}, ${low[1]}, ${again[1]}`);
      for (const x of [high, low, again]) assert.deepEqual(x.slice(2), [1, true, true], "one canvas, and everybody knows it");
      assert.deepEqual(out.replaced, [true, true, false, true]);
      assert.deepEqual([out.same, out.kept, out.alpha, out.stencil, out.shine, out.errors], [0, true, false, false, false, 0]);
    },
  },
  {
    name: "render:no-second-canvas", // smooth edges need a new one. If there is none that works, the run goes on with the old one
    async run(env) {
      const { page, errors } = await open(env, { ...frozen, smooth: true });
      const out = await page.evaluate(() => {
        stage("crowd");
        const canvas = engine.canvas, { gl } = engine, { getContext } = HTMLCanvasElement.prototype, seen = {};
        const state = () => [engine.canvas === canvas, document.getElementById("gl-canvas") === engine.canvas, glCanvas === engine.canvas, gl.isContextLost(), colours(shot()) > 150, engine.look.lines.thing > 0 === (engine.quality === "high")];
        const high = engine.drawCalls = (shot(), engine.drawCalls);
        HTMLCanvasElement.prototype.getContext = function (type, ...more) { return /webgl/.test(type) ? null : getContext.call(this, type, ...more); };
        __GAME__.setQuality("low");
        seen.refused = [...state(), engine.drawCalls < high];
        HTMLCanvasElement.prototype.getContext = getContext;
        __GAME__.setQuality("high");
        seen.back = [...state(), engine.drawCalls === high];
        // It gives one that is lost at once, one that breaks half-way, and one that is lost half-way
        HTMLCanvasElement.prototype.getContext = function (type, ...more) {
          const made = getContext.call(this, type, ...more);
          if (/webgl/.test(type)) made.getExtension("WEBGL_lose_context").loseContext();
          return made;
        };
        __GAME__.setQuality("low");
        seen.dead = [...state(), engine.drawCalls < high];
        HTMLCanvasElement.prototype.getContext = getContext;
        __GAME__.setQuality("high");
        for (const [name, breaks] of [["broken", () => { throw new Error("test: no memory"); }], ["halfway", () => engine.gl.getExtension("WEBGL_lose_context").loseContext()]]) {
          engine.sendTerrain = breaks;
          __GAME__.setQuality("low");
          delete engine.sendTerrain;
          seen[name] = [...state(), engine.drawCalls < high];
          __GAME__.setQuality("high");
        }
        seen.again = [...state(), engine.drawCalls === high];
        __GAME__.setQuality("low");
        seen.later = [...state(), engine.gl.getContextAttributes().antialias];
        return { ...seen, mode: appMode, errors: document.querySelectorAll("#fatal-error").length };
      });
      assert.deepEqual(out.refused, [true, true, true, false, true, true, true]);
      for (const step of ["back", "dead", "broken", "halfway", "again"]) assert.deepEqual(out[step], [true, true, true, false, true, true, true], step);
      assert.deepEqual(out.later, [false, true, true, true, true, true, false]);
      assert.deepEqual([out.mode, out.errors], ["play", 0]);
      assert.equal(errors.filter((e) => /lost at once|does not work|no memory|cannot be made/.test(e)).length, 3, errors.join("\n"));
      errors.length = 0;
    },
  },
  {
    name: "render:same-picture-after-a-loss", // everything that lived on the graphics card is back
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(async (QUALITIES) => {
        const list = [];
        for (const q of QUALITIES) {
          __GAME__.setQuality(q);
          for (const name of ["boss-swarm", "effects-heavy"]) {
            stage(name);
            const before = shot(), ext = engine.gl.getExtension("WEBGL_lose_context");
            const once = (event) => new Promise((resolve) => glCanvas.addEventListener(event, () => __T.realRaf(resolve), { once: true }));
            const lost = once("webglcontextlost");
            ext.loseContext();
            await lost;
            const away = engine.lost;
            // Another setting in the meantime: the edges stay as they were, the rest changes
            __GAME__.setQuality(q === "high" ? "low" : "high");
            __GAME__.setQuality(q);
            const back = once("webglcontextrestored");
            ext.restoreContext();
            await back;
            list.push([`${q}/${name}`, away, engine.lost, differ(before, shot())]);
          }
        }
        return list;
      }, QUALITIES);
      for (const [where, away, still, share] of out) assert.deepEqual([away, still, share], [true, false, 0], `${where}: ${(share * 100).toFixed(2)}% of the picture differ after the graphics came back`);
    },
  },
  {
    name: "render:light-changes-softly",
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        __T.begin(8);
        G.spawnTimer = 1e6; G.weapons = {};
        const sky = () => { renderScene(); return [...lighting.now.slice(0, 3)]; };
        const { day, swarm, boss } = MAP.themes, seen = { day: sky() };
        G.finalSwarm = true;
        const steps = [sky()];
        for (let i = 0; i < 240; i++) { passFxTime(1 / 60); steps.push(sky()); }
        const { version } = lighting;
        for (let i = 0; i < 120; i++) { passFxTime(1 / 60); sky(); }
        seen.quiet = lighting.version - version;
        seen.swarm = steps.at(-1);
        seen.largest = Math.max(...steps.slice(1).map((c, i) => Math.max(...c.map((v, k) => Math.abs(v - steps[i][k])))));
        G.mainBossSummoned = true;
        for (let i = 0; i < 360; i++) { passFxTime(1 / 60); sky(); }
        seen.boss = sky();
        startRun();
        seen.newRun = sky();
        return { seen, themes: [day.sky, swarm.sky, boss.sky] };
      });
      const close = (a, b, what) => a.forEach((v, i) => assert(Math.abs(v - b[i]) < 0.01, `${what}: ${a} instead of ${b}`));
      close(out.seen.day, out.themes[0], "day"); close(out.seen.swarm, out.themes[1], "swarm"); close(out.seen.boss, out.themes[2], "boss");
      close(out.seen.newRun, out.themes[0], "a new run starts with its own light");
      assert(out.seen.largest < 0.03, `the light jumps by ${out.seen.largest}`);
      assert(out.seen.quiet < 90, "the light never comes to rest");
    },
  },
  {
    name: "render:too-much-at-once", // a crowded picture is not complete, but it is there
    async run(env) {
      const { page } = await open(env);
      const warnings = [];
      page.on("console", (m) => { if (m.type() === "warning" && /More than/.test(m.text())) warnings.push(m.text()); });
      const out = await page.evaluate(() => {
        stage("crowd");
        for (let i = 0; i < 1500; i++) G.gems.push({ kind: "xp", x: Math.sin(i) * i * 0.01, y: 1 + G.player.y, z: Math.cos(i) * i * 0.01, bob: i, val: 1 });
        const px = shot();
        return [engine.stats.instances, colours(px) > 150, (shot(), engine.stats.instances)];
      });
      assert.deepEqual(out, [1920, true, 1920], "128 of 2048 places are for what hurts the hero, see effects:too-much-at-once");
      assert.equal(warnings.length, 1);
    },
  },
];
module.exports.open = open; // for graphics.test.js and effects.test.js
