/* What lies on top of the 3D picture: the 2D layer, the minimap and the HUD. They only change when they have to, because every
   change is work for the browser. These tests make sure of that, and that nothing old stays on the screen because of it. */
"use strict";
const assert = require("assert");

const SMALL = { viewport: { width: 480, height: 270 } };

async function openSandbox(env, options) {
  const game = await env.open({ url: require("url").pathToFileURL(env.game).href + "#sandbox?" + options, context: SMALL });
  await game.page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready);
  await watch(game.page);
  return game;
}

function watch(page) {
  return page.evaluate(() => {
    // How often something was painted or cleared on a canvas
    window.painted = { "fx-canvas": 0, minimap: 0 };
    const proto = CanvasRenderingContext2D.prototype;
    for (const name of ["fill", "stroke", "fillRect", "fillText", "strokeText", "clearRect"]) {
      const original = proto[name];
      proto[name] = function (...args) { painted[this.canvas.id]++; return original.apply(this, args); };
    }
    // Share of the 2D layer that is not empty
    window.covered = () => {
      const { data } = fxCtx.getImageData(0, 0, fxCanvas.width, fxCanvas.height);
      let n = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
      return n;
    };
  });
}

async function open(env) {
  const game = await env.open({ frozen: true, context: SMALL });
  await watch(game.page);
  await game.page.evaluate(() => {
    // The camera is low, so that the top of the portal is in the picture and needs no arrow, and nothing else is there, so nothing belongs on the 2D layer
    window.nothing = () => {
      __T.begin(7);
      camYaw = 0; camPitch = 0.22;
      for (const list of ["enemies", "floats", "gems", "altars"]) G[list].length = 0;
      for (const sh of G.shrines) sh.progress = 0;
      G.player.x = PORTAL_X; G.player.z = PORTAL_Z + 30; G.player.y = terrainHeight(G.player.x, G.player.z);
    };
  });
  return game;
}

