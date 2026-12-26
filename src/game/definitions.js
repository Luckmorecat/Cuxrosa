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
   `model(mb)` adds shapes to a MeshBuilder, see render/mesh-builder.js. The model stands on y = 0 and faces +Z. */
const MODEL_BUILDERS = {}; // name -> function

function defineModel(name, build) {
  const model = { id: name };
  contentFiles.set(model, currentFile());
  if (MODEL_BUILDERS[name] || name === "terrain") contentProblem("model", model, "this name is already taken");
  else MODEL_BUILDERS[name] = build;
}
// Every definition with a body: `mesh` is the name of its model. Leave out `model` to use the one of somebody else.
const BODY = { model: [FUNCTION], mesh: [TEXT] };
function registerWithModel(kind, table, format, def) {
  register(kind, table, format, def);
  if (!def.mesh) def.mesh = def.id;
  // A copy like { ...FOE_DEFS.goblin, id: "hob" } brings a model that is already there
  if (typeof def.model === "function" && MODEL_BUILDERS[def.mesh] !== def.model) defineModel(def.mesh, def.model);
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
const THEME = { sky: COLOR };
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
  groundColor: FUNCTION,     // groundColor(x, y, z, slope) -> [r, g, b]; slope 1 is flat, 0 is a wall
  themes: group({ day: group(THEME), swarm: group(THEME), boss: group(THEME) }), // normal play, final swarm, boss fight
  fog: group({ high: RANGE, low: RANGE }), // starts and ends at this distance, per graphics setting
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
