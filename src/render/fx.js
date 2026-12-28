"use strict";

/* Effects in the air: what shines, burns, sparks and fades. The shapes are in effect-shaders.js, the short effects in
   particles.js. Here is how each shape gets into the picture, and everything that lasts: lights over places, trails, the
   shield, blades and bolts.

   Two rules decide the order. What helps the hero comes first and what can hurt him last, so that no flash of his own hides a
   shot. And every shape takes one call for all of its copies, so within a shape the order in which they are put counts. */
const SPRITES = { glow: 0, flame: 1, star: 2, puff: 3, shot: 4, rays: 5, ring: 6, chip: 7, plus: 8 };
const STRIPS = { trail: 0, bolt: 1, beacon: 2, tether: 3 };
// Rays and smoke below, then fire, lights and sparks. "mark": flat on the ground, that is drawn by marks.js
const LAYERS = { rays: 0, puff: 0, trail: 1, beacon: 1, flame: 1, swirl: 1, glow: 2, ring: 2, shot: 2, star: 3, chip: 3, plus: 3, blast: "mark" };
const SHRINKS = { star: true, chip: true, plus: true }, FADES = { glow: true, beacon: true, trail: true };
const UPRIGHT = { puff: true, glow: true, plus: true };
// Opacity of shapes that must not flash, see mayFlash(). The rest of their calm form is in the shaders
const CALM = { rays: 0.35, glow: 0.35, puff: 0.5, beacon: 0.45, ring: 0.6, star: 0.8 }, CALM_KIND = 0.25;
const fxNumbers = new Float32Array(12);
let ownLight = 1; // factor for the opacity of all shapes, below 1 while the effects of the hero are put, see stepBack()

function putShape(mesh, color, opacity, bright, light, pass = isInFront(fxNumbers[0], fxNumbers[2]) ? IN_FRONT : PLAIN, solid = 1) {
  engine.put(mesh, pass, fxNumbers, packBytes(color[0] / 2, color[1] / 2, color[2] / 2, opacity * ownLight), packBytes(bright[0], bright[1], bright[2], light), solid);
}
// (sx, sy, sz): stretched that way by so many metres. soft: it fades out so many metres above the ground
function putSprite(kind, x, y, z, size, age, seed, turn, sx, sy, sz, soft, color, opacity, bright, light) {
  if (!engine.inSight(x, y, z, size + Math.abs(sx) + Math.abs(sy) + Math.abs(sz))) return;
  const m = fxNumbers;
  m[0] = x; m[1] = y; m[2] = z; m[3] = size;
  m[4] = kind; m[5] = age; m[6] = seed; m[7] = turn;
  m[8] = sx; m[9] = sy; m[10] = sz; m[11] = soft;
  putShape(engine.shapes.sprite, color, opacity, bright, light);
}
// From (x, y, z) to (x + dx, y + dy, z + dz), with half its width at both ends. jump: how far a bolt leaves the straight way.
// Kinds of sprites and strips have a calm form: CALM_KIND more
function putStrip(kind, x, y, z, wide, dx, dy, dz, wideEnd, age, seed, jump, color, opacity, bright, light) {
  if (!engine.inSight(x + dx / 2, y + dy / 2, z + dz / 2, (Math.abs(dx) + Math.abs(dy) + Math.abs(dz)) / 2 + wide + jump)) return;
  const m = fxNumbers;
  m[0] = x; m[1] = y; m[2] = z; m[3] = wide;
  m[4] = x + dx; m[5] = y + dy; m[6] = z + dz; m[7] = wideEnd;
  m[8] = kind; m[9] = age; m[10] = seed; m[11] = jump;
  putShape(engine.shapes.strip, color, opacity, bright, light);
}
// angle: half of what it covers, lean: the end is so much higher than the start, sweep: 1 or -1, edge: 1 if only its outer edge is there
function putSlash(x, y, z, yaw, range, age, angle, lean, sweep, calm, color, opacity, bright, light, edge = 0) {
  if (!engine.inSight(x, y, z, range)) return;
  const m = fxNumbers;
  m[0] = x; m[1] = y; m[2] = z; m[3] = yaw;
  m[4] = range; m[5] = age; m[6] = angle; m[7] = lean;
  m[8] = sweep; m[9] = calm; m[10] = edge; m[11] = 0;
  putShape(engine.shapes.slash, color, opacity, bright, light);
}

