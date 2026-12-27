"use strict";

/* Smooth motion between two steps of the game.

   The rules move on in steps of 1/60 s, but pictures come when the display wants them, for example 144 times per second. So
   a picture shows a moment between the last two steps. The renderer does not notice: while withSmoothState(draw) runs
   draw(), the state (G and camYaw) has the values of that moment; afterwards the true ones are back. A renderer simply reads
   G, never writes to it, and is called through withSmoothState(). See renderScene() in scene.js.

   A thing that is new, or that has jumped, is drawn where it is, so nothing smears across the map. Look input changes
   camYaw at once and shows in the next picture; only the turning that the step itself did is spread. */

// What moves: the lists of G, with the numbers that change in every step besides x, y and z. A new kind needs one line; the
// test time:everything-drawn-is-smooth notices when it is missing.
const SMOOTH = Object.entries({
  enemies: ["yaw", "bob", "stateTimer", "atkCd"],
  projectiles: ["spin", "age", "life"],
  gems: ["bob"],
  chests: ["bob"],
  hazards: ["r", "life"],
  slashes: ["life"],
  bolts: ["life"],
  floats: ["life"],
});
const SMOOTH_PLAYER = ["yaw", "walkPhase", "squashY"];
// More than this in one step is no motion: a recycled foe, the pull into the boss arena, an angle that starts over
const JUMP = 2;
const JUMP_OF = { stateTimer: 0.1, atkCd: 0.1 }; // a timer that starts again is not on its way

let camTurned = 0; // by the last step

// Does the picture show a moment before the end of the last step? If not, there is nothing to do: usual on a 60 Hz display
const isBetweenSteps = () => ahead > TICK * 0.001;

// One step that keeps the values from before it, in `was` of everything that moves.
function stepAndRemember(dt) {
  for (const [list, fields] of SMOOTH) for (const o of G[list]) remember(o, fields);
  remember(G.player, SMOOTH_PLAYER);
  const yaw = camYaw;
  stepGameplay(dt);
  camTurned = camYaw - yaw;
}
function remember(o, fields) {
  const was = o.was || (o.was = [0, 0, 0, ...fields.map(() => 0)]);
  was[0] = o.x; was[1] = o.y; was[2] = o.z;
  for (let i = 0; i < fields.length; i++) was[i + 3] = +o[fields[i]]; // NaN if it has no such number
}

// The true values while a picture is drawn: owners[i][names[i]] is values[i]. Used again and again, a picture leaves no garbage.
const owners = [], names = [], values = [];
let changed = 0;
function show(o, name, value) {
  owners[changed] = o; names[changed] = name; values[changed++] = o[name];
  o[name] = value;
}
function showBetween(o, fields, back) {
  const { was } = o;
  if (!was) return;
  const dx = o.x - was[0], dy = o.y - was[1], dz = o.z - was[2];
  if (Math.abs(dx) <= JUMP && Math.abs(dy) <= JUMP && Math.abs(dz) <= JUMP) {
    if (dx) show(o, "x", o.x - dx * back);
    if (dy) show(o, "y", o.y - dy * back);
    if (dz) show(o, "z", o.z - dz * back);
  }
  for (let i = 0; i < fields.length; i++) {
    const d = o[fields[i]] - was[i + 3];
    if (d && Math.abs(d) <= (JUMP_OF[fields[i]] || JUMP)) show(o, fields[i], o[fields[i]] - d * back);
  }
}

function withSmoothState(draw) {
  if (!isBetweenSteps()) { draw(); return; }
  const back = ahead / TICK; // how far this moment is before the end of the last step, from 0 to 1
  const yaw = camYaw;
  try {
    for (const [list, fields] of SMOOTH) for (const o of G[list]) showBetween(o, fields, back);
    showBetween(G.player, SMOOTH_PLAYER, back);
    if (Math.abs(camTurned) <= JUMP) camYaw -= camTurned * back;
    draw();
  } finally {
    camYaw = yaw;
    while (changed) { changed--; owners[changed][names[changed]] = values[changed]; }
  }
}
