/* The guide in docs/adding-content.md (guide:*): its examples are put into a copy of the game exactly as they stand there, and
   have to work together: a run with that hero on that map, up to the end of that boss. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { withCopy } = require("./lib/copy.js");
const { openFlashes } = require("./flashes.js");
const { unlisted } = require("./version.js");

const DOCS = path.join(__dirname, "../docs"), GUIDE = fs.readFileSync(path.join(DOCS, "adding-content.md"), "utf8");

// Every block of code. Most begin with the path of their file. The others are the start of a run and the update() of a shooter
const BLOCKS = [...GUIDE.matchAll(/^ *```(.*)\n([\s\S]*?)^ *```$/gm)].map(([, language, text]) => ({ language, text, file: (/^\/\/ (src\/content\/\S+\.js)\n/.exec(text) || [])[1] }));
const EXAMPLES = BLOCKS.filter((b) => b.file).map((b) => [b.file, b.text]);
const [START, SHOOTER] = BLOCKS.filter((b) => !b.file).map((b) => b.text);

// Does what the guide says: one file and one line in the manifest for each example. Somebody may have copied one into the game
function addExamples(copy) {
  for (const [file, text] of EXAMPLES) {
    fs.mkdirSync(path.dirname(path.join(copy.dir, file)), { recursive: true });
    fs.writeFileSync(path.join(copy.dir, file), text);
    if (unlisted(copy.dir).includes(file)) copy.edit("src/manifest.js", '  "src/main.js",', `  "${file}",\n  "src/main.js",`);
  }
  assert.deepEqual(unlisted(copy.dir), []);
}

module.exports = [
  {
    name: "guide:examples", slow: true,
    async run(env) {
      assert.deepEqual(EXAMPLES.map(([file]) => file.split("/")[2]).sort(), ["bosses", "effects", "foes", "heroes", "maps", "props", "weapons"], "one example of each kind");
      assert(BLOCKS.length === EXAMPLES.length + 2 && BLOCKS.every((b) => b.language === "js"), "there is code in the guide that no test runs");
      await withCopy(env.game, async (copy) => {
        addExamples(copy);
        const { page } = await env.open({ frozen: true, game: copy.page });
        const warnings = [];
        page.on("console", (m) => { if (m.type() === "warning" && /src\/content/.test(m.text())) warnings.push(m.text()); });
        await page.reload();
        for (const f of ["harness.js", "scenarios.js"]) await page.addScriptTag({ path: path.join(__dirname, "lib", f) });
        assert.deepEqual(warnings, [], "a model is too large");
        const out = await page.evaluate(([START, SHOOTER]) => {
          const log = { seen: new Set(), effects: 0, shots: 0, lanes: [], charges: [], walked: false, phases: [], bossDid: new Set(), notes: [] };
          const start = playEffect;
          playEffect = (id, ...rest) => { if (id === "hexburst") log.effects++; start(id, ...rest); };
          const states = new Map();
          // At most so many seconds, until done() says so
          const run = (seconds, done = () => false) => {
            for (let i = 0; i < seconds * 60 && appMode !== "end" && !done(); i++) {
              if (appMode === "upgrade") pickUpgrade(0, true);
              G.player.hp = G.stats.maxHp;
              const altar = G.altars.find((a) => !a.done);
              if (altar) __T.steer(altar.x - G.player.x, altar.z - G.player.z); else __T.steer(Math.cos(i * 0.013), Math.sin(i * 0.013));
              stepGameplay(1 / 60);
              __T.now += 1000 / 60;
              if (G.projectiles.some((pr) => pr.kind === "hexbolt")) log.shots++;
              for (const e of G.enemies) {
                log.seen.add(e.type);
                const was = states.get(e);
                if (e.type === "beetle" && e.state === "windup" && was === "chase") log.lanes.push(G.hazards.some((h) => h.kind === "lane" && Math.hypot(h.x - e.x, h.z - e.z) < 0.5));
                if (e.type === "beetle" && e.state === "charge" && was !== "charge") log.charges.push(was);
                if (e.isMainBoss) {
                  if (log.phases.at(-1) !== `${e.phase} ${e.state}`) log.phases.push(`${e.phase} ${e.state}`);
                  if (e.shielded && e.stateTimer > 0 && Math.hypot(e.vx, e.vz) > 0) log.walked = true;
                  if (G.hazards.some((h) => h.kind === "shockwave")) log.bossDid.add("wave");
                  if (G.projectiles.some((pr) => pr.kind === "ember")) log.bossDid.add("spit");
                }
                states.set(e, e.state);
              }
              if (i % 60 === 0) { updateHUD(60); renderScene(); }
            }
          };
          __T.begin(5);
          (0, eval)(START);
          log.start = [G.hero.id, G.map.id, Object.keys(G.weapons).join(), document.getElementById("hero-name").textContent];
          log.lanterns = G.props.filter((prop) => prop.kind === "lantern").length;
          run(200, () => G.finalSwarm);
          log.kills = G.kills;
          defineFoe({ ...FOE_DEFS.archer, id: "test-shooter", model: undefined, hp: 1e6, update: new Function("e", "dt", "aim", SHOOTER) });
          spawnFoe("test-shooter", G.player.x + 10, G.player.z);
          run(8, () => log.shooter = G.projectiles.some((pr) => pr.kind === "ember"));
          G.enemies = G.enemies.filter((e) => e.type !== "test-shooter");
          summonMainBoss();
          run(8);
          __GAME__.damageBossToPhase(2);
          run(40, () => !G.altars.length);
          run(12);
          __GAME__.killBoss();
          log.end = document.getElementById("end-sub").textContent;
          log.notes = [...document.querySelectorAll(".content-note")].map((n) => n.textContent);
          playEffect = start;
          return { ...log, seen: [...log.seen].filter((id) => id !== "test-shooter").sort().join(), bossDid: [...log.bossDid].sort().join() };
        }, [START, SHOOTER]);
        if (process.env.SHOW) console.log(out);
        assert.deepEqual(out.notes, []);
        assert.deepEqual(out.start, ["witch", "marsh", "hex", "Hazel — Witch of the Marsh"]);
        assert.equal(out.seen, "archer,beetle,boar,goblin,toad");
        assert(out.charges.length > 5 && out.charges.every((was) => was === "windup") && out.lanes.every(Boolean), `a charge without a warning: ${out.charges} ${out.lanes}`);
        assert(out.shooter, "the foe that shoots does not shoot");
        assert(!out.walked, "the toad walks under his shield");
        assert(out.lanterns > 15 && out.shots > 100 && out.effects > 20 && out.kills > 20, JSON.stringify(out));
        assert(["1 chase", "2 shielded", "2 stunned", "2 windup", "2 charge"].every((state) => out.phases.includes(state)), out.phases.join());
        assert.equal(out.bossDid, "spit,wave");
        assert.equal(out.end, "You vanquished Old King Croak and saved Moonlit Marsh!");
      });
    },
  },
  // They also pass the tests that the guide names for new models and for a new map
  ...Object.entries({ models: /^models:|^render:feet/, colours: /^render:warnings|^effects:(seen|few)/ }).map(([what, filter]) => ({
    name: `guide:${what}-keep-the-rules`, slow: true,
    async run(env) {
      const wanted = ["models", "render", "effects"].flatMap((file) => require(`./${file}.test.js`)).filter(({ name }) => filter.test(name));
      await withCopy(env.game, async (copy) => {
        addExamples(copy);
        const wrong = [];
        for (const test of wanted) {
          const pages = [], open = async (options) => { const p = await env.open({ ...options, game: copy.page }); pages.push(p); return p; };
          try { await test.run({ ...env, game: copy.page, open }); } catch (err) { wrong.push(`${test.name}: ${err.message}`); }
          for (const p of pages) await p.close().catch(() => {});
        }
        assert.deepEqual(wrong, []);
      });
      return `${wanted.length} tests`;
    },
  })),
  {
    name: "guide:weapon-is-calm", slow: true, // in the two fights in which such a weapon flashes most
    async run(env) {
      return withCopy(env.game, async (copy) => {
        addExamples(copy);
        const said = [];
        for (const format of ["portrait", "desktop"]) {
          const { page } = await openFlashes((o) => env.open({ ...o, game: copy.page }), format);
          const { light, whole } = await page.evaluate(() => measureFight("mostly hex", "day", 2));
          assert(light <= 4 && whole <= 3, `${format}: ${light} flashes in a second, the light of a whole window changes ${whole} times`);
          said.push(light);
        }
        return `${said.join(", ")} in a second`;
      });
    },
  },
  {
    name: "guide:addresses", // of the sandbox: each one opens and shows what the guide says
    async run(env) {
      const addresses = [...GUIDE.matchAll(/`sandbox\.html(\?[^`]+)`/g)].map(([, query]) => query);
      assert(addresses.length > 6, addresses.join());
      await withCopy(env.game, async (copy) => {
        addExamples(copy);
        // The last ones are scenes that need the phases of a boss, and this one has other phases than the king
        for (const query of [...addresses, "?scene=boss-altars&map=marsh&hero=witch", "?scene=boss-fight&map=marsh"]) {
          const { page, close } = await env.open({ url: pathToFileURL(copy.dir + path.sep).href + "sandbox.html" + query });
          await page.waitForFunction(() => typeof Sandbox !== "undefined" && Sandbox.ready || document.getElementById("fatal-error"));
          const wanted = Object.fromEntries(new URLSearchParams(query));
          const found = await page.evaluate(() => ({
            notes: [...document.querySelectorAll("#sbx-problems button, #fatal-error")].map((n) => n.textContent), options: Sandbox.options,
            map: G.map.id, foes: [...new Set(G.enemies.map((e) => e.type))], phase: (G.enemies.find((e) => e.isMainBoss) || {}).phase,
          }));
          assert.deepEqual(found.notes, [], query);
          for (const k in wanted) assert.equal(String(found.options[k]), wanted[k], query);
          if (wanted.map) assert.equal(found.map, wanted.map, query);
          if (wanted.mix) assert.deepEqual(found.foes, [wanted.mix], query);
          if (/^boss/.test(wanted.scene)) assert.equal(found.phase, 2, query);
          await close();
        }
      });
    },
  },
  {
    name: "guide:links-and-numbers",
    async run(env) {
      for (const [, to] of GUIDE.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) assert(fs.existsSync(path.join(DOCS, to)), `the guide links to ${to}, which is not there`);
      const headings = [...GUIDE.matchAll(/^#+ (.+)$/gm)].map(([, text]) => text.toLowerCase().replace(/ /g, "-"));
      for (const [, to] of GUIDE.matchAll(/\]\(#([^)]+)\)/g)) assert(headings.includes(to), `there is no heading #${to}`);
      const { page } = await env.open({ frozen: true });
      const { triangles: { foe, hero, boss, prop }, parts, shapes } = await page.evaluate(() => MODEL_LIMITS);
      const says = `At most ${foe} for a foe, ${hero} for a hero, ${boss} for a boss and ${prop} for a prop, and ${parts} parts with ${shapes} different shapes`;
      assert(GUIDE.includes(says), `the guide does not say any more: ${says}`);
    },
  },
];