module.exports = [
  {
    name: "layers:effects-leave-nothing-behind",
    async run(env) {
      const { page } = await open(env);
      const r = await page.evaluate(() => {
        const beforePlayer = () => ({ x: G.player.x, y: G.player.y, z: G.player.z - 3 });
        const SOURCES = {
          "arrow to the portal": () => { camYaw = Math.PI; },
          "ring of the portal": () => { G.portalProgress = 0.5; },
          "ring of a shrine": () => { Object.assign(G.shrines[0], beforePlayer(), { progress: 0.5, used: false }); },
          "health bar": () => { addEnemy(FOE_DEFS.goblin, G.player.x + 1, G.player.z - 3, { hp: 1 }); },
          "damage number": () => { G.floats.push({ ...beforePlayer(), y: G.player.y + 2, text: "12", life: 1, maxLife: 1, color: "#fff" }); },
        };
        const out = {};
        for (const id in SOURCES) {
          nothing(); renderScene(); renderScene();
          painted["fx-canvas"] = 0;
          renderScene();
          const touched = painted["fx-canvas"], before = covered();
          SOURCES[id](); renderScene();
          const there = covered() > 20;
          nothing(); renderScene();
          out[id] = [touched, before, there, covered()];
        }
        return out;
      });
      for (const id in r) assert.deepEqual(r[id], [0, 0, true, 0], `${id}: paints on an empty layer, covered before, seen, covered after`);
    },
  },
  {
    name: "layers:effects-of-the-boss-fight",
    async run(env) {
      const { page } = await open(env);
      const r = await page.evaluate(() => {
        nothing(); summonMainBoss(); __GAME__.damageBossToPhase(2);
        // Only the lines from the altars to the boss: rings and arrows are left out
        window.drawProgressRing = window.drawOffscreenPin = () => {};
        const boss = G.enemies.find((e) => e.isMainBoss);
        G.enemies = [boss]; G.floats.length = 0;
        G.player.x = boss.x; G.player.z = boss.z + 14; camYaw = 0;
        const altars = G.altars.length, shielded = boss.shielded;
        renderScene();
        const there = covered() > 20;
        nothing(); renderScene();
        return [altars > 0, shielded, there, covered()];
      });
      assert.deepEqual(r, [true, true, true, 0]);
    },
  },
  {
    name: "layers:sandbox-leaves-nothing-behind", // it writes on the 2D layer, too
    async run(env) {
      const { page } = await openSandbox(env, "scene=model&ruler=0&ui=0");
      const r = await page.evaluate(async () => {
        const pictures = async (n) => { while (n--) await new Promise(requestAnimationFrame); };
        const cases = { "the ruler": { ruler: true }, "three pictures beside each other": { view: "levels" } }, out = {};
        for (const id in Sandbox.SCENES) if (Sandbox.SCENES[id].spots) cases[`names in ${id}`] = { scene: id };
        for (const id in cases) {
          Sandbox.set(cases[id]); await pictures(3);
          const there = covered() > 20;
          Sandbox.set({ scene: "model", ruler: false, view: "normal" }); await pictures(3);
          painted["fx-canvas"] = 0; await pictures(2);
          out[id] = [there, covered(), painted["fx-canvas"]];
        }
        return out;
      });
      assert(Object.keys(r).length >= 4, Object.keys(r).join());
      for (const id in r) assert.deepEqual(r[id], [true, 0, 0], `${id}: seen, covered after, paints on an empty layer`);
    },
  },
  {
    name: "layers:minimap-on-fast-displays",
    async run(env) {
      const { page } = await open(env);
      const r = await page.evaluate(() => {
        // Without the 3D picture: thousands of them would keep the simulated graphics card busy long after this test
        window.drawScene = () => renderMinimap();
        const isDrawn = (work) => { painted.minimap = 0; work(); return painted.minimap > 0; };
        /* How many pictures, and how many beats of the display, there are from one drawing to the next, within two seconds. The
           times of the pictures scatter by up to half a millisecond, like those that browsers report. rhythm: beats from
           picture to picture, a device that is too slow misses some */
        const distances = (hz, rhythm = [1]) => {
          const pictures = new Set(), beats = new Set(), start = __T.now;
          let beat = 0, last = null;
          __T.begin(7); G.spawnTimer = 1e6; // a run of its own, before a boss comes
          for (let i = 1; beat < hz * 3; i++) {
            beat += rhythm[i % rhythm.length];
            const at = start + beat * 1000 / hz + Math.sin(i * 12.9898) * 0.5;
            if (!isDrawn(() => __T.pump(at - __T.now))) continue;
            if (last && beat > hz) { pictures.add(i - last.i); beats.add(beat - last.beat); } // the clock needs a moment to learn the pace
            last = { i, beat };
          }
          return { pictures: [...pictures], beats: [...beats] };
        };
        const out = { rates: {}, uneven: {} };
        for (const hz of [20, 30, 35, 40, 48, 50, 60, 72, 75, 80, 90, 96, 100, 120, 144, 165, 180, 240]) out.rates[hz] = distances(hz).pictures;
        for (const [hz, ...rhythm] of [[60, 1, 2], [60, 1, 1, 3], [90, 2, 3], [120, 3, 4]]) out.uneven[`${rhythm} at ${hz} Hz`] = distances(hz, rhythm).pictures;
        out.phone = distances(120, [1, 1, 1, 1, 1, 1, 2]).beats; // as recorded on a Galaxy Z Fold 8
        out.mode = appMode;
        // While the time stands still: always
        out.still = [1, 2, 3, 4].map(() => isDrawn(renderScene));
        // fxTime starts over after ten minutes, and in every scene of the sandbox, there maybe while no map is on the screen
        const go = () => Array.from({ length: 60 }, () => isDrawn(() => { passFxTime(1 / 120); renderMinimap(); }) ? "x" : ".").join("");
        fxTime = 599.9; go(); out.over = go();
        fxTime = 599.9; out.duringOver = go();
        fxTime = 0; minimapAsked = 0; out.scene = go();
        // Another run shows at once, not the place where the last one has ended
        const next = () => isDrawn(() => { passFxTime(1 / 120); renderMinimap(); });
        const afterOne = (work) => { while (!next()); work(); return next(); };
        out.run = [afterOne(() => {}), afterOne(() => __T.begin(8))];
        return out;
      });
      assert.equal(r.mode, "play", "the run has ended before the test has");
      // In every picture of a slow device, else it would stutter there; every second, third... of a fast one, and always the same
      for (const hz in r.rates) {
        const list = r.rates[hz], want = hz < 46 ? 1 : Math.round(hz / 31);
        assert.deepEqual(list, [want], `${hz} Hz: drawn after ${list.join(" or ")} pictures`);
        if (hz >= 46) assert(hz / want >= 24 && hz / want <= 40, `${hz} Hz: drawn ${hz / want} times per second`);
      }
      assert.deepEqual(r.still, [true, true, true, true]);
      assert.deepEqual(r.run, [false, true], "right after a picture with the map: the same run, another run");
      for (const name in r.uneven) assert.deepEqual(r.uneven[name], [1], `beats ${name}: drawn after ${r.uneven[name].join(" or ")} pictures`);
      assert(r.phone.every((beats) => beats >= 3 && beats <= 5), `on a fast phone that misses some beats: drawn after ${r.phone.join(" or ")} beats`);
      for (const when of ["over", "duringOver", "scene"]) {
        assert(!r[when].includes("...."), `${when}: the map stands still, ${r[when]}`);
        assert.match(r[when], /(x\.\.\.){5}x?\.*$/, when);
      }
    },
  },
  {
    name: "layers:minimap-shows-what-is-around", // up to 76 m. What matters is found further away, too: by an arrow at the rim
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const R = miniCanvas.width / 2, WAY = 0.7;
        const picture = () => { minimapRun = null; renderMinimap(); return miniCtx.getImageData(0, 0, 2 * R, 2 * R).data; };
        let map = null; // another one than the valley
        const empty = () => {
          nothing();
          if (map) useMap(map);
          Object.assign(G, { shrines: [], chests: [], pots: [], props: [], gems: [], mainBossSummoned: true, mainBossDefeated: true });
          Object.assign(G.player, { x: 0, z: 0 }); camYaw = 0.4;
        };
        // Puts one thing there: which of the bright pixels are new, how far from the middle, and in what direction?
        const see = (put, dist) => {
          empty();
          const before = picture();
          put(Math.cos(WAY) * dist, Math.sin(WAY) * dist);
          const after = picture();
          let n = 0, x = 0, y = 0, inner = Infinity, colour = [0, 0, 0];
          for (let i = 0; i < after.length; i += 4) {
            if (after[i] + after[i + 1] + after[i + 2] < 250 || [0, 1, 2].every((k) => Math.abs(after[i + k] - before[i + k]) < 40)) continue;
            const px = i / 4 % (2 * R) + 0.5 - R, py = Math.floor(i / 4 / (2 * R)) + 0.5 - R;
            n++; x += px; y += py; inner = Math.min(inner, Math.hypot(px, py));
            if (after[i] + after[i + 1] + after[i + 2] > colour[0] + colour[1] + colour[2]) colour = [...after.slice(i, i + 3)];
          }
          const turned = Math.atan2(y, x) - WAY - camYaw;
          return { n, at: Math.hypot(x, y) / n, off: Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned))), inner, colour };
        };
        const foe = (id, change) => (x, z) => { addEnemy({ ...FOE_DEFS, ...BOSS_DEFS }[id], x, z, change); };
        const FOUND = {
          shrine: (x, z) => { G.shrines = [{ x, z, y: 0, r: 4.5, progress: 0, used: false }]; },
          altar: (x, z) => { G.altars = [{ x, z, y: 0, r: 4, progress: 0, done: false }]; },
          "free chest": (x, z) => { G.chests = [{ x, z, y: 0, free: true, opened: false }]; },
          "mini-boss": foe("boar"), king: foe("king"),
          portal: (x, z) => { G.mainBossSummoned = G.mainBossDefeated = false; PORTAL_X = x; PORTAL_Z = z; },
        };
        const NOT = {
          "used shrine": (x, z) => { G.shrines = [{ x, z, y: 0, r: 4.5, progress: 0, used: true }]; },
          "altar that is done": (x, z) => { G.altars = [{ x, z, y: 0, r: 4, progress: 1, done: true }]; },
          "paid chest": (x, z) => { G.chests = [{ x, z, y: 0, free: false, opened: false }]; },
          "empty chest": (x, z) => { G.chests = [{ x, z, y: 0, free: true, opened: true }]; },
          foe: foe("goblin"), elite: foe("goblin", { elite: true }), pot: (x, z) => { G.pots = [{ x, z, y: 0, alive: true }]; },
        };
        const out = { found: {}, not: {}, scale: {} };
        for (const id in FOUND) {
          const steps = Array.from({ length: 50 }, (_, i) => see(FOUND[id], 6 + i * 4)); // up to 202 m
          out.found[id] = { near: see(FOUND[id], 40), far: see(FOUND[id], 120), least: Math.min(...steps.map((s) => s.n)), off: Math.max(...steps.map((s) => s.off)), edge: steps.every((s, i) => i < 18 || s.inner > R - 11) };
        }
        for (const id in NOT) out.not[id] = see(NOT[id], 120).n;
        // Maps that are smaller than that fill it
        for (const radius of [30, 74, 75, 110, 200]) {
          map = { ...MAPS["sunlit-valley"], radius, portal: { x: 0, z: -radius * 0.6, arena: 10 }, height: () => 0 };
          out.scale[radius] = R / (see(FOUND["mini-boss"], 20).at / 20);
        }
        return out;
      });
      if (process.env.SHOW) console.log(JSON.stringify(out, null, 1));
      for (const [id, { near, far, least, off, edge }] of Object.entries(out.found)) {
        assert(least >= 12, `${id}: at some distance there are only ${least} pixels of it`);
        assert(off < 0.12, `${id}: it is shown ${off.toFixed(2)} radians beside its direction`);
        assert(Math.abs(near.at - 40 * 56 / 76) < 1, `${id}: 40 m away it is ${near.at.toFixed(1)} pixels from the middle`);
        assert(edge, `${id}: what is further away than 76 m has to stay at the rim`);
        assert(far.n < near.n && far.colour.every((c, i) => Math.abs(c - near.colour[i]) < 30), `${id}: far away it has to be smaller, and to have the same colour: ${JSON.stringify([near, far])}`);
      }
      assert(Object.values(out.not).every((n) => n === 0), `nothing points to these: ${JSON.stringify(out.not)}`);
      for (const [radius, range] of Object.entries(out.scale)) assert(Math.abs(range - Math.min(Number(radius) + 2, 76)) < 2, `radius ${radius}: the map shows ${range.toFixed(1)} m`);
    },
  },
  {
    name: "layers:way-to-the-portal", // from everywhere one sees the portal or where it is, also when it is in the picture but lost in the fog
    async run(env) {
      const { page } = await open(env);
      const out = await page.evaluate(() => {
        const rows = [];
        for (const [x, z] of [[0, -20], [0, 0], [10, 50], [-30, 80], [0, ARENA_RADIUS - 2], [ARENA_RADIUS - 2, 0], [-90, 30]]) for (const pitch of [0.22, 0.44]) {
          nothing();
          Object.assign(G.player, { x, z, y: terrainHeight(x, z) });
          camYaw = Math.atan2(x - PORTAL_X, z - PORTAL_Z); camPitch = pitch;
          renderScene();
          const y = terrainHeight(PORTAL_X, PORTAL_Z), at = projectToScreen(PORTAL_X, y + 9.2, PORTAL_Z, engine.vp, innerWidth, innerHeight), pin = covered() > 20;
          rows.push({ where: `${x}, ${z}, ${pitch}`, pin, inPicture: at.visible, inFog: engine.distanceTo(PORTAL_X, y + 4, PORTAL_Z) > MAP.fog[1] });
        }
        return rows;
      });
      if (process.env.SHOW) console.log(out);
      for (const { where, pin, inPicture, inFog } of out) assert.equal(pin, !inPicture || inFog, where);
      assert(out.some((r) => r.inPicture && r.inFog) && out.some((r) => r.inPicture && !r.inFog));
    },
  },
  {
    name: "layers:minimap-in-slow-motion", // in the sandbox, where the camera can still be turned at full speed
    async run(env) {
      const { page } = await openSandbox(env, "scene=crowd&play=1");
      const share = (speed) => page.evaluate((speed) => new Promise((resolve) => {
        Sandbox.set({ speed });
        const { renderMinimap: original } = window, { clearRect } = miniCtx;
        let asked = 0, drawn = 0;
        miniCtx.clearRect = function (...args) { drawn++; return clearRect.apply(this, args); };
        window.renderMinimap = () => {
          original();
          if (++asked < 20) return;
          window.renderMinimap = original; delete miniCtx.clearRect;
          resolve(drawn / asked);
        };
      }), speed);
      assert.equal(await share(0.1), 1);
    },
  },
  {
    name: "layers:hud-writes-only-changes",
    async run(env) {
      const { page } = await open(env);
      const r = await page.evaluate(async () => {
        const hud = [document.getElementById("hud"), document.getElementById("touch-controls"), document.getElementById("btn-interact")];
        const seen = new MutationObserver(() => {}), all = { subtree: true, childList: true, attributes: true, characterData: true };
        for (const el of hud) seen.observe(el, all);
        const writes = (work) => { seen.takeRecords(); work(); return seen.takeRecords().map((m) => m.target.id || m.target.parentNode?.id); };
        const text = () => hud.map((el) => el.outerHTML).join("\n"), out = { stale: [] };
        // Is the HUD the same as if everything were written anew?
        const check = (when) => {
          updateHUD(60);
          const shown = text();
          for (const key in hudShown) delete hudShown[key];
          updateHUD(60);
          if (shown !== text()) out.stale.push(when);
        };
        __T.begin(7);
        updateHUD(60);
        out.same = writes(() => { updateHUD(60); updateHUD(60); });
        out.gold = writes(() => { G.gold += 5; updateHUD(60); });
        check("start");
        G.player.jumpsLeft = 0; G.player.hp = 33.3; G.player.slideCd = 1; check("hurt in the air");
        G.interactTarget = { kind: "chest", label: "OPEN" }; check("chest");
        G.interactTarget = { kind: "portal", label: "SUMMON" }; check("portal");
        G.interactTarget = null; check("nothing near");
        spawnMiniBoss(0); check("mini-boss");
        out.boss = writes(() => updateHUD(60));
        G.enemies.length = 0; check("mini-boss is gone");
        out.noBoss = writes(() => updateHUD(60));
        summonMainBoss(); check("king");
        __GAME__.damageBossToPhase(2); check("shield");
        for (const a of G.altars.slice(1)) a.done = true;
        check("one altar left"); out.tag = $("boss-status-tag").textContent;
        __GAME__.clearAltars(); check("stunned");
        G.finalSwarm = true; G.enemies.length = 0; check("swarm");
        // Nobody else may write what setHud() writes, whatever happens around the run
        openUpgradeModal("level"); check("cards"); pickUpgrade(0, true); check("card taken");
        setModeUI("pause"); check("pause"); recorder.start(); check("recorder");
        $("btn-pause-gfx").click(); chooseOption("res", 1); check("graphics menu");
        setModeUI("play"); check("play"); recorder.stop(); check("recorder is off");
        finishRun(false); check("end"); restartRun(); check("once more");
        __T.begin(8); check("another run");
        return out;
      });
      assert.deepEqual(r, { stale: [], same: [], gold: ["ui-gold"], boss: [], noBoss: [], tag: "SHIELD • 1 ALTAR" });
    },
  },
];
