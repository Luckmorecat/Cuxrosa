"use strict";

/* The state of the game that everything else reads and changes. */

let engine, models, sfx;
let G = null; // current run
let appMode = "start"; // start | play | upgrade | pause | end
let bannerTimer = 0;
let toastTimer = 0;
let hitstopTimer = 0; // seconds without steps that are left, see hitPause()
let ahead = 0; // seconds from the moment that is drawn to the end of the last step, see advance() in main.js
let camYaw = 0; // camera orbits behind player; 0 looks toward -Z
let camPitch = 0.44;
let camDist = 17.5;
let autoCam = false; // turns with the hero, see settings.js
let camManualCooldown = 0;
let shakeAmt = 0;
let menuTime = 0;

const DEFAULT_RUN = { hero: "sir-bonk", map: "sunlit-valley", difficulty: "normal" };
let nextDifficulty = DEFAULT_RUN.difficulty; // id, what the player has chosen for the next run, see settings.js

// A new run. `choice` may name others: { hero: id, map: id, difficulty: id }.
function freshState(choice) {
  const { hero: heroId, map: mapId, difficulty: difficultyId } = { ...DEFAULT_RUN, ...choice };
  const hero = HEROES[heroId], map = MAPS[mapId], difficulty = DIFFICULTIES[difficultyId];
  if (!hero) throw new Error(`Unknown hero "${heroId}" (known: ${Object.keys(HEROES).join(", ")})`);
  if (!map) throw new Error(`Unknown map "${mapId}" (known: ${Object.keys(MAPS).join(", ")})`);
  if (!difficulty) throw new Error(`Unknown difficulty "${difficultyId}" (known: ${Object.keys(DIFFICULTIES).join(", ")})`);
  useMap(map);
  clearEffects();
  const s = {
    hero, map, difficulty, // definitions
    timeLeft: map.duration,
    elapsed: 0,
    finalSwarm: false,
    swarmWave: 0,   // how many of the map's swarms have come
    level: 1,
    xp: 0,
    xpNext: 35,
    pendingLevelUps: 0,
    gold: 0,
    kills: 0,
    chestOpened: 0,
    miniBossesDefeated: 0, // which ones have come: mini1Spawned, mini2Spawned, ...
    mainBossSummoned: false,
    mainBossDefeated: false,
    overchargeTimer: 0,
    magnetTimer: 0,
    portalProgress: 0,
    nextHitPause: 0, // `elapsed` from which on a smaller moment may stop the game again
    player: {
      x: map.spawn.x, y: terrainHeight(map.spawn.x, map.spawn.z), z: map.spawn.z,
      vx: 0, vy: 0, vz: 0,
      yaw: Math.PI, // -Z facing
      hp: 0, shield: 0, shieldDelay: 0,
      grounded: true, coyote: 0.12, jumpsLeft: 0,
      sliding: false, slideTime: 0, slideCd: 0, slideDx: 0, slideDz: 0,
      invuln: 0, flash: 0, walkPhase: 0, squashY: 1,
      radius: hero.radius,
    },
    weapons: {
      [hero.weapon]: { id: hero.weapon, lvl: 1, dmgMult: 1, spdMult: 1, sizeMult: 1, cdTimer: 0.35 },
    },
    tomes: {},
    tomePower: {},
    relics: {},
    shrineBonus: {},
    stats: {},
    props: [],      // trees, rocks with collision
    pots: [],       // breakable clay pots
    shrines: [],    // Charge Shrines
    chests: [],     // treasure chests (escalating cost or free golden)
    enemies: [],    // foes, mini-bosses, main boss
    altars: [],     // boss phase altars
    projectiles: [], // player + enemy projectiles
    slashes: [],    // sword slash arc meshes
    bolts: [],      // lightning bolt FX
    hazards: [],    // ground telegraphs: shockwave, lane, meteor
    gems: [],       // xp / gold / heart / powerup pickups
    floats: [],     // floating damage numbers
    spawnTimer: 0.6,
    auraPulse: 0,
    slideFireTimer: 0,
    interactTarget: null,
  };
  recomputeStats(s);
  s.player.hp = s.stats.maxHp;
  s.player.jumpsLeft = s.stats.maxJumps;
  generateWorld(s);
  return s;
}

/* What a factor of the difficulty has become by now: from 1 at the start of the run to all of it at the end of the stage, and that is
   where it stays. Slowly at first, an eighth of the way after half the time, because most runs that fail do so in the first two minutes
   as it is. The main boss always meets the hero with all of it, so it is no way out to call him early. */
function grown(factor) {
  const t = G.mainBossSummoned ? 1 : Math.min(1, G.elapsed / MAP.duration);
  return 1 + (factor - 1) * t ** 3;
}
