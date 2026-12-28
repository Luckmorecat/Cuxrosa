"use strict";

/* The round map in the corner, turned so that the camera looks up. The hero is in its middle. On a large map it shows his
   surroundings, and what he may be looking for sits at its rim if it is further away. */

const miniCanvas = document.getElementById("minimap");
const miniCtx = miniCanvas.getContext("2d");

const MINIMAP_RANGE = 76; // metres to the rim at most. Smaller arenas fill it: from the middle one sees all of them

/* On a fast display it is not drawn again in every picture: nobody sees that on so small a map, and a canvas that has changed is
   work for the browser. It is drawn in every n-th picture, with the n that comes closest to MINIMAP_TIME; on a display or device
   with less than 46 pictures per second that is every one. The same while the time stands still, so that the map is up to
   date whatever was changed, and in the first picture of a run. */
const MINIMAP_TIME = 1 / 31; // seconds. With 1/30, two and three pictures of a 75 Hz display would be equally close, and it would waver
let minimapStep = TICK;     // seconds from picture to picture, an average: on slow devices they come unevenly
let minimapAsked = 0;       // fxTime of the last picture
let minimapAge = Infinity;  // pictures since it was drawn. Infinity: that has not worked yet
let minimapRun = null;      // the G that it shows
function minimapIsDue() {
  const step = fxTime - minimapAsked; // 0: the time stands still. Less: fxTime has started over
  minimapAsked = fxTime;
  if (step > 0) minimapStep += (Math.min(step, MOST_TIME) - minimapStep) * 0.1;
  if (step !== 0 && G === minimapRun && ++minimapAge < Math.round(MINIMAP_TIME / minimapStep)) return false;
  minimapRun = G;
  minimapAge = Infinity; // if drawing fails now, the next picture tries again, else guarded() in main.js would see successes in between
  return true;
}

