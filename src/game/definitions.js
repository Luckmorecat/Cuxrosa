"use strict";

/* What the game is made of. Every hero, foe, boss, map, prop and weapon is one define...() call in a file below
   src/content, and its behaviour travels with it as functions. To add one: create the file, add one line to
   src/manifest.js. The formats below are the reference; fields with a default are optional. docs/adding-content.md goes the
   whole way with a short example of each kind. What usual numbers are, one sees best in the files that are there: sir-bonk.js,
   goblin.js (runs), archer.js (shoots), golem.js (charges), king.js (a boss with phases), sunlit-valley.js.

   - Start the file with "use strict" and wrap its own constants and functions in { }. All files share one scope: a
     helper called face() outside of { } would replace the game's face() for everybody. The loader reports that.
   - A file may define more than one thing, for example a map and its props, or a foe and what it splits into.
   - Colours are "#rrggbb" or [r, g, b] with parts from 0 to 1. */

const HEROES = {};         // id -> definition, the same for all tables
const FOE_DEFS = {};
const BOSS_DEFS = {};
const MINIBOSS_DEFS = {};  // the mini-bosses again, numbered 1, 2, ... in load order for the debug hook and the tests
const MAPS = {};
const PROPS = {};
const WEAPONS = {};
const EFFECTS = {};
const SHOTS = {};
const HAZARDS = {};
const DIFFICULTIES = {};

/* ---------- Models ----------
   A model stands on y = 0 and faces +Z. Its left hand is at +X. How large it may be: MODEL_LIMITS below. There are two ways to
   write a model.

   1. A function that adds shapes to a MeshBuilder, see render/mesh-builder.js. That is all it takes: the outline, the soft
      shading and a swaying walk come by themselves.

        model(mb) {
          mb.addBox(0, 0.6, 0, 0.8, 1.2, 0.5, "#16a34a");
          mb.style({ line: 0, glow: 1 }); // eyes that shine
          mb.addBox(0.15, 0.9, 0.26, 0.1, 0.1, 0.05, "#fde047");
        }

   2. Parts that move against each other, and a function that moves them:

        model: {
          parts: {
            body: { build(mb) { ... } },
            head: { on: "body", at: [0, 1.2, 0], build(mb) { ... } }, // shapes around the neck at 0, 0, 0
            hair: { on: "head", at: [0, 0.6, 0], loose: 0.5, build(mb) { ... } }, // comes after every movement of the head
            legL: { at: [0.2, 0.5, 0], build(mb) { ... } },           // shapes below the hip
            legR: { at: [-0.2, 0.5, 0], same: "legL" },
            armR: { on: "body", at: [-0.4, 0.9, 0], build(mb) { ... } }, // the right hand is at -X
            club: { on: "armR", at: [0, -0.4, 0], free: true, build(mb) { ... } }, // points up, however the arm is turned
          },
          pose(p, s) {
            const swing = Math.sin(s.phase) * s.speed;
            p.legL.rx = swing * 0.8; p.legR.rx = -swing * 0.8;
            p.whole.y = 0.1 * Math.abs(swing);                        // a hop with every step
            p.body.sy = 1 + 0.02 * Math.sin(s.time * 2);              // it breathes
            if (s.windup > 0) { p.armR.rx = -2.6 * s.windup; p.whole.squash(1.1); } // rx below 0 raises an arm in front
            if (s.attack > 0) {                                       // over the head, down to the ground, and back
              const k = 1 - s.attack;
              p.armR.rx = keyed(k, [0, -2], [0.3, -2.8], [0.5, -0.8], [1, 0]);
              p.club.rx = keyed(k, [0, -0.5], [0.3, -1], [0.5, 1.6], [1, 0]);
            }
            p.head.rx = -0.4 * s.hurt;
          },
        }

      A pose may change at once, from walking to a wind-up for example: everybody gets from one to the next softly, within about
      a tenth of a second. keyed(k, [0, a], [0.5, b], [1, c]) goes softly from value to value while k goes from 0 to 1. For
      foes that come in crowds keyframes() saves time, see golem.js.
      What reads from far away: the whole body leans, both arms do the same, and the hands leave the outline of the body.

      Every picture starts from the parts as they are attached. pose() says how each is moved from there:
        p.head.x y z        metres
        p.head.rx ry rz     radians. rx > 0 nods forwards and swings a leg back, ry > 0 turns to the left hand, rz > 0 lifts
                            the left side and lowers the right one. Applied in the order rz, rx, ry
        p.head.sx sy sz     size, normal is 1. Always above 0: to mirror a part, use "same" and "turned"
        p.head.hidden       true: not drawn, and neither is what hangs on it
        p.head.squash(0.8)  flatter and wider, as if made of rubber; above 1 stretches it
        p.whole             the same for the whole model, around the point between its feet
      Stay near the resting place, about as far as the model is large: how much of a model can be in sight is worked out once
      from its size at rest, so one that jumps far out of it disappears too early at the edge of the picture.
      What s tells (0 to 1 unless it says otherwise):
        time                seconds, for things that never stop
        phase, speed        of walking: phase grows on and on, speed is 0 when it stands, 1 at its usual speed (at most 1.5)
        hurt                1 when it is hit, then down to 0
        attack              1 when an attack begins, then down to 0 within 0.4 seconds. Of foes and bosses: whenever update()
                            sets e.atkCd to a higher number, and again and again while they can reach the hero. He is hurt at
                            about 0.6, so that is where the blow should land. Of heroes: a blow with the sword, which hits at 1
       only of foes and bosses:
        soon                goes up to 1 in the last half second before e.atkCd is at 0: draw the bow, raise the hammer
        touch               true while `attack` is only a blow at a hero within reach, and update() has not attacked. Show
                            something else then if the real attack is one to jump over. Bosses do not strike like that in the
                            last second before an attack, so that `soon` can be seen
        windup              how far it has got with the wind-up of a charge, 0 if there is none
        charging stunned shielded slowed      true or false
        distance            metres to the hero
       only of heroes:
        turn                how fast he turns, from -1 (to his right) to 1 (to his left): to lean into it
        aim                 where the blow of `attack` goes, in radians from where he looks, above 0 is to his left
        airborne rising sliding               true or false
        flip                after a jump in the air, 1 down to 0
        landed              after a jump, 1 down to 0
        fallen              goes up to 1 when he has lost: he falls, and lies there. At 1 no part may be higher than 1 metre
       only of chests, shrines and altars:
        open                how far a chest is open
        used                true when its blessing is gone
      and always:
        memory              an empty object at first, of this one hero, foe or boss only, for what a pose wants to remember.
                            Chests, shrines, altars and foes that vanish share one, so it is of no use to them
        e                   the foe or hero itself, to be read only. null when the game measures how high the model is
      A mistake in pose() is shown on screen, and the model stands still. */
