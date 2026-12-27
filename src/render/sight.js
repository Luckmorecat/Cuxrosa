"use strict";

/* What stands between the camera and the hero is like glass, so that he is never lost behind a portal, a tree or a boss. This
   file says how solid something is; how glass is drawn is in engine.js and shaders.js.

   It only looks at boxes and at the line from the camera to him, and remembers nothing: the same moment always gives the same
   picture. It goes softly because it begins before he is hidden. All numbers are metres, where the thing stands: he runs 9 per
   second. first, all: from the first signs of it to all of it. */
const SIGHT = {
  half: 0.8, tall: 2.7, // half the width of the hero, and his height
  beside: 1.6,          // so far beside the line it begins
  from: 2.4,            // so far before him the line ends: he may stand in front of a tree
  scenery: { first: 0.4, all: 1.3 }, // so much of his height it hides: something low before his feet stays solid
  foes: { first: 1.4, all: 2 },      // and so much for foes. Small ones that attack him have to be seen, too
  body: 0.6,            // so much of the width of a foe is its body. Arms and weapons do not hide much
};
/* The line, seen from above: where it starts, its direction, how long it is. eye, feet: heights of its ends. front: what is
   nearer to the camera than this is in front of the scenery that is like glass, see isInFront() */
const sight = { on: false, x: 0, z: 0, toX: 0, toZ: -1, long: 1, eye: 0, feet: 0, front: -Infinity };

// From the camera to the feet of the hero
function aimSight(x, y, z, atX, atY, atZ) {
  const dx = atX - x, dz = atZ - z, long = Math.hypot(dx, dz);
  sight.on = long > 1;
  if (!sight.on) return;
  sight.x = x; sight.z = z; sight.eye = y; sight.feet = atY;
  sight.toX = dx / long; sight.toZ = dz / long; sight.long = long;
}
const aheadOf = (x, z) => (x - sight.x) * sight.toX + (z - sight.z) * sight.toZ;

/* How solid is a model where place() has put it? 1: as usual, down to GLASS.least when it hides the hero. This is for every thing
   in every picture, so what is nowhere near the line is sorted out first. And it is one long function on purpose: numbers with a
   fraction that go to another one and back can leave garbage, and so does Math.hypot(). Garbage makes pictures late. */
function solidity(rig, isFoe = false) {
  if (!sight.on) return 1;
  const t = target, { toX, toZ, long, eye, feet } = sight, ahead = aheadOf(t.x, t.z), aside = (t.x - sight.x) * toZ - (t.z - sight.z) * toX;
  const reach = rig.reach * Math.max(t.sx, t.sz) + SIGHT.beside + SIGHT.half;
  if (ahead - reach > long || ahead + reach < 0 || aside > reach || aside < -reach) return 1;

  // The line as the thing sees it, from the middle of what is high of it: the direction to the camera, and where he is
  const c = Math.cos(t.ry), s = Math.sin(t.ry), { midX, midZ, halfX, halfZ } = rig.high, body = isFoe ? SIGHT.body : 1;
  const wide = halfX * t.sx * body, deep = halfZ * t.sz * body, dx = s * toZ - c * toX, dz = -s * toX - c * toZ;
  const x = (ahead - long) * dx - aside * (c * toZ + s * toX) - midX * t.sx, z = (ahead - long) * dz - aside * (s * toZ - c * toX) - midZ * t.sz;
  /* How far is the line away from the box around (0, 0), seen from above? Not at all if there is a part of it that is between both
     sides and between front and back. Else the nearest place is beside one of the four corners. Squares, and only one root */
  const from = Math.min(SIGHT.from, long), ux = dx || 1e-9, uz = dz || 1e-9, inX = wide / Math.abs(ux), inZ = deep / Math.abs(uz);
  let far = Math.max(from, -x / ux - inX, -z / uz - inZ) <= Math.min(long, -x / ux + inX, -z / uz + inZ) ? 0 : Infinity;
  for (let i = 0; i < 4; i++) {
    const at = Math.max(from, Math.min(long, ((i & 1 ? wide : -wide) - x) * dx + ((i & 2 ? deep : -deep) - z) * dz));
    const awayX = Math.max(0, Math.abs(x + at * dx) - wide), awayZ = Math.max(0, Math.abs(z + at * dz) - deep);
    far = Math.min(far, awayX * awayX + awayZ * awayZ);
  }
  far = Math.sqrt(far);

  /* The nearer to the camera, the smaller the hero is there, and the higher is the line. So the far edge of the thing hides most of him.
     But if he is downhill the line may go into the ground before that: then it is where it still is above the foot of the thing. */
  const middle = long + x * dx + z * dz, half = (wide * Math.abs(dx) + deep * Math.abs(dz)) / body, foot = t.restY + rig.min[1] * t.sy, drop = eye - feet;
  const edge = Math.max(0, Math.min(1, Math.min(middle + half, Math.max(middle - half, drop > 0 ? (eye - foot) / drop * long : Infinity)) / long));
  const low = eye - drop * edge, tall = SIGHT.tall * edge, { first, all } = isFoe ? SIGHT.foes : SIGHT.scenery;
  const hidden = Math.min(t.restY + rig.max[1] * t.sy, low + tall) - Math.max(foot, low);
  const beside = 1 - (far - SIGHT.half * Math.max(0, Math.min(1, middle / long))) / SIGHT.beside, high = 1 - (Math.min(all, 0.9 * tall) - hidden) / (all - first);
  const k = Math.min(1, beside, high); // so it is never faster than the faster one
  return k > 0 ? 1 - (1 - GLASS.least) * k * k * (3 - 2 * k) : 1;
}

/* An effect is drawn once: before the scenery that is like glass, so that one sees it through that, or after it. noteHiding() comes
   for each such thing, then isInFront() for the effects. What is in the middle of the thing, like the beam of an altar, counts as in
   front. A blade that reaches through a tree counts as behind it: all of it is seen through the glass. What can hurt the hero is drawn
   before and after, wherever it is: for that everything after noteDanger() is in front. */
function noteHiding(x, z) { const at = aheadOf(x, z) + 0.5; sight.front = sight.front === -Infinity ? at : Math.min(sight.front, at); }
function noteDanger() { if (sight.front !== -Infinity) sight.front = Infinity; }
const isInFront = (x, z) => sight.front !== -Infinity && aheadOf(x, z) < sight.front;
