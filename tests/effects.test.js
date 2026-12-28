/* Effects (effects:*): each one is seen at every level, what hurts the hero looks the same with all of them and is never hidden,
   everything is as large as it hits, and a long fight stays calm and does not fill up the memory. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const pictures = require("./render.test.js");
const { openFlashes } = require("./flashes.js");
const { none } = require("./lib/game.js");

// With shot() and stage() of the render tests, and with tools of its own
async function open(env, options) {
  const game = await pictures.open(env, options);
  await game.page.evaluate(() => {
    const look = engine.look;
    window.setLevel = (effects, changes) => { engine.look = { ...look, ...changes, effects }; };
    // Nothing but ground, seen from above unless told otherwise. The hero is there, but he is not drawn
    window.bare = (pitch = 1.5, dist = 24) => {
      __T.begin(5);
      useMap({ ...MAP, height: () => 0, path: undefined, rock: undefined, groundColor: () => "#58a846" });
      Object.assign(G, { props: [], pots: [], chests: [], shrines: [], altars: [], enemies: [], weapons: {}, spawnTimer: 1e6 });
      Object.assign(G.player, { x: 0, z: 0, y: 0, yaw: 0 });
      PORTAL_X = 1000;
      putHero = () => {};
      camYaw = 0; camPitch = pitch; camDist = dist; shakeAmt = 0;
    };
    // Does pixel i differ by more than `most`, all colours together?
    window.differs = (a, b, i, most) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > most;
    window.pixelOf = (x, y, z) => {
      const w = engine.canvas.width, h = engine.canvas.height, p = projectToScreen(x, y, z, engine.vp, w, h), px = Math.round(p.x), py = h - 1 - Math.round(p.y);
      return p.inFront && px >= 4 && py >= 4 && px < w - 4 && py < h - 4 ? (py * w + px) * 4 : -1;
    };
    // The brightest and the darkest pixel around pixel i, and how far they are apart in another picture
    const light = (px, i) => px[i] * 0.3 + px[i + 1] * 0.6 + px[i + 2] * 0.1;
    window.edgeAt = (px, i) => {
      const w = engine.canvas.width;
      let bright = i, dark = i;
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
        const k = i + (y * w + x) * 4;
        if (light(px, k) > light(px, bright)) bright = k;
        if (light(px, k) < light(px, dark)) dark = k;
      }
      return { bright, dark };
    };
    window.contrast = (px, { bright, dark }) => light(px, bright) - light(px, dark);
  });
  return game;
}

/* A sample of `node tests/flashes.js`: the builds and formats that were worst. Two tests, because one took almost all of the time that
   a test has */
const calmFights = (name, sample) => ({
  name, slow: true,
  async run(env) {
    const said = [];
    for (const format in sample) {
      const { page, close } = await openFlashes((o) => env.open(o), format);
      // Does it measure at all? The whole picture gets white and usual again five times in a second
      const white = await page.evaluate(() => {
        const draw = putEffects;
        let i = 0;
        __T.begin(5);
        G.finalSwarm = true;
        putEffects = (s) => { draw(s); if (i % 12 < 6) putSprite(SPRITES.glow, G.player.x, G.player.y + 1, G.player.z, 60, 0, 0, 0, 0, 0, 0, 0, [1, 1, 1], 1, [1, 1, 1], 1); };
        const { light } = measureFlashes({ steps: 90, live(n) { i = n; G.player.hp = 100; } });
        putEffects = draw;
        return light;
      });
      assert(white >= 4.5 && white <= 5.5, `${format}: five flashes in a second are measured as ${white}`);
      for (const [build, place, level] of sample[format]) {
        const { light, red, at } = await page.evaluate(([build, place, level]) => measureFight(build, place, level), [build, place, level]);
        assert(light <= 3 && red <= 3, `${build}, ${place}, ${format}, level ${level}: ${light} flashes in a second, ${red} of them red, at step ${at}`);
        said.push(light);
      }
      await close();
    }
    return `${said.join(", ")} in a second`;
  },
});

/* The end of the king on a harder difficulty: foes live longer there, so more of them warn at once, up to nine lanes beside three
   waves. How often that flashes differs much from seed to seed, so there are three: those that were the hardest of twelve while the
   hero did not make room for warnings, 3.5 to 4.5. Now none of the twelve is above 2.5 */
const calmKing = (name, difficulty) => ({
  name, slow: true,
  async run(env) {
    const { page } = await openFlashes((o) => env.open(o), "desktop"), said = [];
    for (const seed of [9, 1, 8]) {
      const { light, red, at, played } = await page.evaluate((options) => ({ ...measureFight("typical", "king", 2, options), played: G.difficulty.id }), { difficulty, seed });
      assert.equal(played, difficulty);
      assert(light <= 3 && red <= 3, `the king on ${difficulty}, seed ${seed}: ${light} flashes in a second, ${red} of them red, at step ${at}`);
      said.push(light);
    }
    return `${said.join(", ")} in a second`;
  },
});

const LEVELS = [0, 1, 2];
// What the rules start for the hero, with sizes from the game
const OWN = {
  hit: 1, crit: 1, explosion: 4.2, zap: 3.4, poof: 1.5, downfall: 3, levelUp: 1, blessing: 4.5, treasure: 1, heal: 1, powerUp: 1, nuke: 38, shatter: 5.6, burst: 1, airJump: 1, dust: 1,
};