// Triangles, by kind. Foes are the cheapest, because there can be a hundred at once. The model viewer of the sandbox shows what a
// model has, and what is too much in red. The test models:limits checks it
const MODEL_LIMITS = {
  triangles: { hero: 1090, foe: 700, boss: 1260, prop: 300, other: 300, bossPortal: 720 },
  parts: 10, shapes: 8,      // for everybody. Parts with `same` share a shape
};
const PART_FORMAT = {
  build: [FUNCTION],         // build(mb) adds the shapes. (0, 0, 0) is the point around which the part turns
  same: [TEXT],              // instead of build: the shapes of that part above, for the other leg. It costs nothing extra
  turned: [FLAG, false],     // its shapes half around, so that a left hand becomes a right one. Only its own: what hangs on
                             // it, and how pose() turns it, stays the same as for a part that is not turned
  on: [TEXT],                // hangs on that part above and moves with it. Without it: on the model itself
  at: [PLACE, [0, 0, 0]],    // where, seen from the part that it hangs on
  free: [FLAG, false],       // it moves with that part, but does not turn with it: a club that stays upright in the hand
  loose: [SHARE, 0],         // hangs loosely and comes after the rest: 0.4 for ears, 0.6 for a cape
};
const MODEL_FORMAT = { parts: tableOf(group(PART_FORMAT)), pose: [FUNCTION] };
const MODEL = {
  name: "a function (mb) { ... } or an object { parts: { ... }, pose(p, s) { ... } }",
  check(v, path, say) {
    if (typeof v === "function") return;
    if (!isPlainObject(v)) { say(`"${path}" must be ${this.name}, but it is ${describe(v)}`); return; }
    checkFields(v, MODEL_FORMAT, path + ".", say);
    if (!isPlainObject(v.parts)) return;
    const above = [];
    for (const [id, part] of Object.entries(v.parts)) {
      const at = `${path}.parts.${id}`;
      if (!isPlainObject(part)) continue; // reported already
      if (id === "whole") say(`"${at}": "whole" stands for the whole model in pose(), please take another name`);
      if (!part.build === !part.same) say(`"${at}" needs either "build" or "same"`);
      for (const field of ["same", "on"]) {
        const other = part[field];
        if (typeof other !== "string" || above.includes(other)) continue;
        const near = nearest(other, above), later = other in v.parts;
        say(`"${at}.${field}" names ${later ? `"${other}", which has to come before it` : `an unknown part "${other}"`}` + (near && !later ? `, did you mean "${near}"?` : ` (above it: ${above.join(", ") || "none"})`));
      }
      above.push(id);
    }
  },
};
const MODEL_BUILDERS = {}; // name -> { model: function or object, def: the definition that brought it }