/* ---------- Rows ----------
   One spark of a row, `secs` after it has started at (x, y, z) with the speed (vx, vy, vz). Without a life it stays as it is.
   calm: 1 if it must not flash, else 0. faint: factor for its opacity */
function putRow(row, x, y, z, vx, vy, vz, secs, life, size, seed, turn, color, bright, calm = 0, faint = 1) {
  const { kind } = row, t = life ? Math.min(1, secs / life) : 0;
  const slow = row.drag ? Math.exp(-row.drag * secs) : 1, flown = row.drag ? (1 - slow) / row.drag : secs;
  let far = lerp(row.size[0], row.size[1], t * (2 - t)) * size;
  if (life && SHRINKS[kind]) far *= Math.min(1, (1 - t) * 3);
  let opacity = row.opacity * faint * (life && FADES[kind] ? 1 - t : 1);
  if (calm && CALM[kind]) opacity *= CALM[kind];
  if (kind === "swirl") opacity = row.opacity * (calm ? Math.max(faint, 0.15) : faint ** 0.45); // it shows how far the shot hits
  x += vx * flown; y += vy * flown - row.fall * size * secs * secs / 2; z += vz * flown;
  if (kind === "blast") putBlast(x, z, far, 1 - t, calm, color, opacity, bright);
  else if (kind === "beacon") putStrip(STRIPS.beacon, x, y, z, far, 0, row.long, 0, far * 0.8, t, seed, 0, color, opacity, bright, row.light);
  else if (kind === "swirl") putSlash(x, y, z, turn + row.spin * secs, far, 0.4 + t * 0.6, 2.4, 0, 1, calm, color, opacity, bright, row.light, clamp(far - 1.5, 0, 1)); // a large one shows only how far it reaches
  else {
    const long = row.long * slow, down = row.fall * size * secs * row.long;
    putSprite(SPRITES[kind] + calm * CALM_KIND, x, y, z, far, t, seed, row.spin ? turn + row.spin * secs : UPRIGHT[kind] ? 0 : turn,
      vx * long, vy * long - down, vz * long, row.soft, color, opacity, bright, row.light);
  }
}

/* What a thing looks like all the time, for example a shot: draws its rows around (x, y, z). (vx, vz): how it moves. Rows with a
   life start again and again: `count` of them are there at any moment, and stay behind when the thing moves on.
   flown: metres since it was shot. Its trail is no longer than that, else it would begin behind the hero. faint, calm: as in putRow() */
const NO_COLOR = undefined;
function putLook(rows, x, y, z, vx, vz, size, seed, color = NO_COLOR, bright = NO_COLOR, flown = 99, faint = 1, calm = 0) {
  const level = engine.look.effects;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (row.level > level) continue;
    const c = color || row.color || DARK, b = faint < 0.6 ? c : bright || row.bright || c;
    if (row.kind === "trail") {
      // What has no speed comes down from the sky: its trail stands above it
      const fast = Math.hypot(vx, vz), long = Math.min(row.long * size, flown), back = fast ? -long / fast : 0;
      putStrip(STRIPS.trail, x, y + row.high * size, z, row.size[0] * size, vx * back, fast ? 0 : long, vz * back, row.size[1] * size, 0, seed, 0, c, row.opacity * faint, b, row.light);
    } else if (!row.life) putRow(row, x, y + row.high * size, z, 0, 0, 0, fxTime, 0, size, seed, seed * 6.28, c, b, calm, faint);
    else {
      for (let i = 0; i < row.count; i++) {
        const at = fxTime / row.life + i / row.count + seed, round = Math.floor(at), secs = (at - round) * row.life, own = seed * 97 + round * 7.3 + i;
        const a = (chance(own) - 0.5) * row.spread, sin = Math.sin(a), cos = Math.cos(a), out = lerp(row.speed[0], row.speed[1], chance(own + 0.3)) * size;
        const from = row.wide * size * Math.sqrt(chance(own + 0.5));
        putRow(row, x - vx * secs + sin * from, y + row.high * size, z - vz * secs + cos * from, sin * out, lerp(row.up[0], row.up[1], chance(own + 0.7)) * size, cos * out,
          secs, row.life, size * (0.8 + 0.4 * chance(own + 0.9)), chance(own + 0.1), own, c, b, calm, faint);
      }
    }
  }
}
/* A number from 0 to 1 that stays with this shot, bolt or hazard, so that no two look alike and none changes from one picture to
   the next. It is kept here, because drawing never writes to G. */