module.exports = [
  {
    name: "effects:seen-at-every-level", // also the basic one. Without models and their outlines, which are there anyway
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate((LEVELS) => {
        const drawn = { putEffects, putHazards, putPortalSwirl, putRound, putRing }, none = () => {};
        const without = () => {
          putEffects = putHazards = putPortalSwirl = putRound = putRing = none;
          try { return shot(); } finally { ({ putEffects, putHazards, putPortalSwirl, putRound, putRing } = drawn); }
        };
        const scenes = makeScenes(__T.begin), list = [];
        for (const [scene, more] of [["effects", Object.keys(WEAPONS)], ["effects-short", []]]) {
          for (const show of [...more, ...Object.keys(scenes[scene].stations)]) for (const level of LEVELS) {
            setLevel(level);
            const s = scenes[scene];
            s.stage({ show });
            if (show !== "portal") PORTAL_X = 1000;
            if (!WEAPONS[show]) Object.assign(G.player, { x: 0, y: terrainHeight(0, 9), z: 9 }); // near, so that the camera looks at it, but not in it
            camPitch = 0.5; camDist = 12;
            let most = 0;
            for (let i = 0; i < 80 && most < 0.0003; i++) {
              s.live(i / 60);
              stepGameplay(1 / 60);
              if (i % 4 === 3) most = Math.max(most, differ(shot(), without(), 40));
            }
            list.push([show, level, most]);
          }
        }
        return list;
      }, LEVELS);
      if (process.env.SHOW) console.log(out.map(([show, level, most]) => `${show} ${level}: ${(most * 100).toFixed(3)}%`).join("\n"));
      // An arrow is only a model. An elite has its crown and a golden outline, and gets its light with all effects
      for (const [show, level, most] of out) {
        if (show !== "arrow" && !(show === "crown" && level < 2)) assert(most >= 0.00015, `${show} at level ${level}: only ${(most * 100).toFixed(3)}% of the picture`);
      }
      assert(out.length > 90);
    },
  },
  {
    name: "effects:danger-is-the-same", // at every level, and with outlines or without
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate((LEVELS) => {
        const y = 1.5, still = { vx: 14, vy: 0, vz: 3, dmg: 0, life: 9, r: 0.65, fromPlayer: false };
        const THINGS = {
          meteor: () => G.hazards.push({ kind: "meteor", x: 1, y: 0, z: 1, r: 4.2, life: 0.12, maxLife: 1.25 }),
          lane: () => G.hazards.push({ kind: "lane", x: -6, y: 0, z: 0, ang: 1.2, len: 12, width: 3, life: 0.4, maxLife: 0.7 }),
          shockwave: () => G.hazards.push({ kind: "shockwave", x: 0, y: 0, z: 0, r: 5, maxR: 30, speed: 14, life: 1 }),
          ember: () => G.projectiles.push({ kind: "ember", x: 1, y, z: 0, ...still }),
          "green ember": () => G.projectiles.push({ kind: "ember", color: [0.13, 0.77, 0.37], x: 1, y, z: 0, ...still }),
          arrow: () => G.projectiles.push({ kind: "arrow", x: 1, y, z: 0, ...still }),
          arena: () => { G.mainBossSummoned = true; PORTAL_X = 0; PORTAL_Z = -BOSS_ARENA_R; },
        };
        return Object.entries(THINGS).map(([name, put]) => {
          bare(0.7, 17.5);
          setLevel(0);
          const none = shot();
          put();
          const first = shot(), size = differ(first, none, 40);
          const others = LEVELS.flatMap((level) => [{}, { lines: { character: 0, thing: 0 } }].map((changes) => { setLevel(level, changes); return differ(first, shot()); }));
          return [name, size, Math.max(...others)];
        });
      }, LEVELS);
      for (const [name, size, most] of out) {
        assert(size > 0.0005, `${name}: covers only ${(size * 100).toFixed(3)}% of the picture`);
        assert.equal(most, 0, `${name}: looks different at another level or without outlines`);
      }
    },
  },
  {
    name: "effects:nothing-hides-danger", // shots are on top of everything, and the edges of marks are never covered for long
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate((OWN) => {
        const STEP = 1 / 20, list = [];
        const play = (id, x, z) => playEffect(id, x, 0.2, z, { size: OWN[id], color: [0.2, 0.8, 0.4], count: 12, toX: 1 });
        const slash = { life: 0.2, maxLife: 0.2, yaw: 0.6, range: 6.2, y: 1.15 };
        for (const id of [...Object.keys(OWN), "slash", "bolt"]) {
          bare(0.85, 19);
          setLevel(2);
          // An edge of each kind, and shots above them
          const marks = [
            { kind: "meteor", x: -7, y: 0, z: 1, r: 4.5, life: 1, maxLife: 1.25 },
            { kind: "shockwave", x: 7, y: 0, z: 0, r: 4, maxR: 30, speed: 14, life: 1 },
            { kind: "lane", x: -8, y: 0, z: -7, ang: Math.PI / 2, len: 16, width: 3, life: 0.4, maxLife: 0.7 },
          ];
          const shots = [-9, -3, 3, 9].map((x, i) => ({ kind: i % 2 ? "arrow" : "ember", x, y: 1.5, z: -1 + i, vx: 14, vy: 0, vz: 3, dmg: 0, life: 9, r: 0.65, fromPlayer: false }));
          const none = shot(), edges = [];
          G.hazards = marks;
          const alone = shot();
          for (let a = 0; a < 6.28; a += 0.12) edges.push([-7 + Math.sin(a) * 4.35, 1 + Math.cos(a) * 4.35], [7 + Math.sin(a) * 5.2, Math.cos(a) * 5.2]);
          for (let x = -7; x < 7; x += 0.5) edges.push([x, -5.6], [x, -8.4]);
          G.projectiles = shots;
          const both = shot(), body = [];
          for (let i = 0; i < both.length; i += 4) if (differs(both, alone, i, 200)) body.push(i);
          // Not where a shot is in front of it
          const points = edges.map(([x, z]) => pixelOf(x, 0, z)).filter((i) => i >= 0).map((i) => edgeAt(alone, i)).filter((edge) => contrast(alone, edge) > 90 && Math.abs(contrast(both, edge) - contrast(alone, edge)) < 5);
          const covered = points.map(() => 0);

          let longest = 0, lost = 0, hidden = 0;
          for (const [x, z] of [[-3, 1], [2, 0], [0, -6]]) {
            if (id === "slash") G.slashes.push({ ...slash, x, z }); else if (id === "bolt") G.bolts.push({ x, y: 0, z, life: 0.24, maxLife: 0.24 }); else play(id, x, z);
          }
          for (let t = 0; t < 1.2; t += STEP) {
            const px = shot();
            points.forEach((edge, n) => { covered[n] = contrast(px, edge) < 40 ? covered[n] + STEP : 0; longest = Math.max(longest, covered[n]); });
            lost = Math.max(lost, covered.filter((secs) => secs > 0.29).length / covered.length);
            hidden = Math.max(hidden, body.filter((i) => differs(px, both, i, 120)).length / body.length);
            passEffects(STEP);
            for (const k of ["slashes", "bolts"]) { for (const o of G[k]) o.life -= STEP; G[k] = G[k].filter((o) => o.life > 0); }
          }
          list.push({ id, longest, lost, hidden, points: points.length, body: body.length });
        }
        return list;
      }, OWN);
      if (process.env.SHOW) console.log(out.map((o) => `${o.id.padEnd(10)} covers an edge for ${o.longest.toFixed(2)} s, ${(o.lost * 100).toFixed(1)}% of all edges for longer than 0.3 s, ${(o.hidden * 100).toFixed(1)}% of a shot (${o.points} points, ${o.body} pixels)`).join("\n"));
      for (const { id, longest, lost, hidden, points, body } of out) {
        assert(points > 90 && body > 150, `${id}: ${points} points, ${body} pixels`);
        assert(lost < 0.03 && longest < 0.6, `${id}: ${(lost * 100).toFixed(1)}% of the edges of warnings cannot be seen for more than 0.3 s, the longest for ${longest.toFixed(2)} s`);
        assert(hidden < 0.05, `${id}: changes ${(hidden * 100).toFixed(1)}% of the shots above it`);
      }
    },
  },
  {
    name: "effects:blade-leaves-marks-open", // the largest thing of the hero, on the smallest picture
    async run(env) {
      const { page } = await open(env, { frozen: true, context: { viewport: { width: 390, height: 844 } } });
      const out = await page.evaluate(() => {
        const list = [], mark = (kind, o) => ({ kind, y: 0, life: 0.6, maxLife: 1.25, ...o });
        const MARKS = [
          mark("meteor", { x: 1, z: 5, r: 4.2 }), mark("meteor", { x: -1.5, z: -7, r: 4.2 }), // where the blade ends
          mark("lane", { x: 1, z: -11, ang: 0, len: 20, width: 3, maxLife: 0.7 }), mark("shockwave", { x: 0, z: 0, r: 7, maxR: 30, speed: 14 }),
        ];
        for (const dir of [0, 0.7, 3.1, -2.5]) {
          bare(0.44, 17.5);
          setLevel(2);
          G.weapons = {};
          for (let i = 0; i < 5; i++) applyUpgrade(G, { kind: "weapon", id: "sword", rarity: RARITIES[1] }); // taken, and four times better
          spawnFoe("golem", Math.sin(dir) * 3, Math.cos(dir) * 3);
          const w = G.weapons.sword;
          clearFlashes(); // the first one is bright
          WEAPONS.sword.fire(w, { p: G.player, count: 1, dmg: 0, airborne: false });
          G.enemies = []; G.floats = []; clearEffects();
          const cuts = G.slashes;
          let worst = 0, seen = 0;
          for (const marks of MARKS) {
            G.slashes = []; G.hazards = [];
            const none = shot();
            G.hazards = [marks];
            const open = shot(), pixels = [];
            for (let i = 0; i < none.length; i += 4) if (differs(open, none, i, 120)) pixels.push(i);
            for (let life = 1; life > 0; life -= 0.1) {
              for (const cut of cuts) cut.life = cut.maxLife * life;
              G.slashes = cuts; G.hazards = [];
              const bladeOnly = shot();
              G.hazards = [marks];
              const both = shot();
              const hidden = pixels.filter((i) => !differs(both, bladeOnly, i, 60)).length / pixels.length;
              worst = Math.max(worst, hidden);
              seen = Math.max(seen, differ(bladeOnly, none, 40));
            }
          }
          list.push({ dir, worst, seen, cuts: cuts.length });
        }
        return list;
      });
      if (process.env.SHOW) console.log(out);
      for (const { dir, worst, seen, cuts } of out) {
        assert(cuts > 0 && seen > 0.01, `the blade is hardly there: ${JSON.stringify(out)}`);
        assert(worst < 0.25, `a cut towards ${dir} hides ${(worst * 100).toFixed(0)}% of a warning`);
      }
    },
  },
  {
    name: "effects:shots-can-be-seen", // all of them, and not only their shadow. What falls arrives when it hurts
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const list = [], way = [], sprite = putSprite;
        for (const id of Object.keys(SHOTS)) for (const level of [0, 2]) {
          bare(0.6, 17.5);
          setLevel(level);
          G.projectiles = [];
          const none = shot(), pr = { kind: id, fromPlayer: SHOTS[id].hurts === "foes", x: 0, y: 5, z: 0, vx: 14, vy: 0, vz: 3, dmg: 0, life: 9, r: 0.65, splash: 4, sizeMult: 1, angle: 0, spin: 0, size: 1 };
          G.projectiles = [pr];
          const px = shot(), middle = pixelOf(0, 5, 0), w = engine.canvas.width;
          let n = 0; // of the pixels around its middle, high above its shadow
          for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) if (differs(px, none, middle + (y * w + x) * 4, 60)) n++;
          list.push([`${id}, level ${level}`, n]);
        }
        for (const left of [0.6, 0.35, 0.15, 0.001]) {
          bare(0.6, 17.5);
          G.hazards = [{ kind: "meteor", x: 0, y: 0, z: 0, r: 3, life: left, maxLife: 1.25 }];
          let y = -9;
          putSprite = (kind, x, high, ...more) => { if (Math.floor(kind) === SPRITES.flame) y = high; sprite(kind, x, high, ...more); };
          renderScene();
          putSprite = sprite;
          way.push(y);
        }
        // How many pixels a rock on its way changes, without its mark and trail
        const seen = (list) => { bare(0.6, 17.5); setLevel(2); clearFlashes(); const none = shot(); Object.assign(G, list); return differ(shot(), none, 40) * engine.canvas.width * engine.canvas.height; };
        const mark = putHazards, strip = putStrip;
        putHazards = putStrip = () => {};
        const rock = seen({ hazards: [{ kind: "meteor", x: 0, y: 0, z: 0, r: 3, life: 0.3, maxLife: 1.25 }] });
        putHazards = mark; putStrip = strip;
        // Three large bananas, without their models: rings and trails
        const solid = putProjectiles, banana = (x) => ({ kind: "banana", fromPlayer: true, x, y: 1.3, z: 0, dirX: 0, dirZ: 1, speed: 22, age: 0.1, maxAge: 1.35, spin: 0, size: 3, dmg: 0 });
        putProjectiles = () => {};
        const rings = seen({ projectiles: [banana(-5), banana(0), banana(5)] });
        putProjectiles = solid;
        return { list, way, falls: HAZARDS.meteor.falls, rock, rings, model: modelSize(banana(0), SHOTS.banana) };
      });
      if (process.env.SHOW) console.log(out, out.rock, out.rings);
      for (const [what, n] of out.list) assert(n > 40, `${what}: only ${n} pixels show it`);
      const { way, falls } = out;
      [0.6, 0.35, 0.15, 0.001].forEach((left, i) => assert(Math.abs(way[i] - left / 1.25 * falls) < 0.6, `a rock is ${way[i].toFixed(1)} m high ${left} s before it hurts`));
      assert(out.rock > 400, `only ${out.rock.toFixed(0)} pixels show a rock that falls`);
      assert(out.rings > 800, `only ${out.rings.toFixed(0)} pixels show the rings of large bananas`);
      assert(out.model <= 1.2, `the model of a large banana is ${out.model} m large: many of them would flicker`);
    },
  },
  {
    name: "effects:too-much-at-once", // a picture with more things than there is room for: what hurts the hero is still there
    async run(env) {
      const { page } = await open(env);
      const [usual, full, left] = await page.evaluate(() => {
        const ember = { kind: "ember", fromPlayer: false, x: 1, y: 5, z: 0, vx: 14, vy: 0, vz: 3, dmg: 0, life: 9, r: 0.65 }, pickups = putPickups;
        const seen = (kind) => { G.projectiles = []; const none = shot(); G.projectiles = [{ ...ember, kind }]; return differ(shot(), none, 40); };
        bare(0.6, 17.5);
        const usual = [seen("ember"), seen("arrow")];
        putPickups = () => { for (let i = 0; i < 2500; i++) putShadow(6, 0, 0.4, 0.01); };
        const full = [seen("ember"), seen("arrow")], { instances } = engine;
        putPickups = pickups;
        return [usual, full, MOST_INSTANCES - instances];
      });
      ["ember", "arrow"].forEach((kind, i) => assert(usual[i] > 0.001 && full[i] > usual[i] * 0.9 && left < 128, `an ${kind} changes ${full[i]} of the picture, ${usual[i]} without the crowd, ${left} places are free`));
    },
  },
  {
    name: "effects:far-bolt", // is as wide on the page at every resolution
    async run(env) {
      const { page } = await open(env);
      const [full, small] = await page.evaluate(() => [1, 0.6].map((scale) => {
        bare(0.3, 17.5);
        setLevel(0);
        engine.setScale(scale);
        const none = shot();
        G.bolts = [{ x: 0, y: 0, z: -34, life: 0.23, maxLife: 0.24 }];
        clearFlashes(); fxSeed = 3;
        const px = shot(), ratio = engine.canvas.height / engine.canvas.clientHeight;
        let n = 0;
        for (let i = 0; i < px.length; i += 4) if (differs(px, none, i, 150)) n++;
        return n / ratio ** 2;
      }));
      if (process.env.SHOW) console.log(full, small);
      assert(full > 60 && Math.abs(small / full - 1) < 0.25, `${full.toFixed(0)} pixels of the page at full resolution, ${small.toFixed(0)} at 0.6`);
    },
  },
  {
    name: "effects:full-pool", // the newest always finds a place, and the oldest go
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate((LEVELS) => LEVELS.map((level) => {
        bare();
        setLevel(level);
        for (let i = 0; i < 40; i++) { playEffect("burst", 0, 1, 0, { count: 12, life: 50 }); passEffects(0.001); }
        const full = countParticles(), before = particles.row.slice();
        playEffect("zap", 0, 1, 0, { size: 2 });
        const rows = EFFECTS.zap.rows.filter((row) => row.level <= level), wanted = rows.reduce((n, row) => n + row.count, 0);
        return { full, room: PARTICLES[level], after: countParticles(), there: particles.row.filter((row) => rows.includes(row)).length, wanted, kept: particles.row.filter((row, k) => row && row === before[k]).length };
      }), LEVELS);
      for (const { full, room, after, there, wanted, kept } of out) assert.deepEqual([full, after, there, kept], [room, room, wanted, room - wanted], JSON.stringify(out));
    },
  },
  {
    name: "effects:as-large-as-they-hit", // walks a foe or the hero out of each effect, and looks how far from the middle it can be seen
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const RAYS = [0.3, 1, 1.9, 2.7, 3.6, 4.4, 5.3, 6];
        // The outermost place in that direction that ever changes while the effect goes on, without what flies through the air
        const drawnReach = (start, passes, up, rays = RAYS) => {
          const sprites = putSprite, falling = putFallingHazards, far = rays.map(() => 0);
          bare(1.5, 26);
          putSprite = putFallingHazards = () => {}; // a rock on its way down, with its trail, is seen beside the mark
          const none = shot();
          start();
          for (let i = 0; i < 40; i++) {
            const px = shot();
            rays.forEach((a, n) => {
              for (let r = far[n]; r < 9; r += 0.04) { const k = pixelOf(Math.sin(a) * r, up, Math.cos(a) * r); if (k >= 0 && differs(px, none, k, 60)) far[n] = r; }
            });
            if (!passes(1 / 60)) break;
          }
          putSprite = sprites; putFallingHazards = falling;
          return far;
        };
        // Up to where does hits(r) say yes?
        const ruleReach = (hits, from = 0.5) => { let a = from, b = 9; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (hits(m)) a = m; else b = m; } return a; };
        const passing = (list) => (dt) => { passEffects(dt); for (const o of G[list]) o.life -= dt; G[list] = G[list].filter((o) => o.life > 0); return G[list].length || countParticles(); };
        const foeAt = (a, r) => { spawnFoe("goblin", 0, 0); const e = G.enemies.at(-1); r += r && e.radius; e.x = Math.sin(a) * r; e.z = Math.cos(a) * r; e.hp = e.maxHp = 1e6; return e; }; // its body touches the circle
        const foeReach = (a, act) => ruleReach((r) => { bare(); const e = foeAt(a, r); act(); return e.hp < 1e6; });
        const heroReach = (act, from) => ruleReach((r) => { bare(); Object.assign(G.player, { x: r, hp: G.stats.maxHp, invuln: 0 }); act(); updateHazards(1e-6); return G.player.hp < G.stats.maxHp; }, from);
        const use = (id) => {
          const w = { level: 1, cdTimer: 0, dmgMult: 1, spdMult: 1, sizeMult: 1.2 };
          G.weapons = { [id]: w };
          WEAPONS[id].fire(w, { p: G.player, count: 1, dmg: 5, airborne: false });
        };
        const fireball = () => { G.projectiles = [{ kind: "fireball", fromPlayer: true, x: 0, y: 1.3, z: 0, vx: 0, vy: 0, vz: 0, dmg: 5, splash: 4.2, life: 0.01 }]; updateProjectiles(1 / 60); };
        const bolt = () => { foeAt(0, 0); G.enemies.unshift(G.enemies.pop()); use("lightning"); G.enemies.shift(); G.bolts = []; }; // it strikes a foe in the middle
        const cut = () => use("sword");
        const onGround = (kind, more) => () => G.hazards.push({ kind, x: 0, y: 0, z: 0, life: 1, maxLife: 1.25, dmg: 5, ...more });
        const meteor = onGround("meteor", { r: 4.5 }), impact = onGround("meteor", { r: 4.5, life: 0 }), wave = onGround("shockwave", { r: 5, maxR: 20, speed: 0, life: 9 });
        const banana = () => { G.projectiles = [{ kind: "banana", fromPlayer: true, x: 0, y: 1.25, z: 0, dirX: 0, dirZ: 0, speed: 0, age: 0.1, maxAge: 9, spin: 0, size: 3, dmg: 5, hitSet: new Set() }]; };
        const turning = (dt) => { fxTime += dt; return true; };
        // Two foes: the blade turns to the nearer one, and the other stands so many radians beside it
        const inArc = (a) => { bare(); foeAt(0, 2); const e = foeAt(a, 4); cut(); return e.hp < 1e6; };
        const once = () => false, half = SLASH_ANGLE;
        return {
          reach: [
            ["fireball", foeReach(1, fireball), drawnReach(fireball, passing("hazards"), 0)],
            ["lightning", foeReach(1, bolt), drawnReach(bolt, passing("bolts"), 0)],
            ["sword", foeReach(0, cut), drawnReach(cut, passing("slashes"), 1.15, [-half + 0.35, -0.5, 0, 0.5, half - 0.35])],
            ["aura", weaponSize({ sizeMult: 1.2 }, WEAPONS.aura.range), drawnReach(() => { G.weapons = { aura: { level: 1, sizeMult: 1.2 } }; }, once, 0)],
            ["banana", foeReach(1, () => { banana(); updateProjectiles(1 / 60); }), drawnReach(() => { setLevel(0); banana(); }, turning, 1.25)],
            ["meteor", heroReach(impact), drawnReach(meteor, once, 0)],
            ["impact of a meteor", heroReach(impact), drawnReach(() => { impact(); updateHazards(1 / 60); }, passing("hazards"), 0)],
            ["shockwave", heroReach(wave, 5), drawnReach(wave, once, 0)],
          ],
          beside: drawnReach(cut, passing("slashes"), 1.15, [half + 0.15, -half - 0.15, 3.1]),
          arc: [inArc(half - 0.05), inArc(-half + 0.05), inArc(half + 0.05), inArc(-half - 0.05)],
        };
      });
      if (process.env.SHOW) console.log(out.reach.map(([what, rule, drawn]) => `${what}: hits up to ${rule.toFixed(2)}, drawn up to ${drawn.map((r) => r.toFixed(2)).join(" ")}`).join("\n"), out.beside, out.arc);
      for (const [what, rule, drawn] of out.reach) {
        for (const r of drawn) assert(Math.abs(r - rule) < 0.25, `${what}: hits up to ${rule.toFixed(2)} m, but it is drawn up to ${r.toFixed(2)} m`);
      }
      assert.deepEqual(out.arc, [true, true, false, false], "the sides of what the sword hits");
      assert(Math.max(...out.beside) < 2.5, `the blade is drawn where it does not hit: ${out.beside}`);
    },
  },
  {
    name: "effects:long-fight", slow: true, // a hundred foes and the king of all bosses: nothing grows, and nothing is made anew
    async run(env) {
      const { page } = await open(env, { frozen: true, context: { viewport: { width: 320, height: 180 } } }); // only counts, so a small picture will do
      const out = await page.evaluate((LEVELS) => LEVELS.map((level) => {
        setLevel(level);
        __T.begin(8);
        G.spawnTimer = 1e6; G.xpNext = 1e9;
        summonMainBoss();
        G.enemies[0].hp = G.enemies[0].maxHp = 1e9;
        for (const id in WEAPONS) G.weapons[id] = { level: 5, cdTimer: 0, dmgMult: 0.4, spdMult: 2, sizeMult: 1.4 };
        G.stats.extraCount = 3;
        const { gl } = engine, made = [], sizes = () => Object.values(particles).filter((v) => v.length).map((v) => v.length).join();
        const first = sizes(), names = ["createBuffer", "createTexture", "createProgram", "createShader", "createVertexArray"].filter((k) => gl[k]);
        for (const k of names) gl[k] = (...args) => { made.push(k); return Object.getPrototypeOf(gl)[k].apply(gl, args); };
        const most = { sparks: 0, foes: 0, things: 0 };
        for (let i = 0; i < 60 * 40; i++) {
          G.player.hp = G.stats.maxHp;
          while (G.enemies.length < 110) spawnFoe(["goblin", "archer", "golem"][i % 3], G.player.x + Math.sin(i + G.enemies.length) * 14, G.player.z + Math.cos(i * 1.7 + G.enemies.length) * 14, i % 9 === 0);
          stepGameplay(1 / 60);
          if (i % 20 === 0) renderScene();
          most.sparks = Math.max(most.sparks, countParticles()); most.foes = Math.max(most.foes, G.enemies.length);
          most.things = Math.max(most.things, G.hazards.length + G.projectiles.length + G.slashes.length + G.bolts.length);
        }
        for (const k of names) delete gl[k];
        const busy = countParticles();
        for (let i = 0; i < 240; i++) passEffects(1 / 60); // and all of them end
        return { level, ...most, room: PARTICLES[level], made, same: sizes() === first, busy, left: countParticles(), error: gl.getError() };
      }), LEVELS);
      if (process.env.SHOW) console.log(out);
      for (const o of out) {
        assert(o.foes >= 110 && o.busy > 20, `not much of a fight: ${JSON.stringify(o)}`);
        assert(o.sparks <= o.room && o.same && o.things < 400, `something grows: ${JSON.stringify(o)}`);
        assert.deepEqual([o.made, o.left, o.error], [[], 0, 0]);
      }
    },
  },
  {
    name: "effects:rules-do-not-notice", // the same run at every level
    async run(env) {
      const { page } = await open(env);
      const runs = await page.evaluate((LEVELS) => LEVELS.map((level) => {
        setLevel(level);
        __T.begin(12);
        G.xpNext = 1e9;
        for (const id in WEAPONS) G.weapons[id] = { level: 3, cdTimer: 0, dmgMult: 1, spdMult: 1.5, sizeMult: 1 };
        keys.KeyW = true;
        for (let i = 0; i < 60 * 30; i++) {
          if (i === 600) summonMainBoss();
          if (i % 90 === 0) inputState.jumpQueue = 0.14;
          G.player.hp = G.stats.maxHp;
          stepGameplay(1 / 60);
          if (i % 30 === 0) renderScene();
        }
        keys.KeyW = false;
        const numbers = (list) => list.map((o) => [o.x, o.y, o.z, o.hp, o.life].join());
        return JSON.stringify([__T.simDraws, G.kills, G.gold, G.player.x, G.player.z, numbers(G.enemies), numbers(G.projectiles), numbers(G.hazards), numbers(G.gems)]);
      }), LEVELS);
      assert(runs[0].length > 1000);
      assert(runs[1] === runs[0] && runs[2] === runs[0], "the run goes differently at another level of the effects");
    },
  },
  calmFights("effects:calm", { desktop: [["strongest with banana", "day", 2], ["strongest", "boss", 2], ["typical", "day", 1]] }),
  calmFights("effects:calm-on-a-phone", { portrait: [["strong", "swarm", 2], ["strongest with banana", "boss", 0]], phone: [["strongest with banana", "swarm", 2]] }),
  {
    name: "effects:calm-one-weapon", slow: true, // the same for builds that put everything into one weapon
    async run(env) {
      const { page } = await openFlashes((o) => env.open(o), "desktop"), said = [];
      const added = await page.evaluate(() => flashFights.added); // new weapons
      for (const [build, place, level] of [["large bananas", "day", 2], ["mostly banana", "swarm", 0], ["mostly firestaff", "swarm", 2], ...added.flatMap((name) => [[name, "swarm", 2], [name, "day", 2]])]) {
        const { light, whole, most } = await page.evaluate(([build, place, level]) => ({ ...measureFight(build, place, level), most: flashFights.limits[build] }), [build, place, level]);
        assert(light <= most && whole <= 3, `${build}, ${place}, level ${level}: ${light} flashes in a second, the light of a whole window changes ${whole} times`);
        said.push(light);
      }
      return `${said.join(", ")} in a second`;
    },
  },
  {
    name: "effects:calm-sees-solid-shots", slow: true, // the solid part of a shot counts, too: thirty large bananas flashed 15 times in a second once
    async run(env) {
      const { page } = await openFlashes((o) => env.open(o), "desktop");
      const [usual, large] = await page.evaluate((upTo) => upTo.map((most) => { SHOTS.banana.upTo = most ?? SHOTS.banana.upTo; return measureFight("large bananas", "day", 2, { steps: 100 }).light; }), [null, 99]);
      assert(large > 3 && large >= usual + 3, `bananas with models of 4 m are measured as ${large}, usual ones as ${usual}`);
    },
  },
  calmKing("effects:calm-on-normal", "normal"),
  calmKing("effects:calm-on-hard", "hard"),
  {
    name: "effects:brake", // one shared brake for all that is large and bright
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const play = (sort, radius, every, secs) => { // when may it be bright?
          const at = [];
          clearFlashes(); fxTime = 100;
          for (let i = 0; i < secs * 60; i++) { fxTime = 100 + i / 60; if (i % every === 0 && mayFlash(sort, radius)) at.push(i); }
          return at.length;
        };
        clearFlashes(); fxTime = 100;
        const together = [1, 2, 3, 4, 5].map(() => mayFlash("often", 5)); // a volley starts in one moment
        fxTime += 0.3;
        const later = [mayFlash("often", 5), mayFlash("rare", 5), mayFlash("often", 1)];
        fxTime = 0; // the clock starts over after ten minutes
        const again = [mayFlash("often", 9)];
        fxTime = 1;
        again.push(mayFlash("often", 9));
        clearEffects(); // a new run
        again.push(mayFlash("often", 9));
        // A foe that is hit all the time lights up a few times
        const e = {}; let hits = 0, before = 0;
        fxTime = 100;
        for (let i = 0; i < 120; i++) { fxTime = 100 + i / 60; e.flash = 0.1; const now = hitLight(e); if (now > before) hits++; before = now; }
        e.flash = 0;
        // And so does the dome of a boss
        raiseShield(); let waves = 0;
        for (let i = 0; i < 180; i++) { const { hit } = shield; hitShield({ x: 0, z: 0 }, 1, 1); if (shield.hit > hit) waves++; passEffects(1 / 60); }
        // Twenty foes that are hit in turns: the outline of each shows it, but their bodies get lighter in few moments
        clearFlashes();
        const foes = Array.from({ length: 20 }, () => ({ flash: 0 })), moments = new Set(); let lines = 0;
        for (let i = 0; i < 60; i++) {
          fxTime = 200 + i / 60;
          if (i % 3 === 0) foes[i / 3].flash = 1;
          for (const foe of foes) if (hitLight(foe) === 1) { lines++; if (bodyLight(foe, 1)) moments.add(i); foe.flash = 0; }
        }
        // What is large and bright takes part
        const without = Object.values(EFFECTS).filter((f) => !f.lasts && !f.flash && f.rows.some((r) => ["blast", "flame", "rays"].includes(r.kind))).map((f) => f.id);
        return { waves, lines, moments: [...moments], without, often: play("often", 3, 6, 2), rare: play("rare", 3, 6, 2), together, later, again, hits, none: hitLight(e) };
      });
      assert.deepEqual([out.often, out.rare, out.hits, out.none, out.waves], [4, 2, 4, 0, 5]);
      let began = -99;
      const shared = out.moments.every((at) => { if (at - began >= 24) began = at; return at - began <= 3; }); // steps
      assert(out.lines === 20 && out.moments.length >= 2 && shared, `${out.lines} of 20 hits show, bodies get lighter at the steps ${out.moments}`);
      assert.deepEqual(out.without, [], "these effects flash, but do not take part in the brake");
      assert.deepEqual([out.together, out.later, out.again], [[true, true, true, false, false], [false, true, true], [true, true, true]]); // what starts together with a rare one may be bright, too
    },
  },
  {
    name: "effects:room-for-warnings", // the light of the hero steps back while many are around him, but can be seen all the same
    async run(env) {
      const { page } = await open(env);
      const { shares, counts, list, same } = await page.evaluate((OWN) => {
        // Behind the camera, so that only what they do to his light is in the picture
        const wait = (n, steps, change) => {
          G.hazards = Array.from({ length: n }, (_, i) => ({ kind: "meteor", x: i - 4, y: 0, z: 21, r: 1, life: 1, maxLife: 1.25, ...change }));
          for (let i = 0; i < steps; i++) { fxTime += 1 / 60; noteCrowd(G.hazards); }
          return +crowd.share.toFixed(2);
        };
        bare(0.6, 17.5); clearEffects(); fxTime = 100; noteCrowd([]);
        const shares = [wait(1, 60), wait(9, 1), wait(9, 14), wait(9, 60), wait(1, 15), wait(1, 60)], list = [];
        // Only what can hurt him soon: a wave counts where its ring is, and when it has started
        const wave = { kind: "shockwave", r: 1, maxR: 60, speed: 10 }, counts = {
          "far away": wait(9, 60, { z: 27 }), "his own fire": wait(9, 60, { kind: "firepatch" }), "waves that wait": wait(9, 60, { ...wave, delay: 1 }),
          "waves far away": wait(9, 60, { ...wave, z: 60 }), "waves that have come near": wait(9, 60, { ...wave, z: 60, r: 40 }),
        };
        // The clock of the effects starts over after ten minutes. That is no reason to be bright at once, a new run is
        wait(0, 60); mayFlash("often", 3); wait(9, 60); fxTime = 0; mayFlash("often", 3);
        counts["when the clock starts over"] = wait(9, 1);
        clearEffects(); counts["in a new run"] = +crowd.share.toFixed(2);
        // How much a thing changes the picture, and how many pixels of it: usual, and beside many warnings
        const own = (put) => [0, 9].map((n) => {
          bare(0.6, 17.5); setLevel(2); clearEffects();
          fxTime = 100;
          noteCrowd([]); wait(n, 60);
          const none = shot();
          fxSeed = 3; // the rocks behind the camera took some numbers
          put();
          passEffects(0.08);
          const px = shot();
          let sum = 0, seen = 0;
          for (let i = 0; i < px.length; i += 4) { sum += Math.abs(px[i] - none[i]) + Math.abs(px[i + 1] - none[i + 1]) + Math.abs(px[i + 2] - none[i + 2]); if (differs(px, none, i, 40)) seen++; }
          return [sum, seen];
        });
        const add = (id, [usual, room]) => list.push([id, room[0] / usual[0], room[1], room[1] / usual[1]]);
        for (const id in OWN) add(id, own(() => playEffect(id, 0, 0.4, 0, { size: Math.min(OWN[id], 6), color: [0.2, 0.8, 0.4], count: 12, toX: 1 })));
        add("slash", own(() => G.slashes.push({ x: 0, y: 1.15, z: 0, life: 0.15, maxLife: 0.2, yaw: 0.6, range: 6.2 })));
        add("bolt", own(() => G.bolts.push({ x: 0, y: 0, z: 0, life: 0.18, maxLife: 0.24 })));
        const flying = (id) => own(() => G.projectiles.push({ kind: id, fromPlayer: SHOTS[id].hurts === "foes", x: 0, y: 1.5, z: 0, vx: 14, vy: 0, vz: 3, dmg: 0, life: 9, r: 0.65, splash: 4, sizeMult: 1, angle: 0, spin: 0, size: 1 }));
        for (const id in SHOTS) if (SHOTS[id].hurts === "foes") add(id, flying(id));
        // A foe that is hit, and what can hurt the hero
        const same = { "a foe that is hit": own(() => { spawnFoe("golem", 0, 0); G.enemies[0].flash = 0.12; }) };
        for (const id in SHOTS) if (SHOTS[id].hurts === "hero") same[id] = flying(id);
        same["a falling rock"] = own(() => G.hazards.push({ kind: "meteor", x: 0, y: 0, z: 0, r: 3, life: 0.2, maxLife: 1.25 }));
        return { shares, counts, list, same };
      }, OWN);
      if (process.env.SHOW) console.log(shares.join(", "), counts, "\n" + list.map(([id, sum, seen, share]) => `${id.padEnd(10)} ${(sum * 100).toFixed(0)}% of its light, ${seen} pixels (${(share * 100).toFixed(0)}%)`).join("\n"), same);
      assert.deepEqual(shares, [0, 0.03, 0.5, 1, 0.5, 0], "one warning changes nothing, many do in half a second");
      assert.deepEqual(counts, { "far away": 0, "his own fire": 0, "waves that wait": 0, "waves far away": 0, "waves that have come near": 1, "when the clock starts over": 1, "in a new run": 0 });
      for (const [id, sum, seen, share] of list) {
        const least = id === "banana" ? 0.4 : 0.2; // a solid shot has to stay about as large as what it hits
        assert(seen >= 25 && share > least, `${id}: only ${seen} pixels show it beside many warnings, ${(share * 100).toFixed(0)}% of the usual ones`);
        if (["explosion", "zap", "shatter", "slash", "bolt", "fireball", "banana"].includes(id)) assert(sum < 0.6, `${id}: ${(sum * 100).toFixed(0)}% of its light is left beside many warnings`);
      }
      for (const [what, [usual, room]] of Object.entries(same)) {
        assert(usual[1] > 100, `${what}: cannot be seen`);
        assert.deepEqual(room, usual, `${what}: looks different beside many warnings`);
      }
    },
  },
  {
    name: "effects:pickups-shine-where-they-lie", // dozens of small ones that fly to the hero together would flicker
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        bare(0.5, 14); setLevel(2); renderScene();
        const look = putLook, lit = (kind, magneted) => { let n = 0; putLook = () => { n++; }; try { putPickupLights([{ kind, magneted, x: 0, y: 1, z: 0 }]); } finally { putLook = look; } return n; };
        return ["xp", "gold", "heart", "pow_magnet"].map((kind) => [kind, lit(kind, false), lit(kind, true)]);
      });
      assert.deepEqual(out, [["xp", 1, 0], ["gold", 1, 0], ["heart", 1, 1], ["pow_magnet", 1, 1]]);
    },
  },
  {
    name: "effects:calm-forms", // can be seen, but have much less white than the bright ones
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const seen = (put, calm) => {
          bare(0.5, 14); setLevel(2);
          const none = shot(), draw = putEffects;
          putEffects = () => { fxSeed = 3; put(calm); };
          const px = shot();
          putEffects = draw;
          let white = 0, all = 0;
          for (let i = 0; i < px.length; i += 4) if (differs(px, none, i, 60)) { all++; if (px[i] > 200 && px[i + 1] > 190) white++; } // or pale yellow
          return [all, white];
        };
        const look = (id, calm) => EFFECTS[id].rows.filter((r) => ["blast", "flame", "ring"].includes(r.kind)).forEach((r) => putRow(r, 0, 0.8, 0, 0, 0, 0, 0.08, 0.25, 4, 0.3, 0, r.color, r.bright, calm));
        const forms = {
          bolt: (calm) => { const b = { x: 0, y: 0, z: 0, life: 0.2, maxLife: 0.24 }; calmOnes.set(b, calm); putBolt(b); },
          blade: (calm) => putSlash(0, 1.2, 0, 0, 5, 0.35, SLASH_ANGLE, 0, 1, calm, BLADE.color, 1, BLADE.bright, 0.1),
          explosion: (calm) => look("explosion", calm), impact: (calm) => look("impact", calm), zap: (calm) => look("zap", calm),
        };
        return Object.entries(forms).map(([name, put]) => [name, ...seen(put, 0), ...seen(put, 1)]);
      });
      if (process.env.SHOW) console.log(out);
      for (const [name, all, white, calm, calmWhite] of out) assert(white > 30 && calm > all * 0.3 && calmWhite < white * 0.6, `${name}: ${all} pixels, ${white} of them white. Calm: ${calm} and ${calmWhite}`);
    },
  },
  {
    name: "effects:blade-uphill", // it goes over the slope and not into it
    async run(env) {
      const { page } = await open(env);
      const [flat, uphill] = await page.evaluate(() => [0, 0.45].map((steep) => {
        bare(0.44, 9);
        useMap({ ...MAP, height: (x, z) => -z * steep });
        G.player.y = 0;
        const none = shot();
        clearFlashes();
        G.slashes = [{ x: 0, y: 1.15, z: 0, yaw: Math.PI, range: 6.2, life: 0.1, maxLife: 0.2 }];
        return differ(shot(), none, 40);
      }));
      if (process.env.SHOW) console.log(flat, uphill);
      assert(flat > 0.005 && uphill > flat * 0.7, `the blade changes ${flat} of the picture on flat ground and ${uphill} uphill`);
    },
  },
  {
    name: "effects:few-layers", slow: true, // what is see-through and lies on top of each other is what makes phones slow
    async run(env) {
      const MOST = { landscape: [0.5, 0.55, 0.6], portrait: [0.9, 1.1, 1.3] }, said = [], wrong = []; // for each level, average of all pixels
      for (const [shape, width, height] of [["landscape", 960, 540], ["portrait", 390, 844]]) {
        const { page } = await env.open({ url: pathToFileURL(path.join(path.dirname(env.game), "sandbox.html")).href + "?pause=1&ui=0", context: { viewport: { width, height } } });
        await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready);
        // Always the same crowd. Then each other foe in the place of the golem, where it is closest to the limit: so a foe may cover
        // as much as a golem, and it does not matter how many kinds there are
        const out = await page.evaluate(([LEVELS, shape]) => [
          ["final-swarm", "golem"], ["boss-swarm", "golem"],
          ...Object.keys(FOE_DEFS).filter((id) => shape === "portrait" && !["goblin", "archer", "golem"].includes(id)).map((id) => ["boss-swarm", id]),
        ].map(([scene, third]) => {
          const sums = [0, 0, 0], { look } = engine;
          Sandbox.set({ scene, mix: ["goblin", "archer", third] });
          for (let i = 1; i <= 160; i++) {
            engine.look = { ...look, effects: 2 }; // everything starts, and is left out while drawing
            Sandbox.tick(1 / 60);
            engine.look = look;
            if (i % 16 === 0) for (const level of LEVELS) sums[level] += Sandbox.views.measureLayers(level).average / 10;
          }
          return [third === "golem" ? scene : `${scene} with ${third} in the place of the golem`, sums];
        }), [LEVELS, shape]);
        for (const [scene, layers] of out) {
          said.push(`${scene} ${shape} ${layers.map((v) => v.toFixed(2)).join("/")}`);
          layers.forEach((v, level) => { if (!(v > 0.05 && v < MOST[shape][level])) wrong.push(`${scene}, ${shape}, level ${level}: ${v.toFixed(2)} layers on average, ${MOST[shape][level]} are allowed`); });
          assert(layers[0] < layers[1] && layers[1] < layers[2], `${scene}, ${shape}: ${layers}`);
        }
      }
      none(wrong, String);
      return said.join(", ");
    },
  },
  {
    name: "effects:mistakes", // are said with file, kind and id
    async run(env) {
      const { page, errors } = await open(env);
      const row = (change) => `{ id: "bad", rows: [{ kind: "star", size: 1, life: 1, ...${JSON.stringify(change)} }] }`;
      const shot = (change) => `{ id: "bad", hurts: "hero", look: [{ kind: "shot", size: 1 }], update() {}, ...${change} }`;
      const hazard = (change) => `{ id: "bad", hurts: "foes", mark: "blast", ...${change} }`;
      const cases = [
        ["Effect", row({ kind: "stars" }), /effect "bad": "rows\[0\]\.kind" must be .*"star".*but it is "stars"/],
        ["Effect", row({ colour: "#ffffff" }), /unknown field "rows\[0\]\.colour", did you mean "color"/],
        ["Effect", row({ level: 3 }), /"rows\[0\]\.level" must be 0 \(always there\), 1 \(Rich\) or 2/],
        ["Effect", row({ size: [1, 2, 3] }), /"rows\[0\]\.size" must be a number, or two of them/],
        ["Effect", row({ life: undefined }).replace("life: 1, ", ""), /missing field "rows\[0\]\.life"/],
        ["Effect", row({ kind: "trail" }), /"rows\[0\]\.kind": a "trail" is only for the look of a shot/],
        ["Effect", row({ kind: "beacon" }), /missing field "rows\[0\]\.long"/],
        ["Effect", row({ flash: "often" }), /unknown field "rows\[0\]\.flash"/], // it is for the whole effect
        ["Effect", `{ id: "explosion", rows: [] }`, /effect "explosion": this id is already taken by src\/content\/effects\.js/],
        ["Shot", shot(`{ look: [{ kind: "shot", size: 1, level: 1 }] }`), /shot "bad": "look\[0\]\.level" must be 0: what hurts the hero looks the same/],
        ["Shot", shot(`{ look: undefined, model: "arow" }`), /shot "bad": "model" names an unknown model "arow"/],
        ["Shot", shot(`{ look: undefined }`), /shot "bad": it needs a "look" or a "model"/],
        ["Shot", shot(`{ hurts: "everybody" }`), /"hurts" must be "hero" or "foes"/],
        ["Hazard", hazard(`{ mark: "circle" }`), /hazard "bad": "mark" must be "shockwave" or/],
        ["Hazard", hazard(`{ color: "#ff3300" }`), /hazard "bad": "color" is .*belong to what hurts the hero/],
        ["Hazard", hazard(`{ hurts: "hero", color: "#3366ff" }`), /hazard "bad": "color" is .*belong to what hurts the hero/],
        ["Hazard", hazard(`{ hurts: "hero", look: [{ kind: "flame", size: 1, level: 2 }] }`), /"look\[0\]\.level" must be 0/],
      ];
      for (const [kind, source, want] of cases) {
        const said = await page.evaluate(`(() => {
          contentProblems.length = 0;
          define${kind}(${source});
          if (!contentProblems.length) checkContent();
          for (const table of [EFFECTS, SHOTS, HAZARDS]) delete table.bad;
          return contentProblems.splice(0).join("\\n");
        })()`).catch((err) => { throw new Error(source + ": " + err.message); });
        assert(want.test(said) && said.split("\n").length === 1, `${source}: it says ${JSON.stringify(said)}`);
      }

      // What only shows during a run: it is said once, the shot is gone, and the run goes on
      const notes = await page.evaluate(() => {
        __T.begin(4);
        Object.assign(G, { spawnTimer: 1e6, weapons: {}, enemies: [] });
        const { x, y, z } = G.player, at = { x: x + 9, y, z, vx: 0, vy: 0, vz: 0, r: 1, life: 1, maxLife: 1, dmg: 0 };
        const foe = (id, update) => { defineFoe({ ...FOE_DEFS.goblin, id, model: undefined, update }); spawnFoe(id, x + 20, z); };
        foe("no-effect", (e) => playEffect("explosoin", e.x, e.y, e.z));
        foe("no-hazard", (e) => addHazard({ ...at, kind: "acid" }));
        foe("no-shot", (e) => addShot({ ...at, kind: "arow" }));
        foe("no-option", (e) => playEffect("hit", e.x, e.y, e.z, { sise: 2 }));
        foe("no-damage", (e) => addShot({ ...at, kind: "arrow", dmg: undefined }));
        defineShot({ id: "no-end", hurts: "foes", look: [{ kind: "flame", size: 1 }], update: (pr, dt) => flyOn(pr, dt, 1) });
        addShot({ ...at, kind: "no-end", life: undefined });
        foe("no-hazard-damage", (e) => addHazard({ ...at, kind: "meteor", dmg: undefined }));
        defineShot({ id: "too-far", hurts: "foes", look: [{ kind: "flame", size: 1 }], update(pr) { pr.x /= 0; return false; } });
        defineShot({ id: "no-answer", hurts: "foes", look: [{ kind: "flame", size: 1 }], update(pr, dt) { flyOn(pr, dt, 1); } });
        defineHazard({ id: "no-answer", hurts: "foes", mark: "blast", update() {} });
        addShot({ ...at, kind: "too-far" }); addShot({ ...at, kind: "no-answer" }); addHazard({ ...at, kind: "no-answer" });
        // An arrow function has no `this`, so its range is NaN. It has to be there before the foes above are gone
        defineWeapon({ ...WEAPONS.firestaff, id: "no-this", fire: ({ range }, { p }) => findNearestEnemy(p.x, p.z, range * 2) && true });
        G.weapons = { "no-this": { id: "no-this", lvl: 1, dmgMult: 1, spdMult: 1, sizeMult: 1, cdTimer: 0 } };
        foe("own-shot", (e, dt, aim) => shoot(e, 1, 0, { kind: "fireball", from: 1, speed: 1, dmg: 1, life: 1, r: 1 }));
        foe("odd-colour", (e, dt, aim) => shoot(e, 1, 0, { kind: "ember", color: "green", from: 1, speed: 1, dmg: 1, life: 1, r: 1 }));
        defineShot({ id: "bad-shot", hurts: "hero", look: [{ kind: "shot", size: 1 }], update(pr) { pr.nothing.x = 1; } });
        defineHazard({ id: "bad-hazard", hurts: "hero", mark: "meteor", update(h) { h.nothing.x = 1; } });
        for (let i = 0; i < 2; i++) { addShot({ ...at, kind: "bad-shot" }); addHazard({ ...at, kind: "bad-hazard" }); }
        for (let i = 0; i < 5; i++) { stepGameplay(1 / 60); renderScene(); }
        return { said: [...document.querySelectorAll(".content-note")].map((n) => n.textContent), left: G.projectiles.length + G.hazards.length + G.enemies.length, mode: appMode };
      });
      errors.length = 0;
      const wanted = [
        /foe "no-effect": update\(\) has an error: playEffect\(\): there is no effect "explosoin", did you mean "explosion"/, /foe "no-hazard": .*there is no hazard "acid" \(known: shockwave/,
        /foe "no-shot": .*there is no shot "arow", did you mean "arrow"/, /foe "own-shot": .*"kind" must be "arrow" or "ember".*but it is "fireball"/, /foe "odd-colour": .*"color" must be a colour/,
        /foe "no-option": .*playEffect\(\): unknown option "sise" \(known: size, /, /foe "no-damage": .*addShot\(\): "dmg" must be a number, but it is undefined/, /shot "no-end": .*pr\.life is NaN\./,
        /foe "no-hazard-damage": .*addHazard\(\): "dmg" must be a number, but it is undefined/, /shot "too-far": .*pr\.x is Infinity\./,
        /shot "no-answer": update\(\) has an error: it must return true when it is over, else false, but it returned undefined/, /hazard "no-answer": .*it must return true/,
        /weapon "no-this": fire\(\) has an error: findNearestEnemy\(\): "maxRange" must be a number, but it is NaN/,
        /shot "bad-shot": update\(\) has an error/, /hazard "bad-hazard": update\(\) has an error/,
      ];
      for (const want of wanted) assert.equal(notes.said.filter((n) => want.test(n)).length, 1, `${want}: ${notes.said.join("\n")}`);
      assert.deepEqual([notes.said.length, notes.left, notes.mode], [wanted.length, 0, "play"]);
    },
  },
  {
    name: "effects:new-ones-need-one-file", // the examples in definitions.js work as they stand there
    async run(env) {
      const { page } = await open(env);
      const docs = fs.readFileSync(path.join(path.dirname(env.game), "src/game/definitions.js"), "utf8");
      const [snowball] = docs.match(/defineShot\(\{\s+id: "snowball"[\s\S]*?(?=defineWeapon\()/) || [], [green] = docs.match(/shoot\(e, aim\.nx, aim\.nz, \{ kind: "ember", color.*\);/) || [];
      assert(snowball && green, "the examples are gone, adapt this test");
      const out = await page.evaluate(([snowball, green]) => {
        new Function(snowball)();
        defineWeapon({
          id: "test-snow", name: "Snow", icon: "❄", desc: "Throws snow at {hero}", baseDmg: 9, cd: 0.4, range: 20, splash: 3,
          fire(w, { p, dmg, airborne }) {
            const t = findNearestEnemy(p.x, p.z, this.range);
            if (!t) return false;
            const d = Math.hypot(t.x - p.x, t.z - p.z);
            addShot({ kind: "test-snowball", fromPlayer: true, x: p.x, y: p.y + 1.5, z: p.z, vx: (t.x - p.x) / d * 20, vy: 0, vz: (t.z - p.z) / d * 20, dmg, splash: weaponSize(w, this.splash), life: 1.5, airborne });
          },
        });
        defineFoe({ ...FOE_DEFS.archer, id: "test-green-archer", model: undefined, update(e, dt, aim) { face(e, aim); if (!G.projectiles.some((pr) => !pr.fromPlayer)) new Function("e", "aim", green)(e, aim); } });
        checkContent();
        bare(0.8, 20);
        G.weapons = { "test-snow": { level: 1, cdTimer: 0, dmgMult: 1, spdMult: 1, sizeMult: 1 } };
        spawnFoe("test-green-archer", 0, -11);
        const e = G.enemies[0];
        e.hp = e.maxHp = 1e6;
        const seen = { snow: 0, burst: 0, ember: null, white: 0, dark: 0, green: 0 };
        for (let i = 0; i < 60; i++) {
          G.player.hp = 100;
          stepGameplay(1 / 60);
          const none = particles.row.slice(), ball = G.projectiles.find((pr) => pr.kind === "test-snowball"), ember = G.projectiles.find((pr) => pr.kind === "ember");
          if (i % 4) continue;
          const all = shot(), list = G.projectiles;
          if (countParticles()) { particles.row = none.map(() => null); seen.burst = Math.max(seen.burst, differ(all, shot(), 40)); particles.row = none; }
          if (ball) { G.projectiles = list.filter((pr) => pr !== ball); seen.snow = Math.max(seen.snow, differ(all, shot(), 40)); G.projectiles = list; }
          if (!ember || i !== 20) continue;
          // Its middle is white, then comes the colour, then a dark rim
          seen.ember = ember.color;
          const w = engine.canvas.width, at = pixelOf(ember.x, ember.y, ember.z);
          for (let k = -12; k <= 12; k++) {
            const [r, g, b] = all.slice(at + k * 4, at + k * 4 + 3);
            if (r > 225 && g > 225 && b > 225) seen.white++;
            if (g > r * 1.6 && g > b * 1.4 && g > 130) seen.green++;
            if (Math.max(r, g, b) < 75) seen.dark++;
          }
        }
        return { ...seen, hurt: e.hp < 1e6, problems: contentProblems, notes: document.querySelectorAll(".content-note").length };
      }, [snowball.replace(/"snow/g, '"test-snow'), green]); // somebody may have copied the example
      if (process.env.SHOW) console.log(out);
      assert(out.hurt && out.snow > 0.0003 && out.burst > 0.0005, JSON.stringify(out));
      assert(out.ember && out.white >= 3 && out.green >= 2 && out.dark >= 2, `the green ember has no white core, green shell and dark rim: ${JSON.stringify(out)}`);
      assert.deepEqual([out.problems, out.notes], [[], 0]);
    },
  },
];