// For models that belong to no definition: defineModel("crown", (mb) => { ... })
function defineModel(name, model) {
  const def = { id: name };
  contentFiles.set(def, currentFile());
  MODEL.check(model, "model", (text) => contentProblem("model", def, text));
  addModel(name, model, def);
}
function addModel(name, model, def) {
  if (MODEL_BUILDERS[name] || name === "terrain") contentProblem("model", def, `the name "${name}" is already taken`);
  else MODEL_BUILDERS[name] = { model, def };
}
// Every definition with a body: `mesh` is the name of its model. Leave out `model` to use the one of somebody else.
const BODY = { model: [MODEL], mesh: [TEXT] };
function registerWithModel(kind, table, format, def) {
  register(kind, table, format, def);
  if (!def.mesh) def.mesh = def.id;
  // A copy like { ...FOE_DEFS.goblin, id: "hob" } brings a model that is already there
  const there = MODEL_BUILDERS[def.mesh];
  if (def.model && !(there && there.model === def.model)) addModel(def.mesh, def.model, def);
  return def;
}

/* ---------- Heroes ---------- */
const HERO_FORMAT = {
  id: TEXT, ...BODY,
  name: TEXT,
  title: TEXT,               // start screen: "name — title"
  icon: TEXT,
  perk: TEXT,                // start screen, for example "Double Jump"
  passive: TEXT,             // start screen, describes perLevel
  weapon: TEXT,              // id of the starting weapon
  radius: POSITIVE,          // body size for collisions
  stats: group({             // at level 1
    hp: POSITIVE, regen: NUMBER, speed: POSITIVE, jump: POSITIVE, jumps: POSITIVE,
    crit: NUMBER, critDmg: POSITIVE, // chance (0.08 = 8%) and damage factor
    pickup: POSITIVE,        // radius that attracts gems
  }),
  // Added with every level after the first, as a share: damage 0.02 = +2% damage. hp and regen are points.
  perLevel: [group({
    damage: [NUMBER], attackSpeed: [NUMBER], size: [NUMBER], speed: [NUMBER], armor: [NUMBER], crit: [NUMBER],
    critDmg: [NUMBER], luck: [NUMBER], pickup: [NUMBER], hp: [NUMBER], regen: [NUMBER],
  }), {}],
};
const defineHero = (def) => registerWithModel("hero", HEROES, HERO_FORMAT, def);

/* ---------- Foes and bosses ----------
   update(e, dt, aim) runs every tick while the foe is alive: it sets the velocity e.vx/e.vz and the facing e.yaw, and
   starts attacks. aim = { dx, dz, dist, nx, nz, speed }: the way to the player (nx, nz has length 1) and the
   current speed. game/behaviors.js has the building blocks. If update() throws or leaves a NaN, the foe is removed and
   the error is shown on screen.

   What e holds for update():
     vx, vz      its speed. The game moves it, keeps it inside the arena and puts it on the ground
     yaw         where it looks, see face()
     lift        height above the ground, for hops and dives. 0 until update() sets it
     x, y, z     where it is; y is worked out after every update()
     hp maxHp dmg speed radius scale elite    its own values: elites and later foes are stronger than the definition. The factor
                 of the difficulty is not in dmg, hurtPlayer() adds it to whatever hurts
     atkCd atkStep stateTimer    timers and counters, free to use. Count them down yourself: e.atkCd -= dt. It starts at 1.2 to 2.4 (a
                 boss: firstAttack). The game only helps with the atkCd of a main boss on Normal and Hard, see mainBossPace
     state       "chase" at first. runCharge() uses "windup" and "charge" with stateTimer (windupTime: how long the
                 wind-up lasts), a main boss also has "shielded" and "stunned"
     phase       of a main boss, 1, 2, ... Its update() starts with if (holdStill(e, dt)) return; or it would walk and attack
                 while its shield is up and while it is stunned
     bob         a number that grows by 4.5 per second, for swaying: Math.sin(e.bob)
     flash       seconds that it still lights up
   Fields of your own start undefined, so give them a first value: e.fuse = (e.fuse ?? 2) - dt. */