const seeds = new WeakMap();
function seedOf(o) {
  let seed = seeds.get(o);
  if (seed === undefined) seeds.set(o, seed = fxRandom());
  return seed;
}
// Always the same number from 0 to 1 for the same n
function chance(n) { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); }

/* ---------- Flashes ----------
   More than three large flashes in a second can harm people with epilepsy, and strong heroes hit fifty times in a second. So all
   that is large and bright shares one brake: blades, bolts, blasts, and every effect with `flash`. A few times in a second one
   of them may be bright, together with all that starts in the same moment. The others have a calm form: the same size and
   shape, a coloured line, and a filling that is about as light as the ground. tests/flashes.js measures it.

   sort: "often" is what weapons do. "rare" is what happens now and then, like a new level: it does not wait for the weapons,
   but they wait longer for it. Warnings and enemy shots do not take part: they never change fast. */
const FLASH_GAP = 0.6, RARE_GAP = 1.1; // seconds between two of them
const SAME_MOMENT = 0.05, FLASH_ROOM = 70; // so much may be bright together: the sum of radius * radius. The first one always is
const flashes = { at: -9, rare: -9, next: -9, room: 0 }; // when the last one began, the last rare one, and when the next one may
function mayFlash(sort, radius) {
  const f = flashes, now = fxTime;
  if (now < f.at) clearFlashes(); // the time starts over after ten minutes
  if (sort === "often") {
    if (crowd.share > 0.5) return false;
    const together = now - f.at < SAME_MOMENT && (f.room > 0 || !radius);
    if (!together && now < f.next) return false;
    if (!together) { f.at = now; f.next = now + FLASH_GAP; f.room = FLASH_ROOM; }
    f.room -= radius * radius;
    return true;
  }
  if (now - f.rare >= SAME_MOMENT && now - f.rare < RARE_GAP) return false;
  f.at = f.rare = now; f.room = FLASH_ROOM;
  f.next = Math.max(f.next, now + RARE_GAP);
  return true;
}
function clearFlashes() { flashes.at = flashes.rare = flashes.next = bodiesAt = -9; crowd.share = 0; }
const sinceTime = (t) => fxTime < t ? 9 : fxTime - t;
const calmOnes = new WeakMap(); // blade, bolt or hazard -> 0 or 1, for as long as it is there
function calmOf(o, radius) {
  let calm = calmOnes.get(o);
  if (calm === undefined) calmOnes.set(o, calm = mayFlash("often", radius) ? 0 : 1);
  return calm;
}

/* The king fills the ground with warnings at the end, and a strong hero fills the air. Each of them alone is calm enough, both
   together flash. So the light of the hero steps back while many warnings are around him: it gets paler, nothing of it is bright,
   and his large shots are smaller. His hits show at the foes as always. It takes a while, or that would be a flash itself. */