function renderMinimap() {
  if (!minimapIsDue()) return;
  const ctx = miniCtx;
  const S = miniCanvas.width;
  const R = S * 0.5;
  const scale = R / Math.min(ARENA_RADIUS + 2, MINIMAP_RANGE);
  ctx.clearRect(0, 0, S, S);
  ctx.save();
  ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = "#172530";
  ctx.fillRect(0, 0, S, S);

  const p = G.player;
  const cos = Math.cos(camYaw), sin = Math.sin(camYaw);
  function toMini(wx, wz) {
    const rx = wx - p.x, rz = wz - p.z;
    // Rotate so camera forward (-sin, -cos) points UP (0, -1) on minimap
    const mx = rx * cos - rz * sin;
    const my = rx * sin + rz * cos;
    return [R + mx * scale, R + my * scale];
  }
  const diamond = (x, y, s) => { ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath(); };
  const square = (x, y, s) => ctx.rect(x - s, y - s, 2 * s, 2 * s);
  const ring = (x, y, s) => { ctx.arc(x, y, s, 0, Math.PI * 2); ctx.closePath(); ctx.moveTo(x + s * 0.45, y); ctx.arc(x, y, s * 0.45, 0, Math.PI * 2, true); };
  /* Something to look for. Where the map ends it stops at the rim: smaller, with a dark edge and a point outwards. It keeps its shape,
     because not everybody can tell red from green. In the same direction the later one stops further inside, so that none covers another,
     and what matters most has to come first. Everything else is just cut off at the rim */
  const marks = [];
  function mark(wx, wz, shape, size, color, edge = "#0c121a") {
    const [x, y] = toMini(wx, wz), far = Math.hypot(x - R, y - R) || 1, dx = (x - R) / far, dy = (y - R) / far, small = size * 0.7;
    let inside = 1; // pixels from the rim to its point. Others push it, softly when their direction changes or when they come to the rim, or it would jump
    for (const o of marks) inside = Math.max(inside, (o.inside + o.small * 2 + 5) * o.push * clamp((dx * o.dx + dy * o.dy - 0.87) * 10, 0, 1));
    inside = Math.min(inside, R * 0.62); // four fit. More would come too close to the hero, or beyond him
    const most = R - 6 - inside - small; // from the middle
    marks.push({ far, dx, dy, inside, most, push: clamp(1 + (far - most) / 10, 0, 1), shape, size, small, color, edge });
  }
  function drawMark({ far, dx, dy, inside, most, shape, size, small, color, edge }) {
    ctx.fillStyle = color;
    ctx.beginPath();
    if (far <= most) { shape(R + dx * far, R + dy * far, size); ctx.fill(); return; }
    const end = R - 2 - inside, back = end - 5; // of the point
    shape(R + dx * most, R + dy * most, small);
    ctx.moveTo(R + dx * end, R + dy * end); ctx.lineTo(R + dx * back - dy * 2.5, R + dy * back + dx * 2.5); ctx.lineTo(R + dx * back + dy * 2.5, R + dy * back - dx * 2.5); ctx.closePath();
    ctx.strokeStyle = edge; ctx.lineWidth = 2.5;
    ctx.stroke(); ctx.fill();
  }

  // Arena border
  const [ocx, ocy] = toMini(0, 0);
  ctx.strokeStyle = "rgba(134, 239, 172, 0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(ocx, ocy, ARENA_RADIUS * scale, 0, Math.PI * 2); ctx.stroke();

  // Boss arena border
  if (G.mainBossSummoned && !G.mainBossDefeated) {
    const [bx, by] = toMini(PORTAL_X, PORTAL_Z);
    ctx.strokeStyle = "rgba(249, 115, 22, 0.85)";
    ctx.beginPath(); ctx.arc(bx, by, BOSS_ARENA_R * scale, 0, Math.PI * 2); ctx.stroke();
  }

  // Pots (tiny white dots)
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  for (let i = 0; i < G.pots.length; i++) {
    if (!G.pots[i].alive) continue;
    const [x, y] = toMini(G.pots[i].x, G.pots[i].z);
    if (x > 0 && x < S && y > 0 && y < S) ctx.fillRect(x - 1, y - 1, 2, 2); // on a large map half of them are further away
  }
  // Paid chests (orange squares)
  ctx.fillStyle = "#f59e0b";
  for (let i = 0; i < G.chests.length; i++) {
    const c = G.chests[i];
    if (c.opened || c.free) continue;
    const [x, y] = toMini(c.x, c.z);
    ctx.fillRect(x - 3, y - 3, 6, 6);
  }
  // Powerups (cyan dots)
  ctx.fillStyle = "#38bdf8";
  for (let i = 0; i < G.gems.length; i++) {
    if (!G.gems[i].kind.startsWith("pow_")) continue;
    const [x, y] = toMini(G.gems[i].x, G.gems[i].z);
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  }
  // Foes (red dots, elites yellow)
  const isBoss = (e) => e.isMainBoss || e.isMiniBoss;
  for (let i = 0; i < G.enemies.length; i++) {
    const e = G.enemies[i];
    if (e.dead || isBoss(e)) continue;
    const [ex, ey] = toMini(e.x, e.z);
    ctx.fillStyle = e.elite ? "#facc15" : "rgba(248,113,113,0.75)";
    ctx.beginPath(); ctx.arc(ex, ey, 2, 0, Math.PI * 2); ctx.fill();
  }

  // What he may be looking for: the portal (red diamond), bosses (rings), free chests (yellow squares), altars and shrines (blue and green diamonds)
  if (!G.mainBossSummoned) mark(PORTAL_X, PORTAL_Z, diamond, 6, "#ef4444", "#ffffff");
  for (let i = 0; i < G.enemies.length; i++) { const e = G.enemies[i]; if (!e.dead && isBoss(e)) mark(e.x, e.z, ring, e.isMainBoss ? 5.5 : 4.2, e.isMainBoss ? "#f97316" : "#fb7185"); }
  for (let i = 0; i < G.chests.length; i++) { const c = G.chests[i]; if (c.free && !c.opened) mark(c.x, c.z, square, 3, "#fde047"); }
  for (let i = 0; i < G.altars.length; i++) if (!G.altars[i].done) mark(G.altars[i].x, G.altars[i].z, diamond, 5, "#7dd3fc");
  for (let i = 0; i < G.shrines.length; i++) if (!G.shrines[i].used) mark(G.shrines[i].x, G.shrines[i].z, diamond, 4.5, "#34d399");
  while (marks.length) drawMark(marks.pop()); // what matters most comes last, on top
  // Player center dot
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.moveTo(R, R - 5); ctx.lineTo(R + 4, R + 4); ctx.lineTo(R - 4, R + 4); ctx.closePath(); ctx.fill();
  ctx.restore();
  minimapAge = 0;
}