const FIGHTER_FORMAT = {
  id: TEXT, ...BODY,
  name: TEXT,
  hp: POSITIVE, dmg: NUMBER, speed: NUMBER,
  radius: POSITIVE,          // body size for hits and contact damage
  scale: [POSITIVE, 1],      // of the model
  height: [POSITIVE],        // where HP bar, crown and damage numbers sit, before scaling. Without it: on top of the model
  xp: NUMBER, gold: NUMBER,
  color: COLOR,              // of the burst when it dies
  contactHeight: [POSITIVE, 2.1], // a player this far above or below is not touched
  harmless: [NUMBER, 0],     // seconds after it appears in which its touch does not hurt, not even in a charge. Its waves and shots do
  waddle: [NUMBER, 0.18],    // height of the walking bounce, only drawn: hits and the HP bar do not follow it
  hover: [group({ height: NUMBER, sway: NUMBER })], // floats above the ground
  update: FUNCTION,
  onDeath: [FUNCTION],       // onDeath(e), for example to split up. Not for main bosses, their death ends the run
};
const FOE_FORMAT = {
  ...FIGHTER_FORMAT,
  knockback: [NUMBER, 1],    // share of a weapon's push that it takes
  slowed: [NUMBER, 0.58],    // speed left while slowed by the Bonk Aura
};
const defineFoe = (def) => registerWithModel("foe", FOE_DEFS, FOE_FORMAT, def);

const BOSS_FORMAT = {
  ...FIGHTER_FORMAT,
  role: oneOf("mini", "main"), // mini: appears on the map's timeline, leaves a golden chest. main: waits in the portal, ends the run
  knockback: [NUMBER, 0],
  slowed: [NUMBER, 1],
  firstAttack: [NUMBER, 2],  // seconds until its first attack
  hpGrowth: [NUMBER, 0],     // extra hp when it appears at the end of the stage, 0.5 = +50%; less if earlier
  intro: [TEXT],             // banner when it appears
  // Main bosses only:
  shortName: [TEXT],         // on the summon button and the end screen
  pin: [TEXT, "BOSS"],       // on the arrow that points to it when it is off screen
  // Phase 1, 2, ... each end at `below` (share of hp): the shield goes up until that many altars are captured. The last phase
  // has no end but its death, so two phases are one entry: [{ below: 0.5, altars: 2 }]
  // mark: where the HP bar shows it, if not exactly there.
  phases: [listOf(group({ below: SHARE, altars: POSITIVE, mark: [NUMBER] })), []],
  shield: [group({ y: NUMBER, r: POSITIVE, h: POSITIVE })], // dome around it; by default it fits the model
  escort: [group({ foe: TEXT, max: POSITIVE, every: POSITIVE })], // foes that keep coming during the fight
};
function defineBoss(def) {
  registerWithModel("boss", BOSS_DEFS, BOSS_FORMAT, def);
  if (!def.shortName) def.shortName = def.name;
  if (def.role === "mini") MINIBOSS_DEFS[Object.keys(MINIBOSS_DEFS).length + 1] = def;
  return def;
}

/* ---------- Maps ----------
   The arena is a circle around x = 0, z = 0. Times called `at` are what the countdown shows, in seconds; `until` and `after`
   are seconds since the start. checkMap() in check-content.js makes sure that a map can be played to the end. */
const SCATTER = {
  count: NUMBER,
  dist: RANGE,               // from the middle of the arena
  even: [FLAG, true],        // spread evenly over the area; false puts more of them near the middle
  clear: NUMBER,             // free space it needs around it
  tries: [POSITIVE, 400],    // give up after this many places that were not free, so there may be fewer than `count`
};
/* Light and colours. Only `sky` has to be given, the rest fits a sunny day. What `swarm` and `boss` leave out they take from
   `day`. The game changes softly from one to the next. */
const THEME = {
  sky: COLOR,                // at the horizon. Far things fade into it, so it is also the colour of the fog
  skyTop: [COLOR],           // above. Without it: a deeper shade of `sky`
  sunColor: [COLOR], cloudColor: [COLOR],
  sun: [PLACE],              // the way to the sun, for example [0.45, 0.8, 0.4]. Low suns make long dark sides
  // A surface gets `light` where the sun shines and `shade` where it does not, plus skyLight from above and groundLight from below
  light: [COLOR], shade: [COLOR], skyLight: [COLOR], groundLight: [COLOR],
  rim: [COLOR],              // light along the edge of characters
  saturation: [NUMBER], contrast: [NUMBER], // 1 is normal
  corners: [SHARE],          // how dark the corners of the picture are
};
/* amount(x, y, z, slope): 0 is none, 1 is only this. It changes at 0.5. Let it rise over 2 metres or more: the ground is made of
   squares of 2 metres, and a sudden step from 0 to 1 would show their corners. slope: 1 is flat, 0 a wall. */
