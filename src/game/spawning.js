"use strict";

/* When and where foes appear. The numbers of a map (waves, swarms, timeline) are in its definition. */

function spawnFoe(typeId, x, z, elite = false) {
  const d = FOE_DEFS[typeId];
  if (!d) throw new Error(`unknown foe "${typeId}" (known: ${Object.keys(FOE_DEFS).join(", ")})`);
  const scaleT = 1 + (G.elapsed / MAP.duration) * 1.45 + (G.finalSwarm ? 0.8 + Math.max(0, -G.timeLeft) * 0.015 : 0);
  const hp = Math.round(d.hp * scaleT * (elite ? 3.0 : 1.0) * grown(G.difficulty.foeHp));
  const sc = d.scale * (elite ? 1.25 : 1.0);
  addEnemy(d, x, z, {
    hp, maxHp: hp,
    dmg: Math.round(d.dmg * (1 + G.elapsed / 420) * (elite ? 1.35 : 1)),
    speed: d.speed * (elite ? 1.12 : 1),
    radius: d.radius * (elite ? 1.2 : 1),
    scale: sc,
    hTop: d.height * sc,
    xp: d.xp * (elite ? 3 : 1),
    gold: d.gold * (elite ? 3 : 1),
    elite,
    bob: Math.random() * 6.28,
    atkCd: 1.2 + Math.random() * 1.2,
  });
}

// The first weight that covers the roll wins, in the order of the definition.
function pickWeighted(weights) {
  let total = 0, last;
  for (const id in weights) total += weights[id];
  let r = Math.random() * total;
  for (const id in weights) {
    r -= weights[id];
    if (r < 0) return id;
    last = id;
  }
  return last;
}

function spawnWaveFoe(forceType) {
  const s = G;
  const a = Math.random() * Math.PI * 2;
  const dist = 28 + Math.random() * 14;
  const x = clamp(s.player.x + Math.cos(a) * dist, -ARENA_RADIUS + 4, ARENA_RADIUS - 4);
  const z = clamp(s.player.z + Math.sin(a) * dist, -ARENA_RADIUS + 4, ARENA_RADIUS - 4);
  const waves = MAP.waves;
  const type = forceType || pickWeighted((waves.find((w) => s.elapsed < w.until) || waves[waves.length - 1]).foes);
  const elite = !s.mainBossSummoned && s.elapsed > MAP.elites.after && Math.random() < MAP.elites.chance * grown(G.difficulty.elites);
  spawnFoe(type, x, z, elite);
}

// Mini-bosses, swarms and the final swarm, by the countdown.
function updateTimeline(s) {
  MAP.miniBosses.forEach((m, i) => {
    const flag = `mini${i + 1}Spawned`;
    if (s[flag] || s.timeLeft > m.at) return;
    s[flag] = true;
    spawnMiniBoss(m.boss);
  });
  while (s.swarmWave < MAP.swarms.length && s.timeLeft <= MAP.swarms[s.swarmWave].at) {
    const swarm = MAP.swarms[s.swarmWave++];
    showBanner(swarm.text, "danger", swarm.time);
    for (let i = 0; i < swarm.foes; i++) spawnWaveFoe();
  }
  if (!s.finalSwarm && s.timeLeft <= 0) {
    s.finalSwarm = true;
    sfx.bossRoar();
    showBanner("🔥 FINAL SWARM! Reach the Skull Portal!", "danger", 3.5);
  }
}

// Regular foes on the field at most. The same in every graphics setting: what a device can draw must not decide how hard it gets.
// summonFoes() goes up to finalSwarm at any time.
const MOST_FOES = { normal: 30, finalSwarm: 46 };
const regularFoes = () => G.enemies.filter(e => !e.dead && !e.isMiniBoss && !e.isMainBoss).length;

function updateSpawner(s, dt) {
  s.spawnTimer -= dt;
  if (s.spawnTimer > 0) return;
  const active = regularFoes();
  if (!s.mainBossSummoned) {
    if (active >= (s.finalSwarm ? MOST_FOES.finalSwarm : MOST_FOES.normal)) return;
    spawnWaveFoe();
    const every = MAP.spawnEvery;
    s.spawnTimer = (s.finalSwarm ? every.finalSwarm : every.start - (s.elapsed / MAP.duration) * (every.start - every.end)) / grown(s.difficulty.foes);
  } else {
    const escort = BOSS_DEFS[MAP.mainBoss].escort;
    if (!escort || active >= escort.max) return;
    spawnWaveFoe(escort.foe);
    s.spawnTimer = escort.every / grown(s.difficulty.foes);
  }
}
