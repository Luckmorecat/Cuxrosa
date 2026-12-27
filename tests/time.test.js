/* Steps, pictures and input (time:*): the game plays the same and moves evenly on every display. See src/core/clock.js,
   advance() in src/main.js and src/render/smooth.js. Pages are frozen, T.pump(ms) shows one picture. */
"use strict";
const assert = require("assert");

const frozen = { frozen: true };

/* Numbers of G that drawing uses and that may change in steps of 1/60 s. Everything else that is drawn and changes has to be
   listed in SMOOTH in src/render/smooth.js: see time:everything-drawn-is-smooth. "enemies.flash" is `flash` of what is in G.enemies. */
const IN_STEPS = {
  "player.invuln": "he blinks, on or off",
  "player.flash": "a flash that lasts 0.16 s",
  "enemies.flash": "a flash that lasts 0.12 s",
  "enemies.slowTimer": "a colour, on or off",
  "enemies.harmless": "he strikes at the hero beside him, or not yet",
  "enemies.hp": "its bar jumps with every hit",
  "auraPulse": "a glow that fades within 0.4 s",
  "enemies.vx": "how far the legs swing, from the speed: at most 0.6 degrees per step", "enemies.vz": "the same",
  "player.vx": "the same", "player.vz": "the same", "player.vy": "up or down: another pose of the hero",
  "player.hp": "he falls once it is 0", "player.jumpsLeft": "he turns over when he jumps in the air",
  "enemies.windupTime": "how long a wind-up lasts, set when it begins",
};
// Drawn smoothly, but now and then they start again from the beginning
const STARTS_AGAIN = { "enemies.stateTimer": "with every wind-up and charge", "enemies.atkCd": "with every attack" };
// Lists of G that are never drawn, with the reason
const NOT_DRAWN = {};

/* Adds to the page:
   seen           what every picture showed, because drawing is replaced by taking notes
   steps          how many steps the game took
   play(hz, seconds, jitter)   shows pictures at this pace; the reported times are up to `jitter` ms too early or late */
const watch = (page) => page.evaluate(() => {
  window.seen = []; window.steps = 0;
  window.look = () => ({}); // what to note besides the hero and the camera
  window.drawScene = () => {
    const p = G.player;
    seen.push({ x: p.x, y: p.y, z: p.z, camYaw, ...look() });
  };
  const step = stepGameplay;
  window.stepGameplay = (dt) => { if (dt !== 1 / 60) throw new Error("a step of " + dt); steps++; step(dt); };
  let a = 7;
  const chance = () => { a = a * 16807 % 2147483647; return a / 2147483647; }; // not Math.random(), which the game uses
  let off = 0;
  window.play = (hz, seconds, jitter = 0) => {
    for (let i = 0; i < Math.round(hz * seconds); i++) {
      const next = (chance() * 2 - 1) * jitter;
      __T.pump(1000 / hz + next - off);
      off = next;
    }
  };
  window.quiet = (seed = 1) => {
    look = () => ({});
    __T.begin(seed); __T.pump(0);
    G.spawnTimer = 1e6; G.weapons = {}; G.props = []; G.pots = []; G.shrines = []; G.chests = [];
  };
});
// Distances between neighbours: the average, and how far the worst is away from it, as a share
function evenness(values) {
  const gaps = values.slice(1).map((v, i) => v - values[i]), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  return { mean, worst: Math.max(...gaps.map((g) => Math.abs(g / mean - 1))) };
}