const GROUND_LAYER = { color: COLOR, amount: FUNCTION };
const UNTIL = typeOf("a number above 0, or Infinity", (v) => v > 0);
const MAP_FORMAT = {
  id: TEXT,
  name: TEXT,                // end screen
  label: TEXT,               // below the countdown
  place: TEXT,               // one word: "1 Valley Map", "the valley shrine"
  intro: TEXT,               // banner at the start
  duration: POSITIVE,        // seconds until the final swarm
  radius: POSITIVE,          // of the arena
  spawn: [group({ x: NUMBER, z: NUMBER }), { x: 0, z: 0 }],
  portal: group({ x: NUMBER, z: NUMBER, arena: POSITIVE }), // faces the spawn point. arena: radius of the boss fight around it
  height: FUNCTION,          // height(x, z) of the ground; flatten() and rim() in game/world.js help
  // How the ground looks. It is asked every 2 metres and is soft in between; path and rock have sharp edges
  groundColor: FUNCTION,     // groundColor(x, y, z, slope) -> "#rrggbb" or [r, g, b]; slope 1 is flat, 0 is a wall
  path: [group({ ...GROUND_LAYER, edge: COLOR })], // sand or stone with an edge around it
  rock: [group(GROUND_LAYER)], // for steep places
  patches: [SHARE, 1],       // how clear the lighter and darker patches are
  grass: [FLAG, true],       // small blades
  themes: group({ day: group(THEME), swarm: group(THEME), boss: group(THEME) }), // normal play, final swarm, boss fight
  fog: RANGE,                // starts and ends at this distance, for example [42, 112]
  shrines: group({ angles: listOf(NUMBER), jitter: NUMBER, dist: RANGE }), // one per angle, in radians: 0 is +x, 1.57 is +z
  props: [listOf(group({ prop: TEXT, scale: RANGE, ...SCATTER })), []],    // trees, rocks: placed in this order
  pots: group(SCATTER),
  chests: group(SCATTER),
  // Which foes come, until so many seconds have passed: foe id -> how often, compared with the others. The earliest first; the
  // last one goes on to the end
  waves: listOf(group({ until: [UNTIL, Infinity], foes: tableOf(NUMBER) })),
  spawnEvery: group({ start: POSITIVE, end: POSITIVE, finalSwarm: POSITIVE }), // seconds between foes, shrinking from start to end
  elites: group({ after: NUMBER, chance: NUMBER }),
  swarms: [listOf(group({ at: NUMBER, foes: POSITIVE, text: TEXT, time: [POSITIVE, 2] })), []], // in the order they come. text: banner, time: how long it shows
  miniBosses: [listOf(group({ at: NUMBER, boss: TEXT })), []],
  mainBoss: TEXT,
};
const defineMap = (def) => register("map", MAPS, MAP_FORMAT, def);

/* Trees, rocks and other solid things that a map scatters. radius(scale) is the circle that blocks the player.

     defineProp({
       id: "bush", radius: (scale) => 0.9 * scale,
       model(mb) { mb.addStone(0, 0.6, 0, 1, 0.8, 0.9, "#2c7f62", 1); },
       others: [(mb) => mb.addStone(0, 0.8, 0, 0.7, 1, 0.7, "#2c7f62", 2)], // a tall one. It is called "bush-2"
     }); */
const PROP_FORMAT = {
  id: TEXT, ...BODY,
  others: [listOf(MODEL), []], // more models of it, so that a forest is not made of copies. Its place decides how one looks
  radius: FUNCTION,          // radius(scale) -> metres
};
const PROP_MODELS = {}; // id -> names of all its models
function defineProp(def) {
  registerWithModel("prop", PROPS, PROP_FORMAT, def);
  PROP_MODELS[def.id] = [def.mesh];
  if (Array.isArray(def.others)) def.others.forEach((model, i) => { const name = `${def.id}-${i + 2}`; addModel(name, model, def); PROP_MODELS[def.id].push(name); });
  return def;
}