// One warning changes nothing. With four of them within 24 metres 30% of his light is left, and large shots have 60% of their size
const CROWD = { near: 24, from: 1, full: 4, secs: 0.5, light: 0.3, shots: 0.6 };
const crowd = { share: 0, at: 0 }; // from 0 to 1, and the time of the last picture
function noteCrowd(hazards) {
  let n = 0;
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i], reach = h.maxR ? h.r : 0; // a wave is where its ring is
    if (HAZARDS[h.kind].hurts === "hero" && !(h.delay > 0) && heroFrom(h) - reach < CROWD.near) n++;
  }
  const most = Math.max(0, fxTime - crowd.at) / CROWD.secs, share = clamp((n - CROWD.from) / (CROWD.full - CROWD.from), 0, 1);
  crowd.share += clamp(share - crowd.share, -most, most);
  crowd.at = fxTime;
}
const stepBack = (least) => 1 - (1 - least) * crowd.share;

/* How much a foe lights up because he was hit, from 1 to 0. A fast aura hits all foes in the picture twelve times in a second:
   each of them shows it twice at most. That is for the outline. The whole body gets lighter only in moments that all foes share,
   else one group after the other would do it. */
const HIT_GAP = 0.5, HIT_TIME = 0.14, BODIES_GAP = 0.4;
const hitsSeen = new WeakMap(); // foe -> when he last lit up
let bodiesAt = -9; // when that moment was
function hitLight(e) {
  if (!(e.flash > 0)) return 0;
  let at = hitsSeen.get(e);
  if (at === undefined || sinceTime(at) >= HIT_GAP) {
    hitsSeen.set(e, at = fxTime);
    if (sinceTime(bodiesAt) >= BODIES_GAP) bodiesAt = fxTime;
  }
  return Math.max(0, 1 - sinceTime(at) / HIT_TIME);
}
// light: from hitLight()
function bodyLight(e, light) {
  const late = light && hitsSeen.get(e) - bodiesAt;
  return late >= 0 && late < SAME_MOMENT ? light : 0;
}

/* ---------- Everything that lasts ---------- */
const DOME = { color: [0.24, 0.62, 1], bright: [0.92, 0.98, 1] };
const BLADE = { color: [0.55, 0.78, 1], bright: [1, 1, 1] };
const BOLT = { color: [0.42, 0.3, 1], bright: [1, 1, 1] };
const BOLT_HEIGHT = 15, BOLT_FROM = [1.6, 0.6]; // where it starts, seen from the place that it hits

function putEffects(s) {
  // Lights that show the way from afar. They fade with the fog like everything else, but are not left out at its end as things are
  const { shrineLight, altarLight, chestLight, portalLight } = EFFECTS;
  for (let i = 0; i < s.shrines.length; i++) { const sh = s.shrines[i]; if (!sh.used) putLook(shrineLight.rows, sh.x, sh.y, sh.z, 0, 0, 1, i * 0.37); }
  for (let i = 0; i < s.altars.length; i++) { const a = s.altars[i]; if (!a.done) putLook(altarLight.rows, a.x, a.y, a.z, 0, 0, 1, i * 0.37); }
  for (let i = 0; i < s.chests.length; i++) { const c = s.chests[i]; if (!c.opened && c.free) putLook(chestLight.rows, c.x, c.y, c.z, 0, 0, 1, i * 0.37); }
  if (!s.mainBossSummoned) putLook(portalLight.rows, PORTAL_X, terrainHeight(PORTAL_X, PORTAL_Z), PORTAL_Z, 0, 0, 1, 0);

  for (let i = 0; i < s.enemies.length; i++) {
    const e = s.enemies[i];
    if (e.dead) continue;
    if (e.isMainBoss && e.shielded) { putDome(e); putTethers(s, e); }
    if (e.elite) putLook(EFFECTS.eliteLight.rows, e.x, e.y + e.hTop * 0.5, e.z, 0, 0, e.hTop, i * 0.37);
  }
  putPickupLights(s.gems);

  ownLight = stepBack(CROWD.light);
  for (let i = 0; i < s.slashes.length; i++) {
    const sl = s.slashes[i];
    putSlash(sl.x, sl.y, sl.z, sl.yaw, sl.range, 1 - sl.life / sl.maxLife, SLASH_ANGLE, 0.12, seedOf(sl) < 0.5 ? 1 : -1, calmOf(sl, sl.range / 2), sl.color || BLADE.color, 1, BLADE.bright, 0.1);
  }
  for (let i = 0; i < s.bolts.length; i++) putBolt(s.bolts[i]);

  putParticles(LAYERS.puff);
  putShotLooks(s, "foes");
  putParticles(LAYERS.flame);
  putParticles(LAYERS.glow);
  putParticles(LAYERS.star);
  ownLight = 1;
  engine.putDanger(); noteDanger();
  putFallingHazards(s.hazards);
  putShotLooks(s, "hero");
}

