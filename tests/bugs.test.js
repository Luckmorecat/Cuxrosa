/* Bugs, written before their fix. `xfail` marks a test that is expected to fail, with the reason and the failure it must
   show. When the bug is fixed the runner says so: delete the xfail entry, and the test guards the fix. */
"use strict";
const assert = require("assert");
const { countColours, chooseGraphics } = require("./lib/game.js");

const frozen = { frozen: true };
const slots = (page) => page.evaluate(() => document.getElementById("ui-slots").textContent);

/* In the page, for rule:difficulty-*: fight(difficulty, id, options) lets the hero run around and stand still for 24 seconds in front
   of one foe or boss, from the end of the stage on or from `elapsed` on. What does it do, what does a blow take, and does everything
   warn as long and run as fast as it says? `beside`: other foes, [id, damage of their blows]. */
function setUpFights() {
  window.drawScene = () => {}; // faster
  const hurt = hurtPlayer, near = (a, b) => Math.abs(a - b) < 1.5 * TICK;

  // The hazards and shots of a fight, picture by picture
  class Watch {
    constructor(foe) { Object.assign(this, { foe, seen: new Map(), kinds: new Set(), wrong: [], lane: null, charges: 0 }); }
    look(i, stateBefore) {
      const { foe, seen, wrong } = this;
      for (const x of [...G.hazards, ...G.projectiles]) {
        const speed = x.kind === "shockwave" ? x.speed : x.vx === undefined ? 0 : Math.hypot(x.vx, x.vz), last = seen.get(x);
        if (!last) {
          this.kinds.add([x.kind, x.maxLife, x.delay?.toFixed(2), speed.toFixed(1), x.kind === "lane" ? "" : x.r.toFixed(1)].join());
          if (x.kind === "lane" && Math.hypot(x.x - foe.x, x.z - foe.z) < 1) this.lane = x; // his own
        } else if (speed && !(last.wait > 0)) {
          const went = x.vx === undefined ? x.r - last.r : Math.hypot(x.x - last.x, x.z - last.z);
          if (Math.abs(went / (speed * TICK) - 1) > 0.01) wrong.push(`${x.kind} runs ${(went / TICK).toFixed(1)} m in a second, not ${speed.toFixed(1)}`);
        }
        seen.set(x, { at: i, delay: x.delay, ...last, x: x.x, z: x.z, r: x.r, wait: x.delay });
      }
      if (stateBefore === "windup" && foe.state === "charge") {
        const time = (i - seen.get(this.lane).at) * TICK;
        this.charges++;
        if (!near(time, this.lane.maxLife)) wrong.push(`charges ${time.toFixed(2)} s after its lane of ${this.lane.maxLife} s`);
      }
      for (const [x, first] of seen) {
        const time = (i - first.at) * TICK;
        if (first.over || !time) continue;
        if (x.kind === "meteor" && !G.hazards.includes(x)) { first.over = true; if (!near(time, x.maxLife)) wrong.push(`a meteor falls after ${time.toFixed(2)} s, not ${x.maxLife}`); }
        else if (x.kind === "shockwave" && !(x.delay > 0)) { first.over = true; if (!near(time, first.delay)) wrong.push(`a wave starts after ${time.toFixed(2)} s, not ${first.delay}`); }
      }
    }
  }

  window.fight = (difficulty, id, { elite = false, elapsed = MAP.duration, phase = 1, shield = false, beside = [] } = {}) => {
    __T.begin(5);
    G = freshState();
    Object.assign(G, { difficulty, weapons: {}, spawnTimer: 1e6, elapsed, timeLeft: 1e6, props: [], pots: [], shrines: [], chests: [] });
    const p = G.player, blows = {}, rests = {};
    p.x = PORTAL_X; p.z = PORTAL_Z + 16;
    if (id === MAP.mainBoss) summonMainBoss(); else if (BOSS_DEFS[id]) addBoss(BOSS_DEFS[id], p.x, p.z - 9); else spawnFoe(id, p.x, p.z - 9, elite);
    const [foe] = G.enemies, watch = new Watch(foe);
    beside.forEach(([other, dmg]) => { spawnFoe(other, p.x, p.z + 9); G.enemies[G.enemies.length - 1].dmg = dmg; });
    if (phase > 1) { foe.phase = phase; if (shield) { foe.phase--; enterBossShieldPhase(foe, 1); G.altars = []; } }
    p.hp = G.stats.maxHp = 1e6; // too much for worstBlow, that has a test of its own
    window.hurtPlayer = (dmg) => { const { hp } = p; p.invuln = 0; hurt(dmg); if (p.hp < hp) blows[dmg] = hp - p.hp; };
    let did = "", rest = null;
    for (let i = 0; i < 60 * 24; i++) {
      __T.steer(Math.cos(i * 0.02), Math.sin(i * 0.02), i % 600 < 300 ? 0.9 : 0);
      const { atkCd, state } = foe;
      for (const t = G.elapsed; G.elapsed === t;) stepGameplay(TICK); // a hard blow stops the time for a moment
      // How many seconds does each rest take that it gives itself?
      const calm = state === "chase", begins = foe.atkCd > atkCd || (state === "charge" && foe.state === "chase");
      if (rest && calm) rest.time += TICK;
      if (rest && calm && (begins || foe.state !== "chase")) { rests[rest.long] = +rest.time.toFixed(2); rest = null; }
      if (begins) rest = foe.state === "chase" ? { long: foe.atkCd.toFixed(1), time: 0 } : null;
      watch.look(i, state);
      did += JSON.stringify([foe.x, foe.z, foe.state, foe.stateTimer, foe.atkCd, G.hazards.map((h) => [h.kind, h.x, h.z, h.r, h.life, h.len, h.width]), G.projectiles.map((q) => [q.x, q.z, q.r])]);
    }
    window.hurtPlayer = hurt;
    const { charges, wrong, kinds, seen } = watch;
    return { blows, did, rests, charges, wrong, kinds: [...kinds].sort(), makes: [...(charges ? [foe.dmg] : []), ...[...seen.keys()].map((x) => x.dmg).filter(Boolean)] };
  };

  // Everybody, early and late, on Easy, Normal and Hard. The king has the pace of Easy here, to compare what he does
  window.BESIDE = [["golem", 71], ["archer", 73]]; // blows that nobody else has
  window.allFights = () => [
    ...Object.keys(FOE_DEFS).flatMap((id) => [false, true].flatMap((elite) => [0, MAP.duration, 480].map((elapsed) => [id, { elite, elapsed }]))),
    ...Object.keys(MINIBOSS_DEFS).flatMap((n) => [75, MAP.duration].map((elapsed) => [MINIBOSS_DEFS[n].id, { elapsed }])),
    ["king", { elapsed: 0 }], ["king", { phase: 2 }], ["king", { phase: 3 }], ["king", { phase: 3, shield: true }], ["king", { beside: BESIDE }],
  ].map(([id, o]) => ({
    id, what: `${id} ${JSON.stringify(o)}`, full: id === "king" || o.elapsed >= MAP.duration,
    fights: Object.values(DIFFICULTIES).map((d) => fight(id === "king" ? { ...d, mainBossPace: 1 } : d, id, o)),
  }));
}

