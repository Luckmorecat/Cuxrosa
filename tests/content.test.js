/* Loading the game (load:*) and its content files (content:*): what a player sees when a file is missing, what a developer
   sees after a mistake, and that new content needs one new file and one line in the manifest. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { serve, chooseGraphics, none } = require("./lib/game.js");
const { withCopy, addTestContent } = require("./lib/copy.js");
const { fingerprint, versionsIn, unlisted } = require("./version.js");

const frozen = { frozen: true };
// Opens a page that is expected to complain, and returns what it says.
async function readError(env, options) {
  const game = await env.open(options);
  const text = await game.page.waitForFunction(() => {
    const box = document.getElementById("fatal-error");
    if (box) return box.innerText;
    return document.getElementById("btn-play") ? "" : document.body.innerText;
  }, null, { timeout: 5000 }).then((h) => h.jsonValue());
  await game.page.waitForTimeout(50);
  game.errors.length = 0; // they are the point of the test
  return text;
}

module.exports = [
  {
    name: "load:version",
    async run(env) {
      const versions = versionsIn(env.game), want = fingerprint(path.dirname(env.game));
      assert(versions.length >= 2 && versions.every((v) => v === want),
        `css/ or src/ changed, but the version in index.html did not (it is ${versions.join(", ")}, not ${want}).\nRun this, otherwise browsers mix old and new files after the release:\n  node tests/version.js`);
    },
  },
  {
    name: "load:every-file-is-listed", // a forgotten line in the manifest is not a mistake that the game can see
    async run(env) {
      assert.deepEqual(unlisted(path.dirname(env.game)), [], "these files are not in src/manifest.js, so nothing loads them");
      await withCopy(env.game, async (copy) => {
        copy.edit("src/manifest.js", '  "src/content/foes/goblin.js",\n', "");
        assert.deepEqual(unlisted(copy.dir), ["src/content/foes/goblin.js"]);
        copy.edit("src/manifest.js", '  "src/content/foes/archer.js",', '  // "src/content/foes/archer.js",');
        assert.deepEqual(unlisted(copy.dir), ["src/content/foes/archer.js", "src/content/foes/goblin.js"]);
      });
    },
  },
  {
    name: "load:every-file-has-the-version",
    async run(env) {
      const site = await serve(env.game);
      try {
        const { page } = await env.open({ url: site.url });
        const files = await page.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name).filter((u) => /\.(js|css)\b/.test(u)));
        const version = versionsIn(env.game)[0];
        assert(files.length > 40, `only ${files.length} files`);
        assert.deepEqual(files.filter((u) => !u.endsWith("?v=" + version)), []);
      } finally { site.close(); }
    },
  },
  {
    name: "load:buttons-wait-for-the-game",
    async run(env) {
      const site = await serve(env.game);
      try {
        const { page } = await env.open({ url: site.url });
        let release;
        const held = new Promise((r) => { release = r; });
        await page.route("**/src/main.js*", async (route) => { await held; await route.continue(); });
        await page.reload({ waitUntil: "commit" });
        await page.waitForFunction(() => window.loadGame && document.getElementById("btn-start-sfx"));
        const buttons = () => page.evaluate(() => [...document.querySelectorAll("#screen-start button")].map((b) => (b.click(), b.disabled)));
        assert.deepEqual(await buttons(), [true, true, true, true]);
        release();
        await page.waitForFunction(() => window.__GAME__ && !document.getElementById("btn-play").disabled);
        await chooseGraphics(page, "Preset", "Low");
        assert.equal(await page.evaluate(() => engine.quality), "low");
      } finally { site.close(); }
    },
  },
  {
    name: "load:readable-errors",
    async run(env) {
      const remove = (file) => (copy) => fs.unlinkSync(path.join(copy.dir, file));
      const replace = (...args) => (copy) => copy.edit(...args);
      const cases = [
        ["missing script", remove("src/game/combat.js"), /src\/game\/combat\.js could not be loaded/],
        ["missing css", remove("css/game.css"), /css\/game\.css could not be loaded/],
        ["missing manifest", remove("src/manifest.js"), /src\/manifest\.js is missing or has an error/],
        ["manifest without a comma", replace("src/manifest.js", '"src/core/math.js",', '"src/core/math.js"'), /src\/manifest\.js is missing or has an error/],
        ["manifest without quotes", replace("src/manifest.js", '"src/core/math.js"', "src.core"), /src\/manifest\.js is missing or has an error/],
        ["wrong path in the manifest", replace("src/manifest.js", "foes/golem.js", "foes/gollem.js"), /src\/content\/foes\/gollem\.js could not be loaded/],
        ["forgotten in the manifest", replace("src/manifest.js", '  "src/content/foes/golem.js",\n', ""), /unknown foe "golem".*listed in src\/manifest\.js/s],
        ["syntax error", replace("src/content/foes/goblin.js", "defineFoe({", "defineFoe({{"), /src\/content\/foes\/goblin\.js has an error/],
        ["misspelled field", replace("src/content/foes/goblin.js", "speed: 8.4", "sped: 8.4"), /src\/content\/foes\/goblin\.js: foe "goblin": unknown field "sped", did you mean "speed"/],
        ["broken model", replace("src/content/foes/archer.js", "build(mb) {", 'build(mb) { mb.addBox(0, 1, 0, 1, 1, "#ffffff");'), /model "archer" has an error in its part "body": undefined is not a colour.*Is a number missing before it.* \(archer\.js, line \d+\)/],
        ["mistake in an effect", replace("src/content/effects.js", 'kind: "star", count: 3, size: [0.4', 'kind: "stra", count: 3, size: [0.4'), /src\/content\/effects\.js: effect "hit": "rows\[0\]\.kind" must be .* but it is "stra"/],
        ["mistake in a shot", replace("src/content/shots.js", 'hurts: "hero", model: "arrow"', 'hurst: "hero", model: "arrow"'), /src\/content\/shots\.js: shot "arrow": unknown field "hurst", did you mean "hurts"/],
        ["no usual difficulty", replace("src/content/difficulties.js", 'id: "normal"', 'id: "medium"'), /Unknown difficulty "normal" \(known: easy, medium, hard\)/],
        ["function that hides one of the game", replace("src/content/foes/goblin.js", '"use strict";', '"use strict";\nfunction killEnemy() {}'), /goblin\.js replaces the function killEnemy\(\) of src\/game\/combat\.js/],
        ["the same helper in two files", (copy) => { for (const f of ["goblin", "archer"]) copy.edit(`src/content/foes/${f}.js`, '"use strict";', '"use strict";\nfunction eye(mb) {}'); }, /archer\.js replaces the function eye\(\) of src\/content\/foes\/goblin\.js/],
      ];
      await withCopy(env.game, async (copy) => {
        for (const [name, spoil, want] of cases) {
          copy.reset();
          spoil(copy);
          const said = await readError(env, { game: copy.page });
          assert(want.test(said), `${name}: the page says ${JSON.stringify(said)}`);
        }
        // Over http the browser also tells the line
        copy.reset();
        copy.edit("src/game/world.js", '"use strict";', '"use strict";\nnope();');
        const site = await serve(copy.page);
        try { assert.match(await readError(env, { url: site.url }), /src\/game\/world\.js has an error\.\s+Line 2: .*nope is not defined/); } finally { site.close(); }
      });
    },
  },
  {
    name: "content:checks",
    async run(env) {
      const { page, errors } = await env.open(frozen);
      // Each case changes one thing of a good definition; the message must name the problem.
      const cases = [
        ["map", { mainBoss: "boar" }, /"mainBoss" needs a boss with role "main", but "boar" has role "mini"/],
        ["map", { miniBosses: [{ at: 100, boss: "king" }] }, /"miniBosses\[0\]\.boss" needs a boss with role "mini"/],
        ["map", { miniBosses: [{ at: 301, boss: "boar" }] }, /"miniBosses\[0\]\.at" is 301, but the countdown starts at 300/],
        ["map", { swarms: [{ at: 100, foes: 1, text: "a" }, { at: 200, foes: 1, text: "b" }] }, /"swarms\[1\]" comes before the one above it/],
        ["map", { waves: [{ until: 90, foes: { goblin: 1 } }, { until: 30, foes: { goblin: 1 } }] }, /"waves\[1\]" is never used/],
        ["map", { waves: [] }, /"waves" is empty/],
        ["map", { portal: { x: 0, z: -116, arena: 20 } }, /"portal" is outside the arena/],
        ["map", { portal: { x: 0, z: 0, arena: 38 } }, /"spawn" .* less than 14 from the portal/],
        ["map", { spawn: { x: 110, z: 0 } }, /"spawn" is outside the arena/],
        ["map", { radius: 55, portal: { x: 0, z: -40, arena: 38 }, shrines: { angles: [1], jitter: 0, dist: [20, 30] } }, /an altar of the boss fight stands outside the arena/],
        ["map", { shrines: { angles: [4.7], jitter: 0, dist: [12, 90] } }, /the shrine at angle 4\.7 can end up in the portal/],
        ["map", { shrines: { angles: [5.06], jitter: 0.35, dist: [12, 90] } }, /the shrine at angle 5\.06 can end up in the portal/], // only with its jitter
        ["map", { shrines: { angles: [1, 90], jitter: 0, dist: [20, 50] } }, /"shrines\.angles" has 90, but angles are in radians/],
        ["map", { shrines: { angles: [1], jitter: 0, dist: [20, 116] } }, /"shrines\.dist" reaches outside/],
        ["map", { pots: { count: 5, dist: [108, 116], clear: 1 } }, /"pots\.dist" starts outside the arena/],
        ["map", { height: () => {} }, /height\(.*\) returned undefined instead of a number/],
        ["map", { groundColor: () => "green" }, /"green" is not a colour/],
        ["map", { themes: { day: { sky: "blue" }, swarm: { sky: "#8c3b36" }, boss: { sky: "#3a2630" } } }, /"themes\.day\.sky" must be a colour.*but it is "blue"/],
        ["map", { fog: { high: [42, 112], low: [30, 82] } }, /"fog" must be a range \[from, to\]/],
        ["map", { path: () => ({ color: "#ffffff", edge: "#ffffff", amount: () => undefined }) }, /path\.amount\(\) returned undefined/],
        ["map", { rock: () => ({ color: "#ffffff", amount: (x, y, z, slope) => { if (slope > 0.3) return 0; } }) }, /rock\.amount\(\) returned undefined/], // only on steep ground
        ["foe", { color: "#12345" }, /"color" must be a colour/],
        ["foe", { hp: "32" }, /"hp" must be a number above 0, but it is "32"/],
        ["foe", { mesh: "nothing", model: undefined }, /"mesh" names an unknown model "nothing"/],
        ["boss", { phases: [{ below: 0.3, altars: 1 }, { below: 0.6, altars: 1 }] }, /"phases\[1\]\.below" is 0\.6, but the phase before it ends at 0\.3/],
        ["boss", { phases: [{ below: 50, altars: 1 }] }, /"phases\[0\]\.below" must be a number from 0 to 1, but it is 50/],
        ["prop", { others: [], radius: () => undefined }, /radius\(\) has an error: it returned undefined instead of a number/],
        ["prop", { others: [], radius: () => nothing.at.all }, /radius\(\) has an error: nothing is not defined/],
        ["difficulty", { curve: 0 }, /"curve" must be a number above 0, but it is 0/],
        ["difficulty", { mainBossDamage: undefined }, /missing field "mainBossDamage"/],
        ["difficulty", { damage: 0 }, /"damage" must be a number above 0, but it is 0/],
        ["difficulty", { foes: "2" }, /"foes" must be a number above 0, but it is "2"/],
        ["difficulty", { eliteChests: 65 }, /"eliteChests" must be a number from 0 to 1, but it is 65/],
        ["difficulty", { bosHp: 2 }, /unknown field "bosHp"/],
        ["difficulty", { help: undefined }, /missing field "help"/],
        ["difficulty", { help: "x".repeat(43) }, /"help" has 43 letters/],
        ["difficulty", { worstBlow: 0 }, /"worstBlow" is 0/],
      ];
      for (const [kind, change, want] of cases) {
        const source = Object.entries(change).map(([k, v]) => `${k}: ${typeof v !== "function" ? JSON.stringify(v) : ["path", "rock"].includes(k) ? `(${v})()` : v}`).join(", ");
        const body = ["map", "difficulty"].includes(kind) ? "" : "mesh: table[good].mesh, model: undefined, ";
        const said = await page.evaluate(`(() => {
          contentProblems.length = 0;
          const [table, define, good] = { map: [MAPS, defineMap, "sunlit-valley"], foe: [FOE_DEFS, defineFoe, "goblin"], boss: [BOSS_DEFS, defineBoss, "king"], prop: [PROPS, defineProp, "rock"], difficulty: [DIFFICULTIES, defineDifficulty, "hard"] }["${kind}"];
          define({ ...table[good], id: "bad", ${body}${source} });
          if (!contentProblems.length) checkContent();
          delete table.bad;
          return contentProblems.splice(0).join("\\n");
        })()`).catch((err) => { throw new Error(source + ": " + err.message); });
        assert(want.test(said), `${source}: it says ${JSON.stringify(said)}`);
        assert.equal(said.split("\n").length, 1, `${source}: more than one message\n${said}`);
      }
      errors.length = 0;

      // Both ways to write a colour end up the same, and everything that ships is fine.
      const good = await page.evaluate(() => {
        defineFoe({ ...FOE_DEFS.goblin, id: "test-good", color: "#ff0033" }); // a copy, with the same model
        defineMap({ ...MAPS["sunlit-valley"], id: "test-good", groundColor: (x, y, z) => y > terrainHeight(x, z) + ARENA_RADIUS ? "#ffffff" : "#00ff00" });
        checkContent();
        const { color } = FOE_DEFS["test-good"];
        delete FOE_DEFS["test-good"];
        delete MAPS["test-good"];
        return { color, problems: contentProblems };
      });
      assert.deepEqual(good, { color: [1, 0, 0.2], problems: [] });

      // Whoever starts a run with another difficulty in the console may mistype it
      const start = (id) => page.evaluate((difficulty) => { try { __GAME__.start({ difficulty }); return `${G.difficulty.id} ${G.map.id}`; } catch (err) { return err.message; } }, id);
      assert.equal(await start("hrad"), `Unknown difficulty "hrad" (known: easy, normal, hard)`);
      assert.equal(await start("hard"), "hard sunlit-valley");

      // A portal in the middle works as long as the run starts elsewhere: it pulls the player to its front.
      const middle = await page.evaluate(() => {
        defineMap({ ...MAPS["sunlit-valley"], id: "test-middle", portal: { x: 0, z: 0, arena: 38 }, spawn: { x: 30, z: 0 } });
        checkContent();
        startRun({ map: "test-middle" });
        G.player.x = -60; G.player.z = 0;
        summonMainBoss();
        delete MAPS["test-middle"];
        return { problems: contentProblems, player: [G.player.x, G.player.z].map(Math.round), king: [G.enemies[0].x, G.enemies[0].z].map(Math.round) };
      });
      assert.deepEqual(middle, { problems: [], player: [18, 0], king: [4, 0] });
    },
  },
  {
    name: "content:model-checks", // what the files get wrong is said with the name of the part
    async run(env) {
      const { page, errors } = await env.open(frozen);
      const said = (model) => page.evaluate(`(() => {
        contentProblems.length = 0;
        defineFoe({ ...FOE_DEFS.archer, id: "bad", mesh: "bad", model: ${model} });
        const found = contentProblems.splice(0);
        if (!found.length) try { buildModel("bad", MODEL_BUILDERS.bad.model, []); } catch (err) { found.push((err.part ? "part " + err.part + ": " : "") + err.message); }
        delete FOE_DEFS.bad; delete MODEL_BUILDERS.bad;
        return found.join("\\n");
      })()`);
      const box = 'build(mb) { mb.addBox(0, 1, 0, 1, 1, 1, "#ffffff"); }';
      const cases = {
        '"goblin"': /^\(not in a file\): foe "bad": "model" must be a function \(mb\) .* or an object \{ parts/,
        "{}": /missing field "model\.parts"/,
        "{ parts: {} }": /"model\.parts" must be an object/,
        [`{ part: { body: { ${box} } } }`]: /unknown field "model\.part", did you mean "parts"\?[^]*missing field "model\.parts"/,
        [`{ parts: { body: { ${box}, att: [0, 1, 0] } } }`]: /unknown field "model\.parts\.body\.att", did you mean "at"/,
        [`{ parts: { body: { ${box}, at: [0, 1] } } }`]: /"model\.parts\.body\.at" must be a place \[x, y, z\], but it is \[0,1\]/,
        "{ parts: { body: { at: [0, 1, 0] } } }": /"model\.parts\.body" needs either "build" or "same"/,
        [`{ parts: { body: { ${box} }, head: { on: "bodi", ${box} } } }`]: /"model\.parts\.head\.on" names an unknown part "bodi", did you mean "body"/,
        [`{ parts: { head: { on: "body", ${box} }, body: { ${box} } } }`]: /"model\.parts\.head\.on" names "body", which has to come before it/,
        [`{ parts: { legL: { ${box} }, legR: { same: "leg" } } }`]: /"model\.parts\.legR\.same" names an unknown part "leg", did you mean "legL"/,
        [`{ parts: { whole: { ${box} } } }`]: /"whole" stands for the whole model/,
        [`{ parts: { body: { ${box}, loose: 2 } } }`]: /"model\.parts\.body\.loose" must be a number from 0 to 1, but it is 2/,
        [`{ parts: { body: { ${box} } }, pose: "walk" }`]: /"model\.pose" must be a function, but it is "walk"/,
        "(mb) => {}": /^it has no shapes$/,
        "(mb) => mb.addBox(0, 1, 0, 1, 1, 1, 'red')": /"red" is not a colour/,
        "(mb) => mb.addBall(0, 1, 0, 1, 1, '1 m', '#ffffff')": /a corner is at \(.*NaN.*\), but it needs three numbers/,
        "(mb) => mb.addTube([[0, 0, 0], [0, 1, 0]], [1], 6, '#ffffff')": /addTube\(\) needs one radius for each point, but there are 2 points and 1 radii/,
        "(mb) => mb.addTube([[0, 0, 0]], [1], 6, '#ffffff')": /addTube\(\) needs at least two points, but there is one/,
        "(mb) => mb.style({ glos: 1 })": /style\(\): unknown field "glos", did you mean "gloss"/,
        "(mb) => mb.style({ gloss: 3 })": /style\(\): "gloss" must be a number from 0 to 1, but it is 3/,
        "(mb) => mb.style(1)": /style\(\) needs an object/,
        [`{ parts: { body: { ${box} }, head: { build(mb) { mb.addOcta(0, 1, 0, 1, 1, 1); } } } }`]: /^part head: undefined is not a colour/,
      };
      for (const [model, want] of Object.entries(cases)) assert.match(await said(model), want, model);
      for (const model of ["{ same: 'archer' }", "null"]) assert.notEqual(await said(model), "", model);
      assert.equal(await said(`{
        parts: { body: { ${box} }, head: { on: "body", at: [0, 1, 0], loose: 0.4, ${box} }, legL: { ${box} }, legR: { same: "legL", turned: true }, club: { on: "body", free: true, ${box} } },
        pose(p, s) { p.legL.rx = 1; p.club.rx = keyed(1 - s.attack, [0, 0], [0.5, 1.5], [1, 0]); p.whole.squash(1 + 0.1 * s.soon); },
      }`), "");
      // A prop with several shapes
      const props = await page.evaluate(() => {
        const box = (mb) => mb.addBox(0, 1, 0, 1, 1, 1, "#ffffff"), more = { radius: () => 1, model: box };
        defineProp({ ...more, id: "test-bush", others: [box, (mb) => mb.addOcta(0, 1, 0, 1, 1, 1, "#ffffff")] });
        const good = [...contentProblems.splice(0), ...PROP_MODELS["test-bush"], ...["test-bush", "test-bush-2", "test-bush-3"].filter((name) => !MODEL_BUILDERS[name])];
        defineProp({ ...more, id: "test-stump", others: ["test-bush"] });
        defineProp({ ...more, id: "test-stick", others: box });
        return { good, bad: contentProblems.splice(0) };
      });
      assert.deepEqual(props.good, ["test-bush", "test-bush-2", "test-bush-3"]);
      assert.match(props.bad.join("\n"), /prop "test-stump": "others\[?\.?0\]?" must be a function[^]*prop "test-stick": "others" must be a list/);
      errors.length = 0;
    },
  },
  {
    name: "content:mistakes-in-a-pose",
    async run(env) {
      const { page, errors } = await env.open(frozen);
      const NEEDS = {
        "p.tail.rx = 1;": /pose\(\) has an error: Cannot set properties of undefined \(setting 'rx'\) \(its parts: body, head\)/,
        "p.head.rx = s.sped * 2;": /pose\(\) has an error: head\.rx is NaN/,
        "p.whole.y = undefined;": /pose\(\) has an error: whole\.y is undefined/,
        "'use strict'; p.head.rotZ = 1;": /pose\(\) has an error: Cannot add property rotZ, object is not extensible/,
        "p.head.sx = -1;": /pose\(\) has an error: head\.sx is -1, but a size must be above 0/,
        "p.whole.sy = 0;": /pose\(\) has an error: whole\.sy is 0, but a size must be above 0/,
        "p.head.rx = keyed(0.5, [0, 1]);": /pose\(\) has an error: keyed\(\) and keyframes\(\) need at least two keys/,
        "p.head.rx = keyed(0.5, 0, 1);": /pose\(\) has an error: keyed\(\) and keyframes\(\) need at least two keys/,
      };
      for (const [code, want] of Object.entries(NEEDS)) {
        const out = await page.evaluate((code) => {
          document.querySelectorAll(".content-note").forEach((n) => n.remove());
          __T.begin(3);
          const box = (mb) => mb.addBox(0, 0.5, 0, 1, 1, 1, "#ffffff"), name = "wrong" + Object.keys(FOE_DEFS).length;
          defineFoe({ ...FOE_DEFS.archer, id: name, mesh: name, model: { parts: { body: { build: box }, head: { on: "body", at: [0, 1, 0], build: box } }, pose: new Function("p", "s", code) } });
          models = buildAllModels(engine);
          spawnFoe(name, G.player.x + 3, G.player.z);
          for (let i = 0; i < 5; i++) { stepGameplay(1 / 60); renderScene(); }
          return { name, foes: G.enemies.length, mode: appMode, drawn: engine.stats.instances, notes: [...document.querySelectorAll(".content-note")].map((n) => n.textContent) };
        }, code);
        assert.deepEqual([out.foes, out.mode, out.notes.length], [1, "play", 1], code);
        assert.match(out.notes[0], want);
        assert.match(out.notes[0], new RegExp(`^[^:]+: model "${out.name}": pose`), "says where and which");
      }
      // The file, for models of the game
      const file = await page.evaluate(() => {
        document.querySelectorAll(".content-note").forEach((n) => n.remove());
        models.goblin.pose = (p) => { p.tail.rx = 1; };
        spawnFoe("goblin", G.player.x + 3, G.player.z);
        renderScene();
        return document.querySelector(".content-note").textContent;
      });
      assert.match(file, /^src\/content\/foes\/goblin\.js: model "goblin": pose\(\) has an error/);
      errors.length = 0;
    },
  },
  {
    name: "content:foe-errors-do-not-stop-the-run",
    async run(env) {
      const { page, errors } = await env.open(frozen);
      const NEEDS = {
        "e.nothing.x = 1;": /update\(\) has an error: Cannot set properties of undefined/,
        "chase(e, dt, aim);": /e\.vx is NaN, e\.vz is NaN\. Is an argument or a field missing/,
        "e.stateTimer -= e.fuse;": /e\.stateTimer is NaN/,
        "e.dmg *= e.anger;": /e\.dmg is NaN/,
        "hurtPlayer(e.anger);": /hurtPlayer\(\): the damage must be a number, but it is undefined/,
        "if (!runCharge(e, dt, { windup: 0.1, len: 9, width: 2, drag: 0.8, speed: 9, time: 1, rest: 1 }, 1.5)) startCharge(e, aim, { windup: 0.1, len: 9, width: 2, drag: 0.8, speed: 9, time: 1, rest: 1 });": /runCharge\(\): "boost" is 1\.5, but startCharge\(\) got 1\./,
        "keepDistance(e, dt, aim, { near: 5, far: 9, back: 1, circel: 2, circle: 1, grip: 4 });": /keepDistance\(\): unknown field "circel"/,
        "startCharge(e, aim, { windup: 1, len: 9, width: 2, drag: 0.8, speed: 20, time: 0.5, rest: 1 });": /startCharge\(\): "len" is 9, but it runs 10\.0 metres/,
        "damageEnemy(e, e.power, 0, 0, 0, false);": /damageEnemy\(\): the damage must be a number, but it is undefined/,
        "startCharge(e, aim, { windUp: 1, len: 9, width: 2, drag: 0.8, speed: 9, time: 1, rest: 1 });": /startCharge\(\): unknown field "windUp", did you mean "windup"/,
        "shockwave(e, { maxR: 9, speed: 9, dmg: 1, life: 1, dealy: 1 });": /shockwave\(\): unknown field "dealy", did you mean "delay"/,
        "meteors(2, { spred: 5, r: 2, life: 1, dmg: 1 });": /meteors\(\): unknown field "spred", did you mean "spread"/,
        "meteors({ spread: 5, r: 2, life: 1, dmg: 1 });": /meteors\(\): "count" must be a number/,
        "shoot(e, aim.nx, aim.nz, { kind: 'acid', from: 1, speed: 9, dmg: 1, life: 1, r: 1 });": /shoot\(\): "kind" must be "arrow" or "ember".*, but it is "acid"/,
        "shootFan(e, aim, 3, { kind: 'ember', from: 1, speed: 9, dmg: 1, life: 1, r: 1 });": /shootFan\(\): "gap" must be a number/,
        "shootRing(e, 0, 3, { kind: 'ember', from: 1, dmg: 1, life: 1, r: 1 });": /shoot\(\): missing field "speed"/,
        "summonFoes(e, 'goblyn', 1, 2);": /unknown foe "goblyn" \(known: goblin/,
        "summonFoes(e, 'goblin', 2);": /summonFoes\(\): "spread" must be a number/,
      };
      const notes = await page.evaluate((bodies) => {
        __T.begin(4);
        G.spawnTimer = 1e6; G.weapons = {};
        bodies.forEach((body, i) => {
          defineFoe({ ...FOE_DEFS.goblin, id: "broken" + i, model: undefined, update: new Function("e", "dt", "aim", body) });
          for (const side of [1, -1]) spawnFoe("broken" + i, 20 * side, i); // the second one is not reported again
        });
        spawnFoe("goblin", 0, 30);
        for (let i = 0; i < 30; i++) stepGameplay(1 / 60);
        return [...document.querySelectorAll(".content-note")].map((n) => n.textContent);
      }, Object.keys(NEEDS));
      const wanted = Object.values(NEEDS);
      assert.equal(notes.length, wanted.length, notes.join("\n"));
      wanted.forEach((want, i) => assert.match(notes.find((n) => n.includes(`foe "broken${i}"`)) || "", want));
      const after = await page.evaluate(() => {
        const [goblin, ...others] = G.enemies;
        const note = document.querySelector(".content-note");
        note.click();
        return { left: others.length, goblin: goblin.type, moved: goblin.z < 29, mode: appMode, time: G.elapsed > 0.4, closed: !note.isConnected };
      });
      assert.deepEqual(after, { left: 0, goblin: "goblin", moved: true, mode: "play", time: true, closed: true });

      // A main boss that breaks can be called again, otherwise the run could not be won.
      const boss = await page.evaluate(() => {
        const update = BOSS_DEFS.king.update;
        BOSS_DEFS.king.update = () => { throw new Error("tired"); };
        G.player.x = PORTAL_X; G.player.z = PORTAL_Z + 20;
        summonMainBoss();
        stepGameplay(1 / 60);
        const gone = !G.enemies.some((e) => e.isMainBoss) && !G.mainBossSummoned;
        BOSS_DEFS.king.update = update;
        summonMainBoss();
        stepGameplay(1 / 60);
        return [gone, G.enemies.some((e) => e.isMainBoss)];
      });
      assert.deepEqual(boss, [true, true]);
      errors.length = 0;
    },
  },
  {
    name: "content:lanes-are-long-enough", // for each foe and boss that charges, in each phase: it ends where he does, or further away
    async run(env) {
      const { page } = await env.open(frozen);
      const rows = await page.evaluate(() => {
        const out = [], put = putMark;
        let drawn = 0;
        putMark = (mesh, kind, ...rest) => { if (kind === MARK.lane) drawn = 2 * rest[4]; put(mesh, kind, ...rest); }; // x, z, turn, half of width and length
        // Lengths as an author writes them. A computer finds that 12 * 0.55 is a little more than 6.6
        const usual = [];
        for (let speed = 10; speed <= 30; speed++) for (let time = 20; time <= 100; time += 5) usual.push({ windup: 1, len: speed * time / 100, width: 2, drag: 0.8, speed, time: time / 100, rest: 1 });
        __T.begin(4);
        spawnFoe("golem", 20, 0);
        const refused = usual.filter((charge) => { try { startCharge(G.enemies[0], { nx: 1, nz: 0 }, charge); } catch (_) { return true; } }).map(({ speed, time }) => `${speed} * ${time}`);
        const chargers = [...Object.values(FOE_DEFS), ...Object.values(BOSS_DEFS)].filter((def) => /startCharge/.test(String(def.update)));
        for (const def of chargers) for (let phase = 1; phase <= (def.phases || []).length + 1; phase++) {
          __T.begin(4);
          Object.assign(G, { weapons: {}, props: [], pots: [], shrines: [], chests: [], spawnTimer: 1e9 });
          spawnFoe(Object.keys(FOE_DEFS)[0], 30, 0);
          const e = Object.assign(G.enemies[0], { def, type: def.id, speed: def.speed, radius: def.radius, phase, hp: 1e9, maxHp: 1e9, atkCd: 1 });
          let from = null, way = 0;
          for (let i = 0; i < 60 * 40 && !(from && e.state === "chase"); i++) {
            G.player.hp = G.stats.maxHp; G.player.invuln = 9;
            if (!from) { e.x = 30; e.z = 0; G.player.x = 25 - i / 30 % 16; G.player.z = 0; } // from 5 to 21 metres away: each has his own distance
            const was = e.state;
            stepGameplay(1 / 60);
            const lane = !from && was === "chase" && e.state === "windup" && G.hazards.find((h) => h.kind === "lane");
            if (lane) { renderScene(); from = { ...lane }; }
            if (from) way = Math.max(way, (e.x - from.x) * Math.sin(from.ang) + (e.z - from.z) * Math.cos(from.ang));
          }
          if (from) out.push([def.id, phase, drawn, way]);
        }
        putMark = put;
        return { out, refused, tried: usual.length };
      });
      if (process.env.SHOW) for (const row of rows.out) console.log("        " + row.map((v) => typeof v === "number" ? +v.toFixed(2) : v).join("  "));
      assert(rows.tried > 300);
      assert.deepEqual(rows.refused, [], "these lanes are exactly as long as speed * time");
      for (const [id, phase] of [["golem", 1], ["boar", 1], ["king", 1], ["king", 2], ["king", 3]]) assert(rows.out.some(([who, when, , way]) => who === id && when === phase && way > 10), `${id}, phase ${phase}: ${JSON.stringify(rows.out)}`);
      none(rows.out.filter(([, , drawn, way]) => !(drawn > way - 0.01)), ([id, phase, drawn, way]) => `${id}, phase ${phase}: the lane is ${drawn.toFixed(1)} m long, but he comes ${way.toFixed(1)} m far`);
    },
  },
  {
    name: "content:new-hero-foe-and-map",
    async run(env) {
      await withCopy(env.game, async (copy) => {
        addTestContent(copy); // one file, one line
        const { page } = await env.open({ ...frozen, game: copy.page });
        const out = await page.evaluate(() => {
          const run = (seconds, done = () => false) => { // at most so long
            for (let i = 0; i < seconds * 60 && appMode !== "end" && !done(); i++) {
              if (appMode === "upgrade") pickUpgrade(0, true);
              G.player.hp = G.stats.maxHp;
              if (i % 90 === 0) __T.jump();
              const altar = G.altars.find((a) => !a.done);
              if (altar) __T.steer(altar.x - G.player.x, altar.z - G.player.z); else __T.steer(Math.cos(i * 0.013), Math.sin(i * 0.013));
              stepGameplay(1 / 60);
              __T.now += 1000 / 60;
              for (const e of G.enemies) { seen.add(e.type); if (e.type === "test-slime") top = Math.max(top, e.y - terrainHeight(e.x, e.z)); if (e.state !== "chase") did.add(`${e.type} ${e.state}`); }
              for (const { kind } of [...G.projectiles, ...G.hazards]) if (/^(test|meteor)/.test(kind)) did.add(kind);
              if (i % 60 === 0) { updateHUD(60); renderScene(); }
            }
          };
          const seen = new Set(), did = new Set();
          let top = 0;
          __T.begin(5);
          document.querySelector("#start-difficulty input[value=test-mild]").click(); // it has a button by itself
          startRun({ hero: "test-hero", map: "test-island" });
          const start = [G.hero.id, G.map.id, G.difficulty.id, G.player.x, Object.keys(G.weapons).join(), document.getElementById("hero-name").textContent];
          run(61);
          // Split up when killed, and the same blow does not reach the parts
          G.enemies = [];
          spawnFoe("test-slime", G.player.x + 20, G.player.z);
          killEnemy(G.enemies[0]);
          G.spawnTimer = 9; G.weapons = {};
          stepGameplay(1 / 60);
          const parts = G.enemies.map((e) => e.type).join();
          // The portal is in the east and looks west, to the spawn point; the player is pulled towards the middle.
          G.player.x = -30; G.player.z = 0;
          summonMainBoss();
          const pulled = Math.round(Math.hypot(G.player.x - PORTAL_X, G.player.z - PORTAL_Z)), inside = G.player.x < PORTAL_X;
          const idol = G.enemies.find((e) => e.isMainBoss), front = idol.x < PORTAL_X, phases = [], says = [];
          for (const phase of [2, 3]) {
            __GAME__.damageBossToPhase(phase);
            updateHUD(60);
            says.push(document.getElementById("announce-banner").textContent, document.getElementById("boss-status-tag").textContent);
            phases.push([idol.phase, idol.shielded, G.altars.length]);
            run(40, () => !idol.shielded);
            phases.push([idol.phase, idol.shielded, G.altars.length]);
          }
          run(8);
          const escort = G.enemies.filter((e) => e.type === "test-slimelet").length;
          __GAME__.killBoss();
          return {
            start, seen: [...seen].sort().join(), did: [...did].sort(), hopped: top > 1.4, parts, pulled, inside, front, phases, says, escort: escort > 0 && escort <= 4,
            mode: appMode, end: document.getElementById("end-sub").textContent, notes: document.querySelectorAll(".content-note").length,
          };
        });
        assert.deepEqual(out, {
          start: ["test-hero", "test-island", "test-mild", -14, "firestaff", "Testa — Lady of the Bench"],
          seen: "goblin,test-crab,test-idol,test-slime,test-slimelet,test-wisp", hopped: true, parts: "test-slimelet,test-slimelet",
          did: ["meteor", "test-crab charge", "test-crab windup", "test-idol shielded", "test-idol stunned", "test-puddle", "test-spit"],
          pulled: 18, inside: true, front: true, phases: [[2, true, 1], [2, false, 0], [3, true, 2], [3, false, 0]], escort: true,
          says: ["⚡ CAPTURE 1 RUNIC ALTAR TO SHATTER SHIELD!", "SHIELD • 1 ALTAR", "⚡ CAPTURE 2 RUNIC ALTARS TO SHATTER SHIELD!", "SHIELD • 2 ALTARS"],
          mode: "end", end: "You vanquished The Test Idol and saved Test Island!", notes: 0,
        });
      });
    },
  },
  {
    name: "content:switching-leaves-nothing-behind",
    async run(env) {
      await withCopy(env.game, async (copy) => {
        addTestContent(copy);
        const { page } = await env.open({ ...frozen, game: copy.page });
        const out = await page.evaluate(() => {
          const defs = () => JSON.stringify([HEROES, FOE_DEFS, BOSS_DEFS, MAPS, PROPS, WEAPONS]);
          // A short run and everything that depends on hero and map
          const play = (choice) => {
            __T.begin(7);
            __T.seed(7);
            startRun(choice);
            for (let i = 0; i < 600; i++) { G.player.hp = G.stats.maxHp; __T.steer(Math.cos(i * 0.02), Math.sin(i * 0.02)); if (appMode === "upgrade") pickUpgrade(0, true); stepGameplay(1 / 60); }
            updateHUD(60);
            renderScene();
            numbers = [ARENA_RADIUS, PORTAL_X, PORTAL_Z, BOSS_ARENA_R, models.terrain.count / 6]; // two triangles per square
            return JSON.stringify([G, numbers, PORTAL_YAW, document.body.innerText, engine.drawCalls]);
          };
          let numbers;
          const island = { hero: "test-hero", map: "test-island" }, before = defs();
          const first = [play(), play(island)], again = [play()];
          const valleyNumbers = numbers;
          again.push(play(island));
          restartRun();
          return { valleyNumbers, islandNumbers: numbers, valley: first[0] === again[0], island: first[1] === again[1], differ: first[0] !== first[1], defs: before === defs(), restart: [G.hero.id, G.map.id] };
        });
        assert.deepEqual(out, {
          valleyNumbers: [110, 0, -77, 38, 124 * 124], islandNumbers: [44, 24, 4, 22, 58 * 58], // squares of about 2 x 2 over the arena and 14 around it
          valley: true, island: true, differ: true, defs: true, restart: ["test-hero", "test-island"],
        });
      });
    },
  },
];