function putBolt(b) {
  const age = 1 - b.life / b.maxLife, own = seedOf(b), seed = own + Math.floor(age * 3) * 0.17, color = b.color || BOLT.color, m = BOLT_FROM, kind = STRIPS.bolt + calmOf(b, 0) * CALM_KIND;
  putStrip(kind, b.x + m[0], b.y + BOLT_HEIGHT, b.z + m[1], 0.42, -m[0], -BOLT_HEIGHT, -m[1], 0.3, age, seed, 2.2, color, 1, BOLT.bright, 0);
  if (engine.look.effects < 1) return;
  // A branch that ends in the air
  const side = own < 0.5 ? -1 : 1;
  putStrip(kind, b.x + m[0] * 0.5, b.y + BOLT_HEIGHT * 0.5, b.z + m[1] * 0.5, 0.24, side * 2.8, -4.4, 0.8, 0.04, age, seed + 0.5, 1.1, color, 1, BOLT.bright, 0);
}

function putDome(e) {
  const { r, h, y } = e.def.shield, m = fxNumbers;
  if (!engine.inSight(e.x, e.y + y, e.z, Math.max(r, h))) return;
  m[0] = e.x; m[1] = e.y + y; m[2] = e.z; m[3] = r;
  m[4] = h; m[5] = r; m[6] = shield.hit; m[7] = clamp(shield.age / 0.4, 0, 1);
  m[8] = shield.toX; m[9] = 0.6; m[10] = shield.toZ; m[11] = groundAt(e.x, e.z);
  putShape(engine.shapes.dome, DOME.color, 1, DOME.bright, 0.45);
}
// The power that the shield gets from the altars. overlay.js draws a line there, too, that nothing hides
function putTethers(s, boss) {
  if (engine.look.effects < 1) return;
  const y = boss.y + boss.def.shield.y;
  for (let i = 0; i < s.altars.length; i++) {
    const a = s.altars[i];
    if (!a.done) putStrip(STRIPS.tether, a.x, a.y + 3.8, a.z, 0.5, boss.x - a.x, y - a.y - 3.8, boss.z - a.z, 0.5, 0, i, 0, DOME.color, 0.9, DOME.bright, 0.4);
  }
}

const LIGHT_NEAR = 34; // metres. Further away the light of a gem is only a few pixels
function putPickupLights(gems) {
  const { heartLight, powerLight, gemLight } = EFFECTS;
  for (let i = 0; i < gems.length; i++) {
    const g = gems[i], small = g.kind === "xp" || g.kind === "gold";
    const look = small ? gemLight : g.kind === "heart" || g.kind === "pow_meat" ? heartLight : powerLight;
    if (small && (g.magneted || engine.look.effects < 1 || engine.distanceTo(g.x, g.y, g.z) > LIGHT_NEAR)) continue; // dozens that fly to the hero together would flicker
    putLook(look.rows, g.x, g.y + (small ? 0 : 0.2), g.z, 0, 0, 1, 0.3, small && g.kind === "gold" ? COLORS.gold : undefined);
  }
}

// Shots that hurt the hero or the foes
const shotWay = { x: 0, z: 0 }, shotsSeen = new WeakMap(); // shot -> when it was drawn first
function flownBy(pr, speed) {
  let at = shotsSeen.get(pr);
  if (at === undefined) shotsSeen.set(pr, at = fxTime);
  return Math.max(0, sinceTime(at) * speed - 0.6);
}
/* Thirty bananas that are 7 metres wide would be one large flicker. So large shots of the hero get fainter the more of them there
   are: up to this much, which is size * the root of all their areas, they are at their full strength. */