/* ---------- Weapons ----------
   fire(w, shot) runs when the cooldown is over, with this weapon as `this`: this.range, this.speed. So it cannot be an arrow
   function. Return false if there was nothing to shoot at, the weapon then tries again a moment later. Every weapon can turn up on
   the upgrade cards by itself.
     shot   { p, count, dmg, airborne }: the hero, how many shots, damage of each, and whether he is in the air (pass that on)
     w      what the upgrades have made of it: w.lvl, w.sizeMult ... dmg has them already. For a size there is
            weaponSize(w, this.splash), for the way to look for foes findNearestEnemy(x, z, this.range * G.stats.sizeMult),
            which is null if nobody is near
   addShot() needs { kind, fromPlayer: true, x, y, z, dmg, life } and what the update() of the shot uses: vx and vz for flyOn(),
   a radius, airborne. terrainHeight(x, z) is the height of the ground, for one that falls. A whole weapon
   is in content/weapons/firestaff.js. */
const WEAPON_FORMAT = {
  id: TEXT, name: TEXT, icon: TEXT,
  desc: TEXT,                // {hero} stands for the hero's name
  baseDmg: POSITIVE,
  cd: POSITIVE,              // seconds between shots
  range: [POSITIVE], splash: [POSITIVE], speed: [POSITIVE], knock: [NUMBER], // for use in fire()
  fire: FUNCTION,
};
const defineWeapon = (def) => register("weapon", WEAPONS, WEAPON_FORMAT, def);

/* ---------- Effects ----------
   An effect is a list of rows, and each row is one ingredient: a ball of fire, five puffs, a ring. There are two sorts.
   playEffect("id", x, y, z, options) starts one that ends by itself, for example in fire() or update(). What the options do
   is in render/particles.js; `size` makes all of it larger, so rows are best written for a radius of 1 metre. An effect with
   `lasts: true` has no end. It is the light of a place, or the look of a shot or hazard, see below.

   level says when a row is there: 0 always, 1 when effects are set to Rich, 2 when they are set to Max. Level 0 alone has to
   look complete. What the hero must know belongs there: where something hits, and how far.

   Colours: red, orange and yellow on the ground mean danger and nothing else. What the hero does is blue, white, violet or
   green. Large shapes that cover something should be over within 0.3 seconds. The kinds:
     flame   a ball of fire. color: its shell, bright: its core
     puff    a small cloud, bright on its sunny side       chip   a splinter that turns         star   a spark with four points
     glow    two flat discs of light                       ring   opens and gets thin           rays   turn slowly behind something
     blast   a circle on the ground, for how far something reaches. It is as large as size says at the end
     swirl   a turning crescent, flat                      plus   for health
     beacon  a column of light, `long` metres high
     trail   only for the look of a shot: a tail, `long` metres. size: half its width at both ends
     shot    dark rim, strong colour, white core: that is how shots look that hurt the hero. It is not for anything else */
const LEVEL = typeOf("0 (always there), 1 (Rich) or 2 (Max)", (v) => v === 0 || v === 1 || v === 2);
const FROM_TO = typeOf("a number, or two of them [at the start, at the end]", (v) => isNumber(v) || (Array.isArray(v) && v.length === 2 && v.every(isNumber)), (v) => isNumber(v) ? [v, v] : v);
const AROUND = typeOf("a number or a range [from, to]", (v) => isNumber(v) || RANGE.ok(v), (v) => isNumber(v) ? [v, v] : v);
const ROW_FORMAT = {
  kind: oneOf(...Object.keys(LAYERS)),
  level: [LEVEL, 0],
  color: [COLOR], bright: [COLOR], // without them: those that playEffect() gets, or that the shot has
  opacity: [SHARE, 1],
  light: [SHARE, 0],         // how much of it only adds light and covers nothing. Good in the dark, pale on sand
  size: FROM_TO,             // half its width in metres
  upTo: [POSITIVE],          // it grows with the size of the effect only up to this one. For what would hide the fight or flash
  life: [POSITIVE],          // seconds. In something that lasts: it starts again after that. Without it: always there
  wait: [NUMBER, 0],         // seconds until it starts
  count: [POSITIVE, 1],      // so many of them, each a little different
  share: [POSITIVE],         // instead of count: that share of the count in the options
  wide: [NUMBER, 0], high: [NUMBER, 0], // they start on a circle of this radius, and so high
  speed: [AROUND, [0, 0]], up: [AROUND, [0, 0]], // metres per second outwards and upwards
  spread: [NUMBER, 6.2832],  // the angle that they fly into, in radians. All around if not given, else around toX, toZ
  fall: [NUMBER, 0], drag: [NUMBER, 0], // how fast they fall, and how much the air holds them back
  long: [NUMBER, 0],         // stretched by the way that they fly in so many seconds. beacon and trail: metres
  spin: [NUMBER, 0],         // radians per second
  soft: [NUMBER, 0.35],      // fades out so many metres above the ground, in place of a hard cut
  follow: [FLAG, false],     // moves with the hero
};
const EFFECT_FORMAT = {
  id: TEXT,
  most: [POSITIVE, 12],      // so many can start in one step, the others are left out
  /* For everything that is large and bright: "often" for weapons, "rare" for what happens now and then. It then shares a brake with
     all other flashes, because more than three in a second can harm people. Often it will have a calm form, without white */
  flash: [oneOf("often", "rare")],
  lasts: [FLAG, false],
  rows: listOf(group(ROW_FORMAT)),
};
function defineEffect(def) {
  register("effect", EFFECTS, EFFECT_FORMAT, def);
  if (Array.isArray(def.rows)) def.rows.forEach((row, i) => {
    if (!row) return;
    if (!def.lasts && row.life === undefined) contentProblem("effect", def, `missing field "rows[${i}].life" (without it, only an effect with "lasts: true" works)`);
    if (row.kind === "trail" || (row.kind === "shot" && !def.lasts)) contentProblem("effect", def, `"rows[${i}].kind": a "${row.kind}" is only for the look of a shot`);
    if (row.kind === "beacon" && !(row.long > 0)) contentProblem("effect", def, `missing field "rows[${i}].long" (how high the column of light is)`);
  });
}