module.exports = [
  {
    name: "bug:king-dies-from-fire",
    async run(env) {
      const { page } = await env.open(frozen);
      const out = await page.evaluate(() => {
        __T.begin(1);
        G.spawnTimer = 1e6; G.weapons = {};
        G.player.x = PORTAL_X; G.player.z = PORTAL_Z + 25;
        summonMainBoss();
        const k = G.enemies[0];
        k.phase = 3; k.hp = 1;
        const blast = () => ({ kind: "blast", x: 0, y: 0, z: 0, r: 1, life: 5, maxLife: 5 });
        G.hazards.push(blast(), blast(), { kind: "firepatch", x: k.x, y: k.y, z: k.z, r: 3, life: 1, maxLife: 1, tick: 0 });
        try { stepGameplay(1 / 60); } catch (e) { return "threw: " + e.message; }
        return appMode + " " + G.mainBossDefeated;
      });
      assert.equal(out, "end true", out);
    },
  },
  {
    name: "bug:king-dies-from-thorns",
    async run(env) {
      const { page } = await env.open(frozen);
      const out = await page.evaluate(() => {
        __T.begin(1);
        G.spawnTimer = 1e6; G.weapons = {};
        G.relics.spiky = 1; recomputeStats(G);
        G.player.x = PORTAL_X; G.player.z = PORTAL_Z + 8; G.player.y = terrainHeight(G.player.x, G.player.z);
        summonMainBoss();
        const k = G.enemies[0], p = G.player;
        k.phase = 3; k.hp = 1; k.state = "stunned"; k.stunTimer = 5;
        const blast = () => ({ kind: "blast", x: 0, y: 0, z: 0, r: 1, life: 5, maxLife: 5 });
        G.hazards.push(blast(), blast(), { kind: "meteor", x: p.x, y: p.y, z: p.z, r: 4, life: 0.001, maxLife: 1, dmg: 10 });
        try { stepGameplay(1 / 60); } catch (e) { return "threw: " + e.message; }
        return appMode + " " + G.mainBossDefeated;
      });
      assert.equal(out, "end true", out);
    },
  },
  {
    name: "bug:run-ends-twice",
    async run(env) {
      // Win and death in the same step: what happened first counts, the end screen must not change its mind
      const { page } = await env.open(frozen);
      const out = await page.evaluate(() => {
        const ends = [], finish = finishRun;
        window.finishRun = (won) => { ends.push(won); finish(won); };
        const fight = () => {
          __T.begin(1);
          G.spawnTimer = 1e6; G.weapons = {};
          summonMainBoss();
          const k = G.enemies[0];
          k.phase = 3; k.hp = 1; k.state = "stunned"; k.stunTimer = 5;
          return k;
        };
        // Thorns kill the king with the blow that would have killed the hero
        let king = fight();
        G.relics.spiky = 1; recomputeStats(G);
        G.player.hp = 1; G.player.x = king.x + 2; G.player.z = king.z;
        hurtPlayer(500);
        const thorns = ends.splice(0).join() + " " + document.getElementById("end-title").textContent.trim();
        // The hero falls, and later in the step his fire kills the king
        king = fight();
        G.player.hp = 1; G.player.invuln = 0;
        hurtPlayer(500);
        damageEnemy(king, 999, 0, 0, 0, false);
        const late = ends.splice(0).join() + " " + document.getElementById("end-title").textContent.trim();
        return { thorns, late };
      });
      assert.match(out.thorns, /^true .*VICTORY/, "thorns: " + out.thorns);
      assert.match(out.late, /^false .*BONKED/, "killed after the death: " + out.late);
    },
  },
  ...[["pow_overcharge", "⚡", 8], ["pow_magnet", "🧲", 6]].map(([kind, icon, secs]) => ({
    name: `bug:${kind.slice(4)}-badge`,
    async run(env) {
      const { page } = await env.open(frozen);
      const play = (s) => page.evaluate((n) => { for (let i = 0; i < n; i++) __T.pump(50); }, s * 20); // the real frame loop, 50 ms a frame
      await page.evaluate((k) => {
        __T.begin(1); __T.pump(0);
        G.spawnTimer = 1e6; G.weapons = {}; G.pots = []; G.shrines = []; G.chests = [];
        G.gems = [{ kind: k, val: 1, x: G.player.x, y: G.player.y, z: G.player.z, vy: 0, bob: 0 }];
      }, kind);
      await play(0.5);
      assert((await slots(page)).includes(`${icon} ${secs}s`), `badge missing after pickup, slots read "${await slots(page)}"`);
      await play(3);
      assert((await slots(page)).includes(`${icon} ${secs - 3}s`), `badge does not count down, slots read "${await slots(page)}"`);
      await play(secs - 3);
      assert(!(await slots(page)).includes(icon), `badge still there after the effect ended, slots read "${await slots(page)}"`);
    },
  })),
  {
    name: "bug:speed-depends-on-frame-rate",
    async run(env) {
      const { page } = await env.open(frozen);
      const run = (fps) => page.evaluate((f) => {
        __T.begin(1); __T.pump(0);
        G.spawnTimer = 1e6; G.weapons = {}; G.props = []; G.pots = []; G.shrines = []; G.chests = [];
        keys.KeyW = true; inputState.jumpQueue = 0.14;
        const y0 = G.player.y;
        let apex = 0;
        for (let i = 0; i < Math.round(f * 0.6); i++) { __T.pump(1000 / f); apex = Math.max(apex, G.player.y - y0); }
        keys.KeyW = false;
        return { distance: Math.hypot(G.player.x, G.player.z), apex };
      }, fps);
      const at60 = await run(60);
      for (const fps of [20, 30, 144]) {
        const r = await run(fps);
        const off = r.distance / at60.distance - 1, offJump = r.apex / at60.apex - 1;
        // One 60 Hz step more or less is 2.8% of this run.
        assert(Math.abs(off) < 0.06, `at ${fps} FPS the player gets ${Math.abs(off * 100).toFixed(0)}% ${off > 0 ? "farther" : "less far"} in 0.6 s than at 60 FPS`);
        assert(Math.abs(offJump) < 0.06, `at ${fps} FPS a jump gets ${Math.abs(offJump * 100).toFixed(0)}% ${offJump > 0 ? "farther" : "less far"} up than at 60 FPS`);
      }
    },
  },
  ...["high", "medium", "low", "custom"].map((quality) => ({
    name: `rule:foe-caps-${quality}`, // what a device can draw must not decide how hard the game is
    async run(env) {
      const { page } = await env.open(frozen);
      const most = (elapsed) => page.evaluate(([q, el]) => {
        if (q === "custom") useGraphics({ ...QUALITIES.low.values, shade: "full", fx: "max", outline: "off" }); else __GAME__.setQuality(q);
        if (engine.quality !== q) throw new Error("another setting: " + engine.quality);
        __T.begin(5);
        G.weapons = {}; G.elapsed = el; G.timeLeft = 300 - el; G.mini1Spawned = G.mini2Spawned = true; G.swarmWave = 2;
        let n = 0;
        for (let i = 0; i < 60 * 40; i++) {
          G.player.hp = 100; G.gems = [];
          stepGameplay(1 / 60);
          if (appMode !== "play") throw new Error("the run was interrupted: " + appMode);
          n = Math.max(n, G.enemies.length);
        }
        return n;
      }, [quality, elapsed]);
      const normal = await most(200), swarm = await most(301);
      assert.equal(normal, 30, `at most ${normal} foes in normal play, not 30`);
      assert.equal(swarm, 46, `at most ${swarm} foes in the final swarm, not 46`);
    },
  })),
  {
    name: "rule:called-foes-stop-at-46", // also before the final swarm, and whoever calls. A lich who gets nobody attacks in no other way
    async run(env) {
      const { page } = await env.open(frozen);
      const out = await page.evaluate(() => {
        const field = (foes) => { // that many, besides the lich and one who is dead: those two do not count
          __T.begin(5);
          Object.assign(G, { weapons: {}, spawnTimer: 1e6 });
          spawnMiniBoss("lich");
          for (let i = 0; i <= foes; i++) spawnFoe("goblin", 30, i);
          G.enemies[1].dead = true;
          return G.enemies[0];
        };
        const calls = [0, 43, 44, 46, 50].map((foes) => {
          const lich = field(foes);
          lich.atkCd = 0;
          __T.forced.push(0.9); // of all his attacks this one
          stepGameplay(1 / 60);
          return [foes, G.enemies.length - 1, G.projectiles.length + G.hazards.length, lich.atkCd];
        });
        summonFoes(field(0), "goblin", 99, 5); // new content may ask for any number
        return { calls, many: G.enemies.length - 2 };
      });
      assert.deepEqual(out, { calls: [[0, 3, 0, 2.8], [43, 46, 0, 2.8], [44, 46, 0, 2.8], [46, 46, 0, 2.8], [50, 50, 0, 2.8]], many: 46 });
    },
  },
  {
    name: "rule:difficulty-grows-with-the-run", // along its curve, all of it from the end of the stage on. On Easy every number is as it stands in the content
    async run(env) {
      const { page } = await env.open(frozen);
      const TIMES = [0, 75, 150, 225, 300, 480];
      const out = await page.evaluate((TIMES) => Object.fromEntries(Object.keys(DIFFICULTIES).map((difficulty) => [difficulty, TIMES.map((elapsed) => {
        __T.begin(5);
        G = freshState({ difficulty });
        Object.assign(G, { weapons: {}, elapsed, timeLeft: MAP.duration - elapsed, finalSwarm: elapsed >= MAP.duration });
        const golem = (spawnFoe("golem", 30, 0), G.enemies.pop());
        G.player.hp = G.stats.maxHp = 1e4;
        hurtPlayer(1000);
        const hurt = 1e4 - G.player.hp;
        G.spawnTimer = 0;
        updateSpawner(G, TICK);
        const wait = G.spawnTimer;
        // Place, distance and kind do not matter. The fourth number decides whether it is an elite: which part of all numbers does?
        let elites = 0, chests = 0;
        for (let i = 0; i < 1000; i++) { __T.forced.push(0, 0, 0, i / 1000); spawnWaveFoe(); elites += G.enemies.pop().elite; }
        for (let i = 0; i < 1000; i++) { G.enemies = []; G.chests = []; spawnFoe("goblin", 0, 0, true); killEnemy(G.enemies[0]); chests += G.chests.length; }
        const boar = addBoss(BOSS_DEFS.boar, 0, 0).maxHp;
        G.enemies = [];
        summonMainBoss();
        G.spawnTimer = 0;
        updateSpawner(G, TICK);
        const escort = 1 / G.spawnTimer;
        return { foeHp: golem.maxHp, dmg: golem.dmg, speed: golem.speed, damage: hurt, foes: 1 / wait, elites: elites / 1000, eliteChests: chests / 1000, bossHp: boar, king: G.enemies[0].maxHp, escort };
      })])), TIMES);
      const { easy, normal, hard } = out, factors = await page.evaluate(() => DIFFICULTIES);
      if (process.env.SHOW) for (const id in out) { console.log(id); console.table(out[id]); }
      // As it was before there were difficulties
      assert.deepEqual([easy[0], easy[4]].map(({ foeHp, dmg, damage, foes, bossHp, king, escort }) => [foeHp, dmg, damage, +(1 / foes).toFixed(3), bossHp, king, +(1 / escort).toFixed(3)]),
        [[135, 20, 1000, 1.35, 1050, 4800, 3.2], [Math.round(135 * 3.25), 34, 1000, 0.32, 1575, 4800, 3.2]]);
      assert.deepEqual(easy.map((x) => x.elites), [0, 0.085, 0.085, 0.085, 0.085, 0.085]);
      assert(easy.every((x) => Math.abs(x.eliteChests - 0.65) < 0.06), "free chests on Easy");
      const near = (a, b, what) => assert(Math.abs(a / b - 1) < 0.03, `${what}: ${a}, not ${b}`);
      for (const [id, list] of Object.entries({ normal, hard })) {
        list.forEach((now, i) => {
          const t = Math.min(1, TIMES[i] / 300) ** factors[id].curve, at = `${id} after ${TIMES[i]} s`;
          for (const field of ["foes", "foeHp", "damage", "bossHp"]) near(now[field] / easy[i][field], 1 + (factors[id][field] - 1) * t, `${at}, ${field}`);
          if (i) near(now.elites / 0.085, 1 + (factors[id].elites - 1) * t, `${at}, elites`);
          assert(Math.abs(now.eliteChests - factors[id].eliteChests) < 0.06, `${at}: ${now.eliteChests} of the elites leave a chest`);
          // The king and his escort have all of it whenever he is called. A foe is not faster, and its own dmg does not have the factor: that comes when it hits
          near(now.king / 4800, factors[id].bossHp, `${at}, the king`);
          near(now.escort * 3.2, factors[id].foes, `${at}, his escort`);
          assert.deepEqual([now.dmg, now.speed], [easy[i].dmg, easy[i].speed], at);
        });
      }
      // Many fall to the first mini-boss as it is, so there is little more of anything when he comes. Half-way through the stage one feels it on Hard
      for (const field of ["foes", "foeHp", "damage", "bossHp", "elites"]) {
        assert(normal[1][field] <= easy[1][field] * 1.1, `${field} is ${normal[1][field]} on Normal after 75 s, and ${easy[1][field]} on Easy`);
        assert(hard[1][field] <= easy[1][field] * 1.15, `${field} is ${hard[1][field]} on Hard after 75 s, and ${easy[1][field]} on Easy`);
        assert(hard[2][field] >= easy[2][field] * 1.15, `${field} is only ${hard[2][field]} on Hard after 150 s, and ${easy[2][field]} on Easy`);
        for (const i of [1, 2, 3, 4]) assert(easy[i][field] < normal[i][field] && normal[i][field] < hard[i][field], `${field} after ${TIMES[i]} s: Easy, Normal and Hard are no steps`);
      }
      for (const field of ["mainBossDamage", "mainBossPace"]) assert(factors.easy[field] === 1 && factors.normal[field] > 1 && factors.hard[field] > factors.normal[field], `${field}: Easy, Normal and Hard are no steps`);
      assert(easy[4].eliteChests > normal[4].eliteChests && normal[4].eliteChests > hard[4].eliteChests, "free chests are no steps");
    },
  },
  {
    name: "rule:difficulty-changes-no-attack", // the same ways, rests and warnings on Easy, Normal and Hard
    async run(env) {
      const { page } = await env.open(frozen);
      await page.evaluate(setUpFights);
      const list = await page.evaluate(() => allFights().map(({ id, what, fights }) => ({
        id, what, attacks: fights[0].kinds.length, ways: fights.every((x) => x.did === fights[0].did), wrong: fights.flatMap((x) => x.wrong),
      })));
      for (const { id, what, attacks, ways, wrong } of list) {
        assert(attacks || id === "goblin", `${what}: it does not attack`);
        assert(ways, `${what}: it moves, rests or attacks in another way when the game is harder`);
        assert.deepEqual(wrong, [], what);
      }
    },
  },
  {
    // But for the last second of a rest: it has the gesture that announces the next attack. He does so whenever he is called
    name: "rule:difficulty-only-the-king-rests-less",
    async run(env) {
      const { page } = await env.open(frozen);
      await page.evaluate(setUpFights);
      const { list, factors } = await page.evaluate(() => ({
        factors: Object.values(DIFFICULTIES),
        list: [{ elapsed: 0 }, { phase: 1 }, { phase: 2 }, { phase: 3 }].map((o) => ({
          what: `king ${JSON.stringify(o)}`, fights: Object.values(DIFFICULTIES).map((d) => { const { rests, charges, wrong, kinds } = fight(d, "king", o); return { rests, charges, wrong, kinds }; }),
        })),
      }));
      for (const { what, fights } of list) fights.forEach(({ rests, charges, wrong, kinds }, i) => {
        const { name, mainBossPace } = factors[i], where = `${what} on ${name}`;
        if (process.env.SHOW) console.log(where, JSON.stringify(rests), charges, kinds.join(" "));
        assert(charges > 1, `${where}: ${charges} charges`);
        assert.deepEqual(wrong, [], where);
        assert.deepEqual(kinds, fights[0].kinds, `${where}: other warnings`);
        assert.deepEqual(Object.keys(rests), Object.keys(fights[0].rests), `${where}: other rests`);
        assert(Object.keys(rests).length, `${where}: he never rests`);
        for (const long in rests) assert(Math.abs(rests[long] - (1 + (long - 1) / mainBossPace)) < 0.04, `${where}: a rest of ${long} s takes ${rests[long]} s with a pace of ${mainBossPace}`);
      });
    },
  },
  {
    name: "rule:difficulty-hurts-once", // whatever hurts gets its factor once: touches, charges, waves, shots and meteors. The king has one of his own
    async run(env) {
      const { page } = await env.open(frozen);
      await page.evaluate(setUpFights);
      const { list, factors, beside } = await page.evaluate(() => ({
        factors: Object.values(DIFFICULTIES), beside: BESIDE.map(([, dmg]) => String(dmg)),
        list: allFights().map(({ id, what, full, fights }) => ({ id, what, full, makes: fights[0].makes, blows: fights.map((x) => x.blows) })),
      }));
      const made = {}, hits = {};
      for (const { id, what, full, blows, makes } of list) {
        if (process.env.SHOW) console.log(what, JSON.stringify(blows));
        const [easy, ...harder] = blows, all = Object.keys(easy);
        assert(all.length, `${what}: never hits`);
        for (const dmg of makes) (made[id] ||= new Set()).add(String(dmg));
        for (const dmg of all) {
          (hits[id] ||= new Set()).add(dmg);
          assert.equal(easy[dmg], Number(dmg), `${what}: on Easy a blow of ${dmg} takes ${easy[dmg]}`);
        }
        harder.forEach((list, i) => {
          assert.deepEqual(Object.keys(list), all, `${what}: a number has the factor already`);
          if (!full) return; // the factor still grows during the fight
          for (const dmg of all) assert.equal(list[dmg], Math.round(dmg * factors[i + 1][id === "king" && !beside.includes(dmg) ? "mainBossDamage" : "damage"]), `${what}: a blow of ${dmg}`);
        });
      }
      for (const id of ["boar", "lich", "king"]) assert.deepEqual([...made[id]].filter((dmg) => !hits[id].has(dmg)), [], `the test has not seen all blows of ${id}`);
      for (const dmg of beside) assert(hits.king.has(dmg), `nobody beside the king has hit with ${dmg}`);
    },
  },
  {
    name: "rule:difficulty-leaves-the-hero-room", // no blow kills at full health, and the moments in which nothing can hurt him are as long as on Easy
    async run(env) {
      const { page } = await env.open(frozen);
      const out = await page.evaluate(() => {
        window.drawScene = () => {};
        return Object.values(DIFFICULTIES).map((difficulty) => {
          const begin = () => { __T.begin(5); Object.assign(G, { difficulty, weapons: {}, spawnTimer: 1e6, elapsed: MAP.duration, timeLeft: 1e6 }); };
          // What is left after a blow that would kill him three times: with full health, with a shield as well, and after the second one
          const left = [[0, 1], [30, 1], [0, 2]].map(([shield, times]) => {
            begin();
            G.player.shield = shield;
            for (let i = 0; i < times; i++) { G.player.invuln = 0; hurtPlayer(300 + shield); }
            return Math.max(0, G.player.hp / G.stats.maxHp);
          });
          const time = (goesOn) => { let ticks = 0; while (goesOn() && ticks < 600) { stepGameplay(TICK); ticks++; } return +(ticks * TICK).toFixed(2); };
          const p = () => G.player, king = () => G.enemies.find((e) => e.isMainBoss), seconds = {};
          begin();
          hurtPlayer(2);
          seconds["after a blow"] = time(() => p().invuln > 0);
          begin();
          G.stats.maxShield = 30;
          hurtPlayer(2);
          seconds["until his shield comes back"] = time(() => p().shieldDelay > 0);
          begin();
          summonMainBoss();
          seconds["until the king can hurt him"] = time(() => king().harmless > 0);
          enterBossShieldPhase(king(), 1);
          finishBossAltars();
          seconds["while the king is stunned"] = time(() => king().state === "stunned");
          return { difficulty, left, seconds };
        });
      });
      if (process.env.SHOW) console.log(out.map(({ left, seconds }) => [left, seconds]));
      for (const { difficulty: { name, worstBlow }, left: [once, shield, twice], seconds } of out) {
        for (const share of [once, shield]) assert.equal(share, +(1 - worstBlow).toFixed(2), `${name}: left after the worst blow`);
        assert.equal(twice, 0, `${name}: the second one has to kill`);
        assert.deepEqual(seconds, out[0].seconds, name);
      }
      const [easy, normal, hard] = out.map(({ left }) => left[0]);
      assert.equal(easy, 0, "Easy is as it was");
      assert(normal > 0 && hard > 0, "one blow can kill a hero with full health");
      for (const [what, time] of Object.entries(out[0].seconds)) assert(time > 0.4 && time < 9, `${what}: ${time} s`);
    },
  },
  ...["normal", "hard"].map((difficulty) => ({
    name: `rule:foe-caps-on-${difficulty}`, // faster, but never more at once: weak devices are planned for 46
    async run(env) {
      const { page } = await env.open(frozen);
      const out = await page.evaluate((difficulty) => {
        window.drawScene = () => {};
        const most = (elapsed, king) => {
          __T.begin(5);
          G = freshState({ difficulty });
          Object.assign(G, { weapons: {}, elapsed, timeLeft: MAP.duration - elapsed });
          if (king) { G.swarmWave = MAP.swarms.length; G.mini1Spawned = G.mini2Spawned = true; summonMainBoss(); }
          let n = 0;
          for (let i = 0; i < 60 * 50; i++) {
            Object.assign(G.player, { hp: 1e6, invuln: 1 }); G.gems = [];
            stepGameplay(1 / 60);
            if (appMode !== "play") throw new Error("the run was interrupted: " + appMode);
            n = Math.max(n, regularFoes());
          }
          return n;
        };
        return { stage: most(40), lich: most(180), swarm: most(290), king: most(290, true) }; // with the swarms of the map and what the lich calls
      }, difficulty);
      assert(out.stage >= 30 && out.stage <= 46 && out.lich <= 46, JSON.stringify(out));
      assert.deepEqual([out.swarm, out.king], [46, 8], "in the final swarm, and beside the king");
    },
  })),
  {
    name: "rule:king-appears-harmless", // he may appear on top of the hero. Only his touch, only he, for one second of the game's clock
    async run(env) {
      const { page } = await env.open(frozen);
      const out = await page.evaluate(() => {
        window.drawScene = () => {}; // faster
        const step = stepGameplay, usual = { appear: summonMainBoss, hz: 60, quality: "high", also() {} };
        // The hero stays close to a boss from the moment that he appears: the step that hurts him first, pictures of a push that does nothing, and does one announce it?
        const meet = (options) => {
          const { appear, hz, quality, also } = { ...usual, ...options };
          __GAME__.setQuality(quality);
          __T.begin(5); __T.pump(0);
          Object.assign(G, { weapons: {}, spawnTimer: 1e6, props: [], pots: [], shrines: [], chests: [] });
          appear();
          const [boss] = G.enemies, p = G.player, hp = p.hp;
          const follow = () => { p.x = boss.x; p.z = boss.z + boss.radius; };
          let steps = 0, vain = 0, announced = false;
          window.stepGameplay = (dt) => { if (p.hp === hp) { const t = G.elapsed; follow(); step(dt); if (G.elapsed > t) steps++; } };
          follow();
          also(boss);
          for (let i = 0; i < hz * 2 && p.hp === hp; i++) {
            __T.pump(1000 / hz);
            if (p.hp === hp && stateOfFoe(boss, models[boss.mesh]).touch) { if (boss.harmless > 0.2) vain++; else announced = true; }
            if (i === 5) hitPause(0.2, true); // his second waits, too
            if (i === 9) { setModeUI("pause"); for (let k = 0; k < hz * 2; k++) __T.pump(1000 / hz); setModeUI("play"); }
          }
          return [steps, vain, announced];
        };
        return {
          everywhere: [30, 60, 144].flatMap((hz) => ["high", "medium", "low"].map((quality) => meet({ hz, quality }).join())),
          wave: meet({ also: (king) => shockwave(king, { maxR: 9, speed: 15, dmg: 5, life: 1 }) })[0],
          shot: meet({ also: (king) => shoot(king, 0, 1, { kind: "ember", from: 1, speed: 9, dmg: 5, life: 1, r: 0.7 }) })[0],
          meteor: meet({ also: () => meteors(1, { direct: 1, spread: 0, r: 4, life: 0.2, dmg: 5 }) })[0],
          others: Object.values(MINIBOSS_DEFS).map(({ id }) => meet({ appear: () => spawnMiniBoss(id) })[0]),
        };
      });
      assert.deepEqual([...new Set(out.everywhere)], ["60,0,true"], `steps until his touch hurts, pushes for nothing, and one in time: ${out.everywhere.join(" ")}`);
      assert(out.wave < 20 && out.shot < 20 && out.meteor < 20, `what else he does hurts at once: ${JSON.stringify(out)}`);
      assert.deepEqual([...new Set(out.others)], [1], "mini-bosses hurt at once");
    },
  },
  {
    name: "bug:graphics-context-loss",
    async run(env) {
      const { page } = await env.open();
      await page.evaluate(() => {
        startRun();
        window.testLoss = document.getElementById("gl-canvas").getContext("webgl").getExtension("WEBGL_lose_context");
        testLoss.loseContext();
      });
      await page.waitForTimeout(200);
      const back = await page.evaluate(async () => {
        try { testLoss.restoreContext(); } catch (_) { /* reported below */ }
        const gl = document.getElementById("gl-canvas").getContext("webgl");
        for (let i = 0; i < 20 && gl.isContextLost(); i++) await new Promise((r) => setTimeout(r, 50));
        return !gl.isContextLost();
      });
      assert(back, "the graphics context stays lost");
      const colours = await countColours(page);
      assert(colours > 150, `after the context came back the picture has only ${colours} colours`);
      const t = await page.evaluate(() => { if (appMode === "pause") setModeUI("play"); return G.elapsed; });
      await page.waitForFunction((x) => G.elapsed > x, t, { timeout: 5000 });
    },
  },
  {
    name: "bug:settings-forgotten",
    async run(env) {
      const { page } = await env.open();
      const labels = () => page.evaluate(() => ["btn-start-gfx", "btn-gfx", "btn-start-sfx"].map((id) => document.getElementById(id).textContent).join(" | ") + " | " + engine.quality + " | muted " + sfx.muted);
      await chooseGraphics(page, "Preset", "Low");
      await page.click("#btn-start-sfx");
      const chosen = await labels();
      await page.reload();
      const after = await labels();
      assert.equal(after, chosen, `settings forgotten after a reload: "${chosen}" became "${after}"`);
    },
  },
  {
    name: "bug:no-hitstop",
    async run(env) {
      const { page } = await env.open(frozen);
      const longest = await page.evaluate(() => {
        __T.begin(3);
        G.spawnTimer = 1e6;
        G.shrineBonus.crit = 0.5; recomputeStats(G);
        for (let i = 0; i < 4; i++) spawnFoe("goblin", 3 + i, 2, true);
        spawnMiniBoss(1);
        for (const e of G.enemies) e.hp = Math.min(e.hp, 60);
        let most = 0;
        for (let i = 0; i < 60 * 15; i++) {
          G.player.hp = 100;
          stepGameplay(1 / 60);
          if (appMode === "upgrade") pickUpgrade(0, true);
          most = Math.max(most, hitstopTimer);
        }
        return most;
      });
      assert(longest > 0, "the game never pauses for an instant on heavy hits or kills");
      assert(longest <= 0.15, `a hit freezes the game for ${longest.toFixed(2)} s, which is not subtle`);
    },
  },
  {
    name: "bug:preserved-drawing-buffer",
    async run(env) {
      const { page } = await env.open();
      const on = await page.evaluate(() => engine.gl.getContextAttributes().preserveDrawingBuffer);
      assert(!on, "preserveDrawingBuffer is on: that costs phones a copy of the whole picture per frame");
    },
  },
  {
    name: "bug:long-number-over-the-hero", // a shield that is filling up again takes 12.6 of a blow: "-7.4" and worse was to be read
    async run(env) {
      const { page } = await env.open(frozen);
      const out = await page.evaluate(() => {
        __T.begin(1);
        const p = G.player, { hp } = p;
        Object.assign(p, { shield: 12.6, invuln: 0 });
        hurtPlayer(20);
        return [G.floats[G.floats.length - 1].text, +(hp - p.hp).toFixed(6)]; // the rule stays as it is
      });
      assert.deepEqual(out, ["-8", 7.4]);
    },
  },
];
