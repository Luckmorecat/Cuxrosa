"use strict";

/* Everything on the field that attacks the player: creating it, moving it, contact damage. */

// Foes and bosses share this shape. `own` holds what is different for this one.
function addEnemy(def, x, z, own) {
  const e = {
    def, type: def.id, name: def.name, mesh: def.mesh, pCol: def.color,
    x, y: terrainHeight(x, z), z, vx: 0, vy: 0, vz: 0, yaw: 0,
    hp: def.hp, maxHp: def.hp, dmg: def.dmg, speed: def.speed, radius: def.radius,
    scale: def.scale, hTop: def.height * def.scale,
    xp: def.xp, gold: def.gold,
    elite: false, isMiniBoss: def.role === "mini", isMainBoss: def.role === "main",
    flash: 0, slowTimer: 0, harmless: def.harmless, bob: 0,
    lift: 0,
    atkCd: 0, atkStep: 0, state: "chase", stateTimer: 0, windupTime: 0, chargeDx: 0, chargeDz: 0,
    dead: false,
    ...own,
  };
  G.enemies.push(e);
  return e;
}

// A foe whose update() fails leaves the field, otherwise it would stand there invisible and immortal.
const reportFoe = (e, where, err) => reportMistake(e.def.role ? "boss" : "foe", e.def, where, err);
const FOE_NUMBERS = ["x", "z", "vx", "vz", "yaw", "lift", "dmg", "atkCd", "stateTimer"]; // what update() may change
function checkFoe(e) {
  // atkCd may be Infinity for a foe that never attacks
  if (Number.isFinite(e.x + e.z + e.vx + e.vz + e.yaw + e.lift + e.dmg) && !Number.isNaN(e.atkCd + e.stateTimer)) return;
  const wrong = FOE_NUMBERS.filter((f) => !Number.isFinite(e[f])).map((f) => `e.${f} is ${e[f]}`);
  throw new Error(`${wrong.join(", ")}. Is an argument or a field missing?`);
}
function removeFoe(e) {
  e.dead = true;
  G.enemies.splice(G.enemies.indexOf(e), 1);
  if (e.isMainBoss) { G.mainBossSummoned = false; G.portalProgress = 0; G.altars = []; } // the portal can call it again
}

/* Whose attack is at work: the foe that moves, or the one that left the shot or the place on the ground that hurts. Shots and hazards
   remember it as `by`. The blows of the main boss have a factor of their own, see hurtPlayer(). null: nobody's, or the hero's */
let attacker = null;

const playerAim = { dx: 0, dz: 0, dist: 0, nx: 0, nz: 0, speed: 0 }; // what update() gets, one object for all foes

function updateEnemies(dt) {
  const p = G.player, aim = playerAim;
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i], def = e.def;
    attacker = e;
    if (e.dead) {
      G.enemies.splice(i, 1);
      // Not in killEnemy(): the blow that killed it would also hit what it leaves behind
      if (def.onDeath) try { def.onDeath(e); } catch (err) { reportFoe(e, "onDeath()", err); }
      continue;
    }
    if (e.flash > 0) e.flash -= dt;
    if (e.slowTimer > 0) e.slowTimer -= dt;
    if (e.harmless > 0) e.harmless -= dt;
    e.bob += dt * 4.5;

    const dx = p.x - e.x, dz = p.z - e.z;
    const dist = Math.hypot(dx, dz) || 0.001;

    // Distance recycle normal foes far behind
    if (!e.isMiniBoss && !e.isMainBoss && !G.mainBossSummoned && dist > 64) {
      const ra = camYaw + (Math.random() - 0.5) * 1.4;
      e.x = clamp(p.x - Math.sin(ra) * 34, -ARENA_RADIUS + 4, ARENA_RADIUS - 4);
      e.z = clamp(p.z - Math.cos(ra) * 34, -ARENA_RADIUS + 4, ARENA_RADIUS - 4);
      e.y = terrainHeight(e.x, e.z);
      continue;
    }

    aim.dx = dx; aim.dz = dz; aim.dist = dist;
    aim.nx = dx / dist; aim.nz = dz / dist;
    aim.speed = e.speed * (e.slowTimer > 0 ? def.slowed : 1);
    const rest = e.atkCd;
    try {
      def.update(e, dt, aim);
      // The rests of the main boss go by faster, but not their last second: there he announces what comes next
      if (e.isMainBoss && e.atkCd < rest && e.atkCd > 1) e.atkCd = Math.max(1, e.atkCd - dt * (G.difficulty.mainBossPace - 1));
      checkFoe(e);
    } catch (err) {
      reportFoe(e, "update()", err);
      removeFoe(e);
      continue;
    }

    // Light separation from nearby foes
    if (!e.isMainBoss && i % 2 === (Math.floor(G.elapsed * 30) & 1)) {
      for (let j = Math.max(0, i - 6); j < Math.min(G.enemies.length, i + 6); j++) {
        if (i === j) continue;
        const o = G.enemies[j];
        if (o.dead || o.isMainBoss) continue;
        const sdx = e.x - o.x, sdz = e.z - o.z;
        const sd = Math.hypot(sdx, sdz);
        const minS = e.radius + o.radius;
        if (sd < minS && sd > 0.01) {
          const push = (minS - sd) * 3.0 * dt;
          e.x += (sdx / sd) * push;
          e.z += (sdz / sd) * push;
        }
      }
    }

    e.x += e.vx * dt;
    e.z += e.vz * dt;
    const er = Math.hypot(e.x, e.z);
    if (er > ARENA_RADIUS - 1.5) { e.x = (e.x / er) * (ARENA_RADIUS - 1.5); e.z = (e.z / er) * (ARENA_RADIUS - 1.5); }
    e.y = terrainHeight(e.x, e.z) + e.lift;
    if (def.hover) e.y += def.hover.height + Math.sin(e.bob * 0.9) * def.hover.sway;

    // Contact damage with player (skip if player jumped clearly over)
    const contactDist = e.radius + p.radius;
    if (e.harmless <= 0 && dist < contactDist && Math.abs(p.y - e.y) < def.contactHeight) {
      hurtPlayer(e.dmg);
    }
  }
  attacker = null;
}
