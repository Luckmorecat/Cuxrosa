"use strict";

/* The round map in the corner, turned so that the camera looks up. */

const miniCanvas = document.getElementById("minimap");
const miniCtx = miniCanvas.getContext("2d");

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
  const scale = R / (ARENA_RADIUS + 2);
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
    const [x, y] = toMini(c.x, c.z);
    ctx.fillStyle = c.free ? "#fde047" : "#f59e0b";
    ctx.fillRect(x - 3, y - 3, 6, 6);
  }
  // Shrines (green diamonds)
  ctx.fillStyle = "#34d399";
  for (let i = 0; i < G.shrines.length; i++) {
    if (G.shrines[i].used) continue;
    const [x, y] = toMini(G.shrines[i].x, G.shrines[i].z);
    ctx.beginPath(); ctx.moveTo(x, y - 4.5); ctx.lineTo(x + 4.5, y); ctx.lineTo(x, y + 4.5); ctx.lineTo(x - 4.5, y); ctx.closePath(); ctx.fill();
  }
  // Powerups (cyan dots)
  ctx.fillStyle = "#38bdf8";
  for (let i = 0; i < G.gems.length; i++) {
    if (!G.gems[i].kind.startsWith("pow_")) continue;
    const [x, y] = toMini(G.gems[i].x, G.gems[i].z);
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  }
  // Boss Altars (cyan pulsing diamonds)
  ctx.fillStyle = "#7dd3fc";
  for (let i = 0; i < G.altars.length; i++) {
    if (G.altars[i].done) continue;
    const [x, y] = toMini(G.altars[i].x, G.altars[i].z);
    ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y); ctx.closePath(); ctx.fill();
  }
  // Portal (red diamond)
  if (!G.mainBossSummoned) {
    const [px, py] = toMini(PORTAL_X, PORTAL_Z);
    ctx.fillStyle = "#ef4444";
    ctx.beginPath(); ctx.moveTo(px, py - 6); ctx.lineTo(px + 6, py); ctx.lineTo(px, py + 6); ctx.lineTo(px - 6, py); ctx.closePath(); ctx.fill();
  }
  // Enemies & bosses
  for (let i = 0; i < G.enemies.length; i++) {
    const e = G.enemies[i];
    if (e.dead) continue;
    const [ex, ey] = toMini(e.x, e.z);
    ctx.fillStyle = e.isMainBoss ? "#f97316" : e.isMiniBoss ? "#fb7185" : e.elite ? "#facc15" : "rgba(248,113,113,0.75)";
    const rr = e.isMainBoss ? 5.5 : e.isMiniBoss ? 4.2 : 2;
    ctx.beginPath(); ctx.arc(ex, ey, rr, 0, Math.PI * 2); ctx.fill();
  }
  // Player center dot
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.moveTo(R, R - 5); ctx.lineTo(R + 4, R + 4); ctx.lineTo(R - 4, R + 4); ctx.closePath(); ctx.fill();
  ctx.restore();
  minimapAge = 0;
}
