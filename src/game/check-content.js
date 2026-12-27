"use strict";

/* Checks that need more than one definition, once everything is loaded: do the named ids exist, and can every map be
   played to the end? What a definition shows on its own is checked earlier, by its format. */

// Returns the definition that `id` names, or reports that there is none.
function findNamed(kind, def, field, id, table, what) {
  if (!table[id]) contentProblem(kind, def, `"${field}" names an unknown ${what} "${id}" (known: ${Object.keys(table).join(", ")}). Is its file listed in src/manifest.js?`);
  return table[id];
}

// The same while the game runs: it throws, and whoever called fire() or update() says in which definition that was.
function findUsed(where, id, table, what) {
  if (table[id]) return table[id];
  const near = nearest(String(id), Object.keys(table));
  throw new Error(`${where}: there is no ${what} ${describe(id)}` + (near ? `, did you mean "${near}"?` : ` (known: ${Object.keys(table).join(", ")})`));
}

function checkContent() {
  for (const [kind, table] of [["hero", HEROES], ["foe", FOE_DEFS], ["boss", BOSS_DEFS], ["prop", PROPS]]) {
    for (const def of Object.values(table)) findNamed(kind, def, "mesh", def.mesh, MODEL_BUILDERS, "model");
  }
  for (const hero of Object.values(HEROES)) findNamed("hero", hero, "weapon", hero.weapon, WEAPONS, "weapon");
  for (const boss of Object.values(BOSS_DEFS)) {
    if (boss.escort) findNamed("boss", boss, "escort.foe", boss.escort.foe, FOE_DEFS, "foe");
    boss.phases.forEach(({ below }, i) => { if (i && below >= boss.phases[i - 1].below) contentProblem("boss", boss, `"phases[${i}].below" is ${below}, but the phase before it ends at ${boss.phases[i - 1].below}: he loses hp, so the largest comes first`); });
  }
  for (const prop of Object.values(PROPS)) {
    try {
      const radius = prop.radius(1);
      if (!isNumber(radius)) throw new Error(`it returned ${describe(radius)} instead of a number`);
    } catch (err) { contentProblem("prop", prop, `radius() has an error: ${err.message}${lineOf(err)}`); }
  }
  for (const shot of Object.values(SHOTS)) {
    if (shot.model) findNamed("shot", shot, "model", shot.model, MODEL_BUILDERS, "model");
    else if (!shot.look.length) contentProblem("shot", shot, `it needs a "look" or a "model", or nobody would see it`);
  }
  for (const map of Object.values(MAPS)) checkMap(map);
}

/* A mistake that only shows during a run, in update(), onDeath() or fire(). It must not freeze the game, so the caller
   catches it. It is shown once per definition; what draws a foe (kind "model") counts apart from what it does. */
const reported = new Map(); // definition -> kinds
function reportMistake(kind, def, where, err) {
  const kinds = reported.get(def) || [];
  if (kinds.includes(kind)) return;
  reported.set(def, [...kinds, kind]);
  console.error(err); // says the line
  showNote(contentProblem(kind, def, `${where} has an error: ${err.message}${lineOf(err.cause || err)}`));
}

function checkMap(map) {
  const say = (text) => contentProblem("map", map, text);
  const findBoss = (field, id, role) => {
    const boss = findNamed("map", map, field, id, BOSS_DEFS, "boss");
    if (boss && boss.role !== role) say(`"${field}" needs a boss with role "${role}", but "${id}" has role "${boss.role}"`);
    return boss;
  };
  map.waves.forEach((w, i) => { for (const id in w.foes) findNamed("map", map, `waves[${i}].foes`, id, FOE_DEFS, "foe"); });
  map.props.forEach((p, i) => findNamed("map", map, `props[${i}].prop`, p.prop, PROPS, "prop"));
  map.miniBosses.forEach((m, i) => findBoss(`miniBosses[${i}].boss`, m.boss, "mini"));
  const mainBoss = findBoss("mainBoss", map.mainBoss, "main");

  // Times
  if (!map.waves.length) say(`"waves" is empty, so nothing would ever attack`);
  map.waves.forEach((w, i) => { if (i && w.until <= map.waves[i - 1].until) say(`"waves[${i}]" is never used, the one before it lasts longer: sort them by "until", the smallest first`); });
  map.swarms.forEach((s, i) => { if (i && s.at > map.swarms[i - 1].at) say(`"swarms[${i}]" comes before the one above it: sort them by "at", the largest first`); });
  for (const field of ["swarms", "miniBosses"]) {
    map[field].forEach((x, i) => { if (x.at > map.duration) say(`"${field}[${i}].at" is ${x.at}, but the countdown starts at ${map.duration}`); });
  }

  // Places. The player is stopped 1.5 before the radius
  const { spawn, portal, shrines } = map, edge = map.radius - 1.5, portalSpace = 14;
  const outside = (p) => Math.hypot(p.x, p.z) > edge;
  if (outside(spawn)) say(`"spawn" is outside the arena`);
  if (Math.hypot(spawn.x - portal.x, spawn.z - portal.z) < portalSpace) say(`"spawn" (default 0, 0) is less than ${portalSpace} from the portal, the run would start with the boss`);
  const altars = mainBoss ? mainBoss.phases.flatMap((end) => Array.from({ length: end.altars }, (_, i) => altarPlace(portal, i, end.altars))) : [];
  if (outside(portal)) say(`"portal" is outside the arena`);
  else if (altars.some(outside)) say(`an altar of the boss fight stands outside the arena, half of portal.arena away from the portal: move the portal towards the middle, or make portal.arena smaller`);
  if (shrines.dist[1] > edge) say(`"shrines.dist" reaches outside the arena`);
  for (const angle of shrines.angles) {
    if (Math.abs(angle) > 7) { say(`"shrines.angles" has ${angle}, but angles are in radians: 6.28 is once around, 90 degrees are 1.57`); continue; }
    // The closest that this shrine can come to the portal
    const a = angle + clamp(angDiff(angle, Math.atan2(portal.z, portal.x)), -shrines.jitter / 2, shrines.jitter / 2);
    const d = clamp(Math.cos(a) * portal.x + Math.sin(a) * portal.z, shrines.dist[0], shrines.dist[1]);
    if (Math.hypot(Math.cos(a) * d - portal.x, Math.sin(a) * d - portal.z) < portalSpace) say(`the shrine at angle ${angle} can end up in the portal, keep ${portalSpace} between them`);
  }
  for (const [field, rule] of [["pots", map.pots], ["chests", map.chests], ...map.props.map((p, i) => [`props[${i}]`, p])]) {
    if (rule.dist[0] >= map.radius - 4) say(`"${field}.dist" starts outside the arena, nothing can be placed`);
  }

  // Try the ground at a few points
  try {
    useMap(map); // these functions may call terrainHeight() or use ARENA_RADIUS
    for (let x = -map.radius; x <= map.radius; x += map.radius / 4) {
      for (let z = -map.radius; z <= map.radius; z += map.radius / 4) {
        const y = map.height(x, z);
        if (!Number.isFinite(y)) throw new Error(`height() returned ${describe(y)} instead of a number`);
        for (const slope of [1, 0.75, 0.5, 0.25, 0]) {
          toRgb(map.groundColor(x, y, z, slope));
          for (const layer of ["path", "rock"]) {
            const amount = map[layer] ? map[layer].amount(x, y, z, slope) : 0;
            if (!Number.isFinite(amount)) throw new Error(`${layer}.amount() returned ${describe(amount)} instead of a number`);
          }
        }
      }
    }
  } catch (err) { say(`the ground has an error: ${err.message}${lineOf(err)}`); }
}