/* ---------- Shots ----------
   Everything that flies. `look` is a list of rows as above, `model` a model, or both. A foe shoots with shoot() and its
   friends from game/behaviors.js, a weapon with addShot(), see "Weapons". The building blocks for update(pr, dt), flyOn(),
   touchesFoe() and hurtFoesAround(), are in game/projectiles.js.

   Example: a foe that shoots green embers needs no new kind, only a colour. Dark rim and white core stay, so that it is
   still seen as danger:

        shoot(e, aim.nx, aim.nz, { kind: "ember", color: "#22c55e", from: 1.5, speed: 13, dmg: 12, life: 2.5, r: 0.6 });

   Example: a new weapon in one file. Its snowball bursts into an effect of its own:

        defineShot({
          id: "snowball", hurts: "foes",
          look: [
            { kind: "flame", size: 0.5, color: "#60a5fa", bright: "#ffffff" },
            { kind: "trail", size: [0.35, 0.1], long: 1.4, color: "#93c5fd", bright: "#ffffff" },
            { kind: "star", level: 2, count: 4, life: 0.4, size: [0.16, 0.05], speed: [0.3, 1], color: "#dbeafe" },
          ],
          update(pr, dt) {
            if (!flyOn(pr, dt, 1.3) && !touchesFoe(pr, 0.8)) return false; // goes on
            playEffect("snowburst", pr.x, pr.y, pr.z, { size: pr.splash });
            hurtFoesAround(pr.x, pr.z, pr.splash, pr.dmg, 4, pr.airborne);
            return true; // it is gone
          },
        });
        defineEffect({
          id: "snowburst",
          rows: [
            { kind: "blast", size: 1, life: 0.22, color: "#60a5fa", bright: "#ffffff" }, // exactly as far as it hits
            { kind: "puff", count: 4, size: [0.15, 0.35], life: 0.4, speed: [0.5, 1], color: "#bfdbfe", bright: "#ffffff" },
            { kind: "star", level: 1, count: 8, size: 0.06, life: 0.4, speed: [1, 2], up: 1, fall: 3, color: "#ffffff" },
          ],
        });
        defineWeapon({ id: "snow", ..., fire(w, shot) { ... addShot({ kind: "snowball", fromPlayer: true, ... }); } }); */
const SHOT_FORMAT = {
  id: TEXT,
  hurts: oneOf("hero", "foes"), // "hero": it is drawn over all effects, and has to look the same at every level
  look: [listOf(group(ROW_FORMAT)), []],
  model: [TEXT],             // name of a model, it looks where the shot flies
  spin: [FUNCTION],          // spin(pr) -> radians that the model has turned instead, from pr.age, pr.life or pr.spin: they are smooth
  size: [FUNCTION],          // size(pr) of look and model, 1 if not given
  upTo: [POSITIVE, 99],      // its model grows with size() only up to this one: thirty large ones that spin would be a flicker
  way: [FUNCTION],           // way(pr, to) sets to.x and to.z: where it flies, if that is not vx, vz
  update: FUNCTION,          // update(pr, dt) runs every tick, moves it and returns true when it is gone, else false
};
const defineShot = (def) => { register("shot", SHOTS, SHOT_FORMAT, def); checkDanger("shot", def, "look"); };