const SHOT_LIGHT = 6, ALL_TRAILS = 24; // and all trails together are no longer than so many metres
/* A shot that starts when so many are in the air is one of many: it is calm, its model is smaller, and if it always has the same
   size, like a fireball, all of it is smaller. It stays like that while it flies. */
const MANY_SHOTS = 8, SMALL_MODEL = 0.5, SMALL_SHOT = 0.6;
function isOneOfMany(pr) {
  let calm = calmOnes.get(pr);
  if (calm === undefined) {
    let shots = 0;
    for (let i = 0; i < G.projectiles.length; i++) if (SHOTS[G.projectiles[i].kind].hurts === "foes") shots++;
    calmOnes.set(pr, calm = shots >= MANY_SHOTS ? 1 : 0);
  }
  return calm;
}
function modelSize(pr, shot) {
  if (!shot.size) return 1;
  return Math.min(shot.size(pr), shot.upTo * (shot.hurts === "foes" ? (isOneOfMany(pr) ? SMALL_MODEL : 1) * stepBack(CROWD.shots) : 1));
}
function putShotLooks(s, hurts) {
  let areas = 0, shots = 0;
  if (hurts === "foes") for (let i = 0; i < s.projectiles.length; i++) {
    const pr = s.projectiles[i], shot = SHOTS[pr.kind];
    if (shot.hurts !== hurts) continue;
    shots++;
    if (shot.size) areas += shot.size(pr) ** 2;
  }
  for (let i = 0; i < s.projectiles.length; i++) {
    const pr = s.projectiles[i], shot = SHOTS[pr.kind];
    if (shot.hurts !== hurts || !shot.look.length) continue;
    shotWay.x = pr.vx; shotWay.z = pr.vz;
    if (shot.way) shot.way(pr, shotWay);
    const calm = hurts === "hero" ? 0 : isOneOfMany(pr), size = shot.size ? shot.size(pr) : calm ? SMALL_SHOT : 1;
    const faint = areas && shot.size ? Math.min(1, SHOT_LIGHT / (size * Math.sqrt(areas))) : 1;
    putLook(shot.look, pr.x, pr.y, pr.z, shotWay.x, shotWay.z, size, seedOf(pr), pr.color, NO_COLOR, Math.min(ALL_TRAILS / shots, flownBy(pr, Math.hypot(shotWay.x, shotWay.z))), faint, calm);
  }
}
// Rocks on their way down. They arrive when the time of their mark is over
function putFallingHazards(list) {
  for (let i = 0; i < list.length; i++) {
    const h = list[i], { look, falls } = HAZARDS[h.kind];
    if (!look.length || h.delay > 0) continue;
    putLook(look, h.x, h.y + (falls ? clamp(h.life / h.maxLife, 0, 1) * falls : 0), h.z, 0, 0, falls ? 1 : h.r, seedOf(h));
  }
}

// The swirl in the gate of the boss
const SWIRL = { y: 3.62, half: 2.4, height: 2.85, color: [0.95, 0.12, 0.2], bright: [1, 0.86, 0.62] };
function putPortalSwirl(s, x, y, z, solid) {
  const m = fxNumbers;
  if (!engine.inSight(x, y + SWIRL.y, z, SWIRL.height * 1.3)) return;
  m[0] = x; m[1] = y + SWIRL.y; m[2] = z; m[3] = SWIRL.half;
  m[4] = SWIRL.height; m[5] = PORTAL_YAW; m[6] = clamp(s.portalProgress, 0, 1); m[7] = m[8] = m[9] = m[10] = m[11] = 0;
  putShape(engine.shapes.portal, SWIRL.color, 1, SWIRL.bright, 0, solid < 1 ? HIDING : PLAIN, solid);
}
