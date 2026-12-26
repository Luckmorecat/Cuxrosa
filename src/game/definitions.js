"use strict";

/* What the game is made of. Every hero, foe, boss, map, prop and weapon is one define...() call in a file below
   src/content, and its behaviour travels with it as functions. To add one: create the file, add one line to
   src/manifest.js. The formats below are the reference; fields with a default are optional.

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

/* ---------- Models ----------
   A model stands on y = 0 and faces +Z. Its left hand is at +X. There are two ways to write one.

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
            legL: { at: [0.2, 0.5, 0], build(mb) { ... } },           // shapes below the hip
            legR: { at: [-0.2, 0.5, 0], same: "legL" },
          },
          pose(p, s) {
            const swing = Math.sin(s.phase) * s.speed;
            p.legL.rx = swing * 0.8; p.legR.rx = -swing * 0.8;
            p.head.rx = -0.2 * s.windup;
          },
        }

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
        windup              how far it has got with the wind-up of a charge, 0 if there is none
        charging stunned shielded slowed      true or false
        attack              1 at the moment of an attack, then down to 0. Of foes and bosses: whenever update() sets e.atkCd,
                            and when they touch the hero and hurt him
        hurt                1 when it is hit, then down to 0
        airborne rising sliding               true or false, only of heroes
        memory              an empty object at first, of this one foe only, for what a pose wants to remember
        e                   the foe or hero itself, to be read only
      A mistake in pose() is shown on screen, and the model stands still. */
const PART_FORMAT = {
  build: [FUNCTION],         // build(mb) adds the shapes. (0, 0, 0) is the point around which the part turns
  same: [TEXT],              // instead of build: the shapes of that part above, for the other leg. It costs nothing extra
  turned: [FLAG, false],     // its shapes half around, so that a left hand becomes a right one. Only its own: what hangs on
                             // it, and how pose() turns it, stays the same as for a part that is not turned
  on: [TEXT],                // hangs on that part above and moves with it. Without it: on the model itself
  at: [PLACE, [0, 0, 0]],    // where, seen from the part that it hangs on
  free: [FLAG, false],       // it moves with that part, but does not turn with it: a club that stays upright in the hand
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
     hp maxHp dmg speed radius scale elite    its own values: elites and later foes are stronger than the definition
     atkCd atkStep stateTimer    timers and counters, free to use. atkCd starts at 1.2 to 2.4 (a boss: firstAttack)
     state       "chase" at first. runCharge() uses "windup" and "charge" with stateTimer (windupTime: how long the
                 wind-up lasts), a main boss also has "shielded" and "stunned", see holdStill()
     phase       of a main boss, 1, 2, ...
     bob         a number that grows by 4.5 per second, for swaying: Math.sin(e.bob)
     flash       seconds that it still lights up
   Fields of your own start undefined, so give them a first value: e.fuse = (e.fuse ?? 2) - dt. */
const FIGHTER_FORMAT = {
  id: TEXT, ...BODY,
  name: TEXT,
  hp: POSITIVE, dmg: NUMBER, speed: NUMBER,
  radius: POSITIVE,          // body size for hits and contact damage
  scale: [POSITIVE, 1],      // of the model
  height: POSITIVE,          // of the model before scaling; the HP bar, crown and damage numbers sit on top
  xp: NUMBER, gold: NUMBER,
  color: COLOR,              // of the burst when it dies
  contactHeight: [POSITIVE, 2.1], // a player this far above or below is not touched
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
  // Phase 1, 2, ... each end at `below` (share of hp): the shield goes up until that many altars are captured.
  // mark: where the HP bar shows it, if not exactly there.
  phases: [listOf(group({ below: NUMBER, altars: POSITIVE, mark: [NUMBER] })), []],
  shield: [group({ y: NUMBER, r: POSITIVE, h: POSITIVE })], // dome around it; by default it fits radius and height
  escort: [group({ foe: TEXT, max: POSITIVE, every: POSITIVE })], // foes that keep coming during the fight
};
function defineBoss(def) {
  registerWithModel("boss", BOSS_DEFS, BOSS_FORMAT, def);
  if (!def.shortName) def.shortName = def.name;
  if (!def.shield) def.shield = { y: def.height * def.scale * 0.43, r: def.height * def.scale * 0.65, h: def.height * def.scale * 0.7 };
  if (def.role === "mini") MINIBOSS_DEFS[Object.keys(MINIBOSS_DEFS).length + 1] = def;
  return def;
}

/* ---------- Maps ----------
   The arena is a circle around x = 0, z = 0. Times called `at` are what the countdown shows, in seconds. checkMap() in
   check-content.js makes sure that a map can be played to the end. */
const SCATTER = {
  count: NUMBER,
  dist: RANGE,               // from the middle of the arena
  even: [FLAG, true],        // spread evenly over the area; false puts more of them near the middle
  clear: NUMBER,             // free space it needs around it
  tries: [POSITIVE, 400],    // give up after this many places that were not free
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
  shrines: group({ angles: listOf(NUMBER), jitter: NUMBER, dist: RANGE }), // one per angle (radians)
  props: [listOf(group({ prop: TEXT, scale: RANGE, ...SCATTER })), []],    // trees, rocks: placed in this order
  pots: group(SCATTER),
  chests: group(SCATTER),
  waves: listOf(group({ until: [UNTIL, Infinity], foes: tableOf(NUMBER) })), // until this second: foe id -> weight. Earliest first
  spawnEvery: group({ start: POSITIVE, end: POSITIVE, finalSwarm: POSITIVE }), // seconds between foes, shrinking from start to end
  elites: group({ after: NUMBER, chance: NUMBER }),
  swarms: [listOf(group({ at: NUMBER, foes: POSITIVE, text: TEXT, time: [POSITIVE, 2] })), []], // in the order they come. text: banner, time: how long it shows
  miniBosses: [listOf(group({ at: NUMBER, boss: TEXT })), []],
  mainBoss: TEXT,
};
const defineMap = (def) => register("map", MAPS, MAP_FORMAT, def);

// Trees, rocks and other solid things that a map scatters. radius(scale) is the circle that blocks the player.
const PROP_FORMAT = { id: TEXT, ...BODY, radius: FUNCTION };
const defineProp = (def) => registerWithModel("prop", PROPS, PROP_FORMAT, def);

/* ---------- Weapons ----------
   fire(w, shot) runs when the cooldown is over: w is the player's own copy (w.lvl ...), shot = { p, count, dmg,
   airborne }. Return false if there was nothing to shoot at, the weapon then tries again a moment later. */
const WEAPON_FORMAT = {
  id: TEXT, name: TEXT, icon: TEXT,
  desc: TEXT,                // {hero} stands for the hero's name
  baseDmg: POSITIVE,
  cd: POSITIVE,              // seconds between shots
  range: [POSITIVE], splash: [POSITIVE], speed: [POSITIVE], knock: [NUMBER], // for use in fire()
  fire: FUNCTION,
};
const defineWeapon = (def) => register("weapon", WEAPONS, WEAPON_FORMAT, def);
