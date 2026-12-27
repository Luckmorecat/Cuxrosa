"use strict";

/* The round map in the corner, turned so that the camera looks up. The hero is in its middle. On a large map it shows his
   surroundings, and arrows at its rim point to what he may be looking for and is further away. */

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
  const disc = (x, y, s) => ctx.arc(x, y, s, 0, Math.PI * 2);
  /* Something to look for: its shape, or an arrow at the rim where there is no more room for that. Nothing that is near looks like
     an arrow, so nobody searches for it there. Everything else is just cut off at the rim */
  function mark(wx, wz, shape, size, color) {
    const [x, y] = toMini(wx, wz), rim = R - 2;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (Math.hypot(x - R, y - R) < rim - size) shape(x, y, size);
    else {
      const half = 2 + size * 0.4;
      ctx.save();
      ctx.translate(R, R); ctx.rotate(Math.atan2(y - R, x - R));
      ctx.moveTo(rim, 0); ctx.lineTo(rim - 7, half); ctx.lineTo(rim - 7, -half); ctx.closePath();
      ctx.restore();
      ctx.strokeStyle = "#0c121a"; ctx.lineWidth = 2; // a dark edge, for arrows on top of each other
      ctx.stroke();
    }
    ctx.fill();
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
    ctx.fillRect(x - 1, y - 1, 2, 2);
  }
  // Chests (yellow squares)
  for (let i = 0; i < G.chests.length; i++) {
    const c = G.chests[i];
    if (c.opened) continue;
    if (c.free) { mark(c.x, c.z, square, 3, "#fde047"); continue; }
    const [x, y] = toMini(c.x, c.z);
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(x - 3, y - 3, 6, 6);
  }
  // Shrines (green diamonds)
  for (let i = 0; i < G.shrines.length; i++) if (!G.shrines[i].used) mark(G.shrines[i].x, G.shrines[i].z, diamond, 4.5, "#34d399");
  // Powerups (cyan dots)
  ctx.fillStyle = "#38bdf8";
  for (let i = 0; i < G.gems.length; i++) {
    if (!G.gems[i].kind.startsWith("pow_")) continue;
    const [x, y] = toMini(G.gems[i].x, G.gems[i].z);
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  }
  // Boss Altars (cyan pulsing diamonds)
  for (let i = 0; i < G.altars.length; i++) if (!G.altars[i].done) mark(G.altars[i].x, G.altars[i].z, diamond, 5, "#7dd3fc");
  // Portal (red diamond)
  if (!G.mainBossSummoned) mark(PORTAL_X, PORTAL_Z, diamond, 6, "#ef4444");
  // Enemies & bosses
  for (let i = 0; i < G.enemies.length; i++) {
    const e = G.enemies[i];
    if (e.dead) continue;
    if (e.isMainBoss || e.isMiniBoss) { mark(e.x, e.z, disc, e.isMainBoss ? 5.5 : 4.2, e.isMainBoss ? "#f97316" : "#fb7185"); continue; }
    const [ex, ey] = toMini(e.x, e.z);
    ctx.fillStyle = e.elite ? "#facc15" : "rgba(248,113,113,0.75)";
    ctx.beginPath(); ctx.arc(ex, ey, 2, 0, Math.PI * 2); ctx.fill();
  }
  // Player center dot
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.moveTo(R, R - 5); ctx.lineTo(R + 4, R + 4); ctx.lineTo(R - 4, R + 4); ctx.closePath(); ctx.fill();
  ctx.restore();
  minimapAge = 0;
}