module.exports = [
  {
    name: "time:clock",
    async run(env) {
      const { page } = await env.open(frozen);
      // The seconds that the clock gives for each picture, after it has seen the display for a moment
      const times = (hz, jitter, round = 0) => page.evaluate(([hz, jitter, round]) => {
        const c = new FrameClock(5000), out = [];
        for (let i = 1; i <= hz * 6; i++) {
          let ts = 5000 + i * 1000 / hz + Math.sin(i * i) * jitter;
          if (round) ts = Math.round(ts / round) * round;
          const dt = c.next(ts);
          if (i > hz) out.push(dt);
        }
        return out;
      }, [hz, jitter, round]);
      for (const [hz, jitter, round] of [[60, 0], [60, 2], [60, 3], [60, 0, 1], [59.94, 1], [60.5, 1], [30, 2], [120, 0]]) {
        const list = await times(hz, jitter, round), want = Math.round(60 / hz * 2) / 2 / 60;
        if (hz <= 61) assert(list.every((dt) => Math.abs(dt - want) < 1e-12), `${hz} Hz, times ${jitter} ms off: ${Math.max(...list.map((dt) => Math.abs(dt - want))) * 1000} ms away from whole steps`);
      }
      for (const [hz, jitter, round] of [[75, 1], [90, 1], [120, 1], [144, 0, 1], [165, 0.5], [240, 0.5]]) {
        const list = await times(hz, jitter, round), sum = list.reduce((a, b) => a + b, 0);
        const worst = Math.max(...list.map((dt) => Math.abs(dt * hz - 1)));
        assert(worst < 0.1, `${hz} Hz, times ${jitter} ms off: a picture is ${(worst * 100).toFixed(0)}% away from the pace of the display`);
        assert(Math.abs(sum - list.length / hz) < 0.004, `${hz} Hz: the clock runs ${((sum - list.length / hz) * 1000).toFixed(1)} ms off after 5 s`);
      }
      const odd = await page.evaluate(() => {
        const c = new FrameClock(1000), out = {};
        for (let i = 1; i <= 60; i++) c.next(1000 + i * 1000 / 60);
        out.hang = c.next(9000); out.same = c.next(9000); out.back = c.next(100); out.after = c.next(100 + 1000 / 60);
        for (let i = 0; i < 10; i++) c.next(200 + i * 1000 / 60);
        out.dropped = c.next(200 + 11 * 1000 / 60); // one picture was left out
        return out;
      });
      assert.equal(odd.hang, 0.1, "a hang is caught up with more than 0.1 s");
      assert.deepEqual([odd.same, odd.back], [0, 0]);
      assert(Math.abs(odd.after - 1 / 60) < 1e-9 && Math.abs(odd.dropped - 2 / 60) < 1e-9, JSON.stringify(odd));
    },
  },
  {
    name: "time:same-game-on-every-display",
    async run(env) {
      // 10 seconds of a real run. After as many steps everything has to be exactly where it is without any drawing.
      const { page } = await env.open(frozen);
      const run = (hz) => page.evaluate((hz) => {
        const STEPS = 600, step = window.plainStep || (window.plainStep = stepGameplay);
        let n = 0, state = "";
        const after = () => {
          if (++n === STEPS) state = JSON.stringify([G.player, G.enemies, G.projectiles, G.gems, G.kills, G.elapsed, camYaw, __T.simDraws], (k, v) => k === "was" || k === "def" ? undefined : v);
        };
        window.stepGameplay = (dt) => { G.player.hp = 100; step(dt); after(); };
        window.drawScene = () => {};
        __T.begin(4); __T.pump(0);
        G.xpNext = 1e9; // no cards
        for (const id of ["goblin", "archer", "golem"]) for (let i = 0; i < 4; i++) spawnFoe(id, 8 + i, i * 3 - 6);
        keys.KeyW = keys.KeyD = keys.KeyQ = true;
        if (!hz) while (n < STEPS) stepGameplay(1 / 60);
        else for (let i = 0; n < STEPS && i < 5000; i++) __T.pump(1000 / hz + (i % 3 - 1) * 0.8);
        keys.KeyW = keys.KeyD = keys.KeyQ = false;
        window.stepGameplay = step;
        return state;
      }, hz);
      const want = await run(0);
      assert(want.length > 1000, "nothing was recorded");
      for (const hz of [20, 30, 45, 60, 75, 90, 120, 144, 240]) {
        const got = await run(hz), at = [...want].findIndex((c, i) => c !== got[i]);
        assert(got === want, `at ${hz} Hz the run ends differently: "${got.slice(at - 40, at + 40)}" instead of "${want.slice(at - 40, at + 40)}"`);
      }
    },
  },
  {
    name: "time:motion-is-even",
    async run(env) {
      const { page } = await env.open(frozen);
      await watch(page);
      const walk = (hz, jitter) => page.evaluate(([hz, jitter]) => {
        quiet();
        spawnFoe("goblin", 0, -60);
        const arrow = { kind: "arrow", fromPlayer: false, x: 30, y: 20, z: 0, vx: 0, vz: -20, dmg: 0, life: 9, r: 0.1 };
        G.projectiles.push(arrow);
        look = () => ({ arrow: arrow.z, foe: G.enemies[0].z, steps });
        const record = (key) => {
          keys[key] = true;
          play(hz, 0.7, jitter); // he is at full speed then, and the clock knows the display
          seen.length = 0;
          play(hz, 0.5, jitter);
          keys[key] = false;
          return seen.splice(0);
        };
        return { straight: record("KeyW"), turning: record("KeyQ") };
      }, [hz, jitter]);
      for (const [hz, jitter] of [[60, 0], [60, 3], [75, 1], [90, 1], [120, 1], [144, 1], [240, 0.5]]) {
        const { straight, turning } = await walk(hz, jitter);
        for (const [what, list, speed] of [
          ["the hero", straight.map((s) => s.z), null], ["an arrow", straight.map((s) => s.arrow), -20], ["the camera", turning.map((s) => s.camYaw), 2.2],
        ]) {
          const { mean, worst } = evenness(list);
          assert(worst < 0.1, `${hz} Hz, times ${jitter} ms off: ${what} moves unevenly, one picture is ${(worst * 100).toFixed(0)}% off`);
          if (speed) assert(Math.abs(mean * hz / speed - 1) < 0.02, `${hz} Hz: ${what} moves ${(mean * hz).toFixed(2)} per second, not ${speed}`);
        }
        const foe = evenness(straight.map((s) => s.foe));
        assert(foe.worst < 0.3, `${hz} Hz: a foe moves unevenly, one picture is ${(foe.worst * 100).toFixed(0)}% off`); // it turns towards him
        // On a 60 Hz display every picture shows one step, whatever the reported times say
        if (hz === 60) straight.forEach((s, i) => assert.equal(s.steps, straight[0].steps + i, "a picture without a step, or with two"));
      }
    },
  },
  {
    name: "time:everything-drawn-is-smooth",
    async run(env) {
      /* Plays the fullest scenes at 120 Hz and looks over the shoulder of the renderer: which numbers does it read, and what does
         it get half-way between two steps? It does not need to know what there is, so it also finds what is added later. */
      const { page } = await env.open(frozen);
      const { read, lists } = await page.evaluate(() => {
        const skip = new Set(["def", "hero", "map", "was", "hitSet"]); // no state, or a way to other things
        const isThing = (v) => Boolean(v) && typeof v === "object" && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype);
        let reads = [];
        const spies = new WeakMap();
        const spy = (o, path) => { // the same object, but it notes every number that somebody asks for
          if (!spies.has(o)) spies.set(o, new Proxy(o, {
            get(o, key) {
              const v = o[key];
              if (typeof key !== "string" || skip.has(key)) return v;
              const inside = Array.isArray(o) ? path : path ? `${path}.${key}` : key; // things in a list share the path of the list
              if (typeof v === "number" && !Array.isArray(o)) reads.push([o, key, v, inside]);
              return isThing(v) ? spy(v, inside) : v;
            },
          }));
          return spies.get(o);
        };
        const copy = (o, into) => {
          into.set(o, { ...o });
          for (const key in o) if (!skip.has(key) && isThing(o[key]) && !into.has(o[key])) copy(o[key], into);
          return into;
        };
        const draw = drawScene;
        window.drawScene = () => { const real = G; G = spy(real, ""); try { draw(); } finally { G = real; } };

        const read = {}, lists = {}; // path -> how often it was smooth, in steps, or jumped; list -> was something of it drawn?
        const scenes = makeScenes(__T.begin);
        // A weapon may bring a shot that turns, shrinks and falls by the time that it has left
        defineShot({ id: "test-keg", hurts: "foes", model: "bomb", look: [{ kind: "flame", size: 0.5 }], size: (pr) => 0.5 + pr.life, spin: (pr) => pr.life * 5, update: (pr, dt) => flyOn(pr, dt, 1) });
        for (const id of ["effects-heavy", "boss-swarm"]) {
          scenes[id].stage();
          G.xpNext = 1e9; // no cards
          G.chests.push({ x: G.player.x + 3, y: G.player.y, z: G.player.z, free: true, opened: false, ry: 0, bob: 0 });
          keys.KeyW = true;
          for (let i = 0; i < 150; i++) {
            G.player.hp = G.stats.maxHp;
            if (i % 40 === 0) inputState.jumpQueue = 0.14;
            scenes[id].live(i / 60);
            if (i % 30 === 0) addShot({ kind: "test-keg", fromPlayer: true, x: G.player.x, y: G.player.y + 1, z: G.player.z, vx: 3, vy: 0, vz: 3, dmg: 0, life: 0.8 });
            const before = copy(G, new Map());
            advance(TICK / 2);
            reads = [];
            renderScene();
            for (const [o, key, seen, path] of reads) {
              const list = path.split(".")[0], from = before.get(o);
              const n = read[path] = read[path] || { smooth: 0, steps: 0, jumps: 0 };
              if (Array.isArray(G[list])) lists[list] = true;
              if (!from || from[key] === o[key]) continue; // new, or it does not change
              const jumped = (k) => Math.abs(o[k] - from[k]) > 2;
              if (jumped(key) || /^[xyz]$/.test(key) && ["x", "y", "z"].some(jumped)) n.jumps++;
              else if (Math.abs(seen - (from[key] + o[key]) / 2) < 1e-9) n.smooth++;
              else n.steps++;
            }
            advance(TICK / 2); // the rest of the step
          }
          keys.KeyW = false;
        }
        for (const list in G) if (Array.isArray(G[list])) lists[list] = lists[list] || false;
        return { read, lists };
      });
      const unseen = Object.keys(lists).filter((list) => !lists[list] && !NOT_DRAWN[list]);
      assert.deepEqual(unseen, [], "Nothing of these lists of G was drawn in this test. Put something of it into the scene effects-heavy (src/sandbox/scenes.js), or list it in NOT_DRAWN");
      const rough = Object.keys(read).filter((path) => !IN_STEPS[path] && (read[path].steps > (STARTS_AGAIN[path] ? read[path].smooth / 10 : 0) || read[path].jumps && !read[path].smooth));
      assert.deepEqual(rough, [], rough.join(", ") + ": these numbers are drawn and change, but they move in steps of 1/60 s. Add them to SMOOTH in src/render/smooth.js, or to IN_STEPS with a reason");
      // It would find nothing if nothing moved
      const moving = Object.keys(read).filter((path) => read[path].smooth > 20).map((path) => path.split(".")[0]);
      assert.deepEqual([...new Set(moving)].sort(), ["bolts", "chests", "enemies", "floats", "gems", "hazards", "player", "projectiles", "slashes"]);
    },
  },
  {
    name: "time:no-delay-at-60-hz",
    async run(env) {
      // After a hiccup a picture shows a moment between two steps. On a 60 Hz display that is a delay for nothing, it has to go
      const { page } = await env.open(frozen);
      await watch(page);
      const { late, after, moves } = await page.evaluate(() => {
        quiet();
        keys.KeyW = true;
        play(60, 1);
        const delay = () => Math.abs(seen[seen.length - 1].z - G.player.z);
        __T.pump(1000 / 60 + 9);
        const late = delay();
        seen.length = 0;
        play(60, 1);
        keys.KeyW = false;
        return { late, after: delay(), moves: seen.map((s) => s.z) };
      });
      assert(late > 0.05, "the hiccup did nothing");
      assert.equal(after, 0, "the pictures stay behind the game");
      const { worst } = evenness(moves);
      assert(worst < 0.1, `on the way back a picture is ${(worst * 100).toFixed(0)}% off`);
    },
  },
  {
    name: "time:cards-stop-the-time",
    async run(env) {
      const { page } = await env.open(frozen);
      await watch(page);
      const out = await page.evaluate(() => {
        const result = [];
        for (const hz of [10, 60, 144]) { // at 10 Hz a picture has six steps, and the card comes with the first
          quiet();
          keys.KeyW = true;
          play(hz, 0.5);
          G.pendingLevelUps = 1;
          const before = steps;
          for (let i = 0; appMode === "play" && i < 5; i++) __T.pump(1000 / hz);
          const shown = seen[seen.length - 1].z === G.player.z, extra = steps - before - 1;
          for (let i = 0; i < 30; i++) __T.pump(1000 / 60);
          const waiting = steps - before - 1;
          pickUpgrade(0, true);
          const resumed = steps;
          for (let i = 0; i < 30; i++) __T.pump(1000 / 60);
          result.push({ hz, shown, extra, waiting, after: steps - resumed });
          keys.KeyW = false;
        }
        return result;
      });
      for (const { hz, ...rest } of out) assert.deepEqual(rest, { shown: true, extra: 0, waiting: 0, after: 30 }, `${hz} Hz`);
    },
  },
  {
    name: "time:drawing-leaves-the-state-alone",
    async run(env) {
      const { page } = await env.open(frozen);
      const out = await page.evaluate(() => {
        __T.begin(3); __T.pump(0);
        for (const id in WEAPONS) applyUpgrade(G, { kind: "weapon", id, rarity: RARITIES[0] });
        for (let i = 0; i < 12; i++) spawnFoe(["goblin", "archer", "golem"][i % 3], 5 + i, 4);
        keys.KeyW = keys.KeyQ = true;
        const all = () => JSON.stringify([G, camYaw], (k, v) => k === "def" || k === "hero" || k === "map" ? undefined : v instanceof Set ? [...v] : v);
        const draw = drawScene, results = { pictures: 0, between: 0, wrong: 0, restored: false };
        let inside = "";
        window.drawScene = () => { inside = all(); };
        const smooth = renderScene;
        window.renderScene = () => {
          const before = all();
          smooth();
          results.pictures++;
          if (inside !== before) results.between++;
          if (all() !== before) results.wrong++;
        };
        for (let i = 0; i < 288; i++) { G.pendingLevelUps = 0; G.player.hp = 100; __T.pump(1000 / 144); }
        // Also when drawing fails
        window.drawScene = () => { throw new Error("test"); };
        ahead = 0.5 / 60;
        const before = all();
        try { smooth(); } catch (_) { results.restored = all() === before; }
        window.drawScene = draw;
        return results;
      });
      assert.equal(out.pictures, 288);
      assert(out.between > 150, `only ${out.between} of 288 pictures show a moment between two steps`);
      assert.equal(out.wrong, 0, "drawing has changed the state of the game");
      assert(out.restored, "an error while drawing leaves the state changed");
    },
  },
  {
    name: "time:jumps-do-not-smear",
    async run(env) {
      const { page } = await env.open(frozen);
      await watch(page);
      const out = await page.evaluate(() => {
        const bad = [];
        const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 1.5;
        // Plays at 240 Hz and does `jump` before one of the steps. Each picture has to show the thing where it was or where it is.
        const check = (name, thing, jump) => {
          look = () => { const o = thing(); return { thing: o && { x: o.x, z: o.z } }; };
          play(240, 0.2);
          const from = { x: thing().x, z: thing().z };
          const away = jump() || from; // where the test itself has put it
          seen.length = 0;
          play(240, 0.05);
          const to = seen[seen.length - 1].thing;
          if (near(from, to)) bad.push(`${name}: it did not jump`);
          for (const s of seen) if (!near(s.thing, from) && !near(s.thing, away) && !near(s.thing, to)) bad.push(`${name}: seen at ${s.thing.x.toFixed(1)}, ${s.thing.z.toFixed(1)} on the way from ${from.x.toFixed(1)}, ${from.z.toFixed(1)} to ${to.x.toFixed(1)}, ${to.z.toFixed(1)}`);
        };
        quiet();
        // A foe that is left behind comes back near the hero
        spawnFoe("goblin", 40, 0);
        check("recycled foe", () => G.enemies[0], () => { Object.assign(G.enemies[0], { x: 0, z: 200 }); return { x: 0, z: 200 }; });
        // The pull into the arena
        quiet();
        check("pull into the arena", () => G.player, () => { Object.assign(G.player, { x: 70, z: 60 }); summonMainBoss(); return { x: 70, z: 60 }; });
        // A new run
        quiet();
        Object.assign(G.player, { x: 40, z: 30 });
        check("new run", () => G.player, () => { startRun(); G.spawnTimer = 1e6; });
        // What appears is where it appears, at once
        quiet(); play(240, 0.1);
        look = () => ({ foes: G.enemies.map((e) => ({ x: e.x, z: e.z })) });
        seen.length = 0;
        spawnFoe("goblin", 30, 10);
        const born = { x: G.enemies[0].x, z: G.enemies[0].z };
        play(240, 0.05);
        for (const s of seen) for (const f of s.foes) if (!near(f, born)) bad.push("a new foe is seen elsewhere");
        // The hero turns past the angle where counting starts over: no spin the other way
        quiet();
        look = () => ({ yaw: G.player.yaw });
        G.player.yaw = 3.13; play(240, 0.05); seen.length = 0; G.player.yaw = -3.13; play(240, 0.05);
        for (const s of seen) if (Math.abs(s.yaw) < 2.5) bad.push(`the hero spins round, seen at ${s.yaw.toFixed(2)}`);
        return bad;
      });
      assert.deepEqual(out, []);
    },
  },
  {
    name: "time:looking-around-is-immediate",
    async run(env) {
      const { page } = await env.open(frozen);
      await watch(page);
      const out = await page.evaluate(() => {
        quiet(); play(144, 0.5);
        const send = (type, x) => glCanvas.dispatchEvent(new PointerEvent(type, { pointerId: 5, pointerType: "mouse", clientX: x, clientY: 250, button: 0, buttons: 1, bubbles: true }));
        send("pointerdown", 700);
        const late = [];
        for (let i = 1; i <= 30; i++) {
          send("pointermove", 700 + i * 5);
          const want = camYaw;
          __T.pump(1000 / 144);
          const shown = seen[seen.length - 1].camYaw;
          if (Math.abs(shown - want) > 1e-9) late.push(want - shown);
        }
        send("pointerup", 850);
        return { late, turned: camYaw };
      });
      assert(Math.abs(out.turned) > 0.2, "dragging did not turn the camera");
      assert.deepEqual(out.late, [], "a picture does not show the latest turn of the camera");
    },
  },
  {
    name: "time:short-key-presses-count",
    async run(env) {
      const { page } = await env.open(frozen);
      await watch(page);
      const out = await page.evaluate(() => {
        const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code }));
        const result = { lost: 0, stuck: 0, slides: 0, twice: 0 };
        quiet(); play(240, 0.5);
        for (let i = 0; i < 40; i++) { // at every moment between two steps
          const yaw = camYaw, before = steps;
          key("keydown", "KeyQ"); key("keyup", "KeyQ");
          while (steps === before) __T.pump(1000 / 240);
          if (Math.abs(camYaw - yaw - 2.2 / 60) > 1e-9) result.lost++;
          if (keys.KeyQ) result.stuck++;
          for (let k = 0; k < 1 + i % 3; k++) __T.pump(1000 / 240);
          const after = camYaw;
          play(240, 0.05);
          if (camYaw !== after && steps > before + 1) result.twice++;
        }
        key("keydown", "KeyW"); play(240, 0.2);
        const btn = document.getElementById("btn-slide").getBoundingClientRect();
        key("keydown", "ShiftLeft"); key("keyup", "ShiftLeft");
        play(240, 0.05);
        if (G.player.sliding || G.player.slideCd > 0) result.slides++;
        // Pressed again before the next step: it stays down
        while (ahead < 0.7 / 60) __T.pump(1000 / 240); // a step has just been
        const now = steps;
        key("keydown", "KeyE"); key("keyup", "KeyE"); key("keydown", "KeyE");
        const sameStep = steps === now;
        play(240, 0.1);
        result.again = sameStep && keys.KeyE === true;
        key("keyup", "KeyE"); play(240, 0.02);
        // While the game is paused nothing waits for a step
        setModeUI("pause");
        key("keydown", "KeyA"); key("keyup", "KeyA"); key("keyup", "KeyW");
        result.paused = Boolean(keys.KeyA || keys.KeyW);
        // Pressed and still held when the run goes on
        key("keydown", "KeyD"); setModeUI("play"); play(240, 0.1);
        result.held = keys.KeyD === true;
        key("keyup", "KeyD"); play(240, 0.02);
        result.released = keys.KeyD === false;
        return result;
      });
      assert.deepEqual(out, { lost: 0, stuck: 0, slides: 1, twice: 0, again: true, paused: false, held: true, released: true });
    },
  },
  {
    name: "time:slow-pictures-lose-time",
    async run(env) {
      // Below 10 pictures per second the game becomes slower instead of making more and more steps per picture
      const { page } = await env.open(frozen);
      await watch(page);
      const out = await page.evaluate(() => {
        quiet();
        steps = 0; __T.pump(5000);
        const hang = steps;
        steps = 0; play(4, 2);
        return { hang, slow: steps };
      });
      assert(out.hang <= 6, `${out.hang} steps after a hang of 5 s`);
      assert(out.slow <= 48, `${out.slow} steps for 8 pictures`);
    },
  },
  {
    name: "time:hit-pause",
    async run(env) {
      const { page } = await env.open(frozen);
      const out = await page.evaluate(() => {
        const stops = []; // [seconds of play, steps without time] of each stop
        const play = (seconds) => {
          for (let i = 0; i < seconds * 60; i++) {
            const t = G.elapsed;
            G.player.hp = Math.max(1, G.player.hp);
            stepGameplay(1 / 60);
            if (G.elapsed !== t) stops.open = false;
            else if (stops.open) stops[stops.length - 1][1]++;
            else { stops.push([t, 1]); stops.open = true; }
          }
        };
        const start = () => { __T.begin(2); G.spawnTimer = 1e6; G.weapons = {}; G.gems = []; G.xpNext = 1e9; stops.length = 0; stops.open = false; };
        const result = {};
        const after = (name, act, seconds = 0.5) => { act(); play(seconds); result[name] = stops.splice(0).map((s) => s[1]); };
        const hit = (e, dmg = 1) => damageEnemy(e, dmg, 0, 0, 0, false);
        const megaCrits = () => { G.stats.critChance = 2; };

        start(); spawnFoe("goblin", 9, 0); spawnFoe("goblin", 9, 3, true);
        const [goblin, elite] = G.enemies;
        goblin.hp = elite.hp = 1e6;
        after("small hit on the hero", () => hurtPlayer(12));
        after("usual hits", () => { hit(goblin); hit(elite); });
        megaCrits();
        after("mega-crit on a small foe", () => hit(goblin));
        after("mega-crit on an elite", () => hit(elite));
        after("another one soon after", () => hit(elite));
        after("a boss dies soon after", () => { spawnMiniBoss(1); killEnemy(G.enemies[G.enemies.length - 1]); });
        start();
        after("heavy hit on the hero", () => hurtPlayer(30));
        start(); G.player.shield = 40;
        after("heavy hit on his shield", () => hurtPlayer(30));
        start(); summonMainBoss();
        after("the king loses a phase", () => { const k = G.enemies[0]; k.hp = k.maxHp * 0.67; hit(k, k.maxHp * 0.1); }, 0.2);

        // The worst crowd: every blow is a mega-crit on an elite, and the hero is hit hard all the time
        start(); megaCrits();
        for (let i = 0; i < 30; i++) spawnFoe("golem", 5 + i % 6, i % 5, true);
        const busy = stepGameplay;
        window.stepGameplay = (dt) => { for (const e of G.enemies) { e.hp = 1e6; hit(e); } G.player.invuln = 0; G.player.hp = 100; hurtPlayer(40); G.player.hp = 100; busy(dt); };
        const t0 = G.elapsed;
        play(30);
        window.stepGameplay = busy;
        result.crowd = { stops: stops.length, longest: Math.max(...stops.map((s) => s[1])), share: 1 - (G.elapsed - t0) / 30 };

        // A new run does not begin with the rest of a stop
        hitstopTimer = 0.06; startRun(); play(0.05);
        result.restart = G.elapsed > 0.04;
        return result;
      });
      const { crowd, restart, ...moments } = out;
      assert.deepEqual(moments, {
        "small hit on the hero": [], "usual hits": [], "mega-crit on a small foe": [],
        "mega-crit on an elite": [3], "another one soon after": [], "a boss dies soon after": [4],
        "heavy hit on the hero": [3], "heavy hit on his shield": [], "the king loses a phase": [4],
      });
      assert(crowd.stops >= 5 && crowd.stops <= 11 && crowd.longest === 3 && crowd.share < 0.02, "in a crowd: " + JSON.stringify(crowd));
      assert(restart, "a new run starts with a stop");
    },
  },
  {
    name: "time:hit-pause-changes-nothing-else",
    async run(env) {
      // The same run with and without the stops, compared after as many steps that count
      const { page } = await env.open(frozen);
      const run = (stops) => page.evaluate((stops) => {
        const pause = hitPause;
        let paused = 0;
        if (!stops) window.hitPause = () => {};
        __T.begin(6);
        G.stats.critChance = 2; G.xpNext = 1e9; // every blow is a mega-crit
        for (let i = 0; i < 8; i++) spawnFoe(["goblin", "archer", "golem"][i % 3], 8, i * 2 - 8, i % 2 === 0);
        spawnMiniBoss(1); G.enemies[8].hp = 200;
        for (let i = 0; i < 1200;) {
          const t = G.elapsed;
          G.player.hp = 100;
          keys.KeyW = i % 200 < 60; keys.KeyS = i % 200 > 140; keys.KeyQ = i % 300 < 60; if (i % 90 === 0) inputState.jumpQueue = 0.14;
          stepGameplay(1 / 60);
          if (G.elapsed === t) paused++; else i++;
        }
        keys.KeyW = keys.KeyS = keys.KeyQ = false;
        window.hitPause = pause;
        const leave = ["was", "def", "hero", "map", "nextHitPause"];
        return { paused, state: JSON.stringify([G, camYaw, shakeAmt, __T.simDraws], (k, v) => leave.includes(k) ? undefined : v instanceof Set ? v.size : v) };
      }, stops);
      const without = await run(false), plain = await run(true);
      assert.equal(without.paused, 0);
      assert(plain.paused >= 10, `only ${plain.paused} steps of pause in 20 s`);
      assert(plain.state === without.state, "a stop changes the run");
    },
  },
];