/* ---------- Hazards ----------
   Places on the ground that hurt somebody: addHazard({ kind: "...", x, y, z, r, life, maxLife, dmg, ... }). What hurts the
   hero needs `dmg`. The mark on the ground has exactly the size of what is hit. Hazards of the same mark can have other colours.
   Two or more near the hero that hurt him make his own effects paler, for as long as they lie there, see noteCrowd() in render/fx.js. */
const HAZARD_FORMAT = {
  id: TEXT,
  hurts: oneOf("hero", "foes"), // "hero": lies on top of all other marks, and is the same at every level
  mark: oneOf(...Object.keys(HAZARD_MARKS)),
  color: [COLOR], bright: [COLOR], // of its filling and its lines. Best left out if it hurts the hero: many marks in pure red flash, see DANGER in render/marks.js
  look: [listOf(group(ROW_FORMAT)), []], // what is in the air above it
  falls: [POSITIVE],         // `look` comes down from so many metres, and arrives when life ends
  update: [FUNCTION, (h) => h.life <= 0], // update(h, dt) runs every tick after h.life went down. Returns true when it is over, else false
};
function defineHazard(def) {
  register("hazard", HAZARDS, HAZARD_FORMAT, def);
  checkDanger("hazard", def, "look");
  const usual = def.hurts === "hero" ? DANGER : MAGIC_FIRE;
  if (!def.color) def.color = usual.fill;
  if (!def.bright) def.bright = usual.bright;
  if (isColor(def.color) && isDangerColor(def.color) !== (def.hurts === "hero")) contentProblem("hazard", def, `"color" is ${describe(def.color)}. Red, orange and yellow on the ground belong to what hurts the hero, and only to that`);
}
const isDangerColor = ([r, g, b]) => r > g && r > b * 1.4 && b < 0.6;
// A warning that somebody only sees with better graphics would not be fair
function checkDanger(kind, def, list) {
  if (def.hurts !== "hero" || !Array.isArray(def[list])) return;
  def[list].forEach((row, i) => { if (row && row.level) contentProblem(kind, def, `"${list}[${i}].level" must be 0: what hurts the hero looks the same with all graphics settings`); });
}

/* ---------- Difficulties ----------
   The numbers of heroes, foes, bosses and maps are those of Easy. A difficulty has factors for them, where 1 changes nothing. The
   factors begin at 1 and grow with the run, see grown() in state.js. */
const DIFFICULTY_FORMAT = {
  id: TEXT,
  name: TEXT,                // on its button, one short word
  help: TEXT,                // what it means for the player, below the buttons. At most LONGEST_HELP letters, for one line on small phones
  curve: POSITIVE,           // how the factors grow: with this power of the time. 1: evenly, 2 and more: late, a quarter or less by half-time
  // Factors, all of it at the end of the stage:
  foes: POSITIVE,            // how fast they come. Never more at once, see MOST_FOES
  foeHp: POSITIVE,           // their health
  elites: POSITIVE,          // how many of them are elites
  bossHp: POSITIVE,          // of mini-bosses, as much of it as they come late, and all of it for the main boss
  damage: POSITIVE,          // of everything that hurts the hero: touches, charges, shots, waves, meteors
  mainBossDamage: POSITIVE,  // of the main boss, in place of `damage`
  mainBossPace: POSITIVE,    // how fast the main boss rests between two attacks. His warnings, and the last second of a rest, stay as long
  // From the start:
  worstBlow: SHARE,          // of the full health, more than that no blow takes. Below 1 nobody falls at once who has full health. Not 0
  eliteChests: SHARE,        // chance that an elite leaves a free chest
};
const LONGEST_HELP = 42;
function defineDifficulty(def) {
  register("difficulty", DIFFICULTIES, DIFFICULTY_FORMAT, def);
  if (def.worstBlow === 0) contentProblem("difficulty", def, `"worstBlow" is 0, so nothing would hurt the hero`);
  if (typeof def.help === "string" && def.help.length > LONGEST_HELP) contentProblem("difficulty", def, `"help" has ${def.help.length} letters. More than ${LONGEST_HELP} do not fit in one line on small phones`);
}
