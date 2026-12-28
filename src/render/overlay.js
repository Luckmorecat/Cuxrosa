"use strict";

/* The 2D layer over the scene: progress rings, HP bars, damage numbers and arrows to things off screen. */

const PORTAL_NEAR = 25; // metres

function renderOverlay(isMenu) {
  const w = window.innerWidth, h = window.innerHeight;
  if (fxUsed) { fxCtx.clearRect(0, 0, w, h); fxUsed = false; }
  if (isMenu || !G) return;
  const vp = engine.vp;

  // Tether lines from active altars to the shielded boss
  const mboss = G.enemies.find(e => e.isMainBoss && !e.dead && e.shielded);
  if (mboss) {
    const bp = projectToScreen(mboss.x, mboss.y + mboss.def.shield.y, mboss.z, vp, w, h);
    for (let i = 0; i < G.altars.length; i++) {
      const a = G.altars[i];
      if (a.done) continue;
      const ap = projectToScreen(a.x, a.y + 3.8, a.z, vp, w, h);
      if (bp.inFront && ap.inFront) {
        fxUsed = true;
        fxCtx.lineWidth = 3;
        fxCtx.strokeStyle = "rgba(56, 189, 248, 0.78)"; // for every line, the ring below draws in colours of its own
        fxCtx.beginPath(); fxCtx.moveTo(ap.x, ap.y); fxCtx.lineTo(bp.x, bp.y); fxCtx.stroke();
      }
      drawProgressRing(ap, a.progress, "#38bdf8", "ALTAR");
      drawOffscreenPin(ap, "#38bdf8", "ALTAR", w, h);
    }
  }

  // Shrine progress rings
  for (let i = 0; i < G.shrines.length; i++) {
    const sh = G.shrines[i];
    if (sh.used || sh.progress <= 0.01) continue;
    const sp = projectToScreen(sh.x, sh.y + 4.3, sh.z, vp, w, h);
    drawProgressRing(sp, sh.progress, "#34d399", "SHRINE");
  }
  // Portal progress ring + offscreen arrow
  if (!G.mainBossSummoned) {
    const portalY = terrainHeight(PORTAL_X, PORTAL_Z), pp = projectToScreen(PORTAL_X, portalY + 9.2, PORTAL_Z, vp, w, h);
    if (G.portalProgress > 0.01) drawProgressRing(pp, G.portalProgress, "#ef4444", "BOSS");
    // Near it, its top is above the picture while the rest fills it. Nobody needs a pin then
    const near = Math.hypot(G.player.x - PORTAL_X, G.player.z - PORTAL_Z) < PORTAL_NEAR;
    /* From beyond the fog only the direction counts. Up there the pin would lie behind the labels and buttons of the HUD, so it stays at
       the side or below, and straight ahead there is none: the minimap shows it */
    const inFog = engine.distanceTo(PORTAL_X, portalY + 4, PORTAL_Z) > MAP.fog[1], ahead = pp.inFront && Math.abs(pp.ndcX) < 1;
    if (inFog) pp.y = Math.max(pp.y, h * 0.45);
    if (!(inFog && ahead) && (!near || !projectToScreen(PORTAL_X, portalY + 4, PORTAL_Z, vp, w, h).visible)) drawOffscreenPin(pp, "#ef4444", "PORTAL", w, h);
  }

  // Mini-boss offscreen pins & HP bars above damaged elites/golems
  for (let i = 0; i < G.enemies.length; i++) {
    const e = G.enemies[i];
    if (e.dead) continue;
    if (e.isMiniBoss || e.isMainBoss) {
      const ep = projectToScreen(e.x, e.y + e.hTop + 0.8, e.z, vp, w, h);
      if (!ep.visible) drawOffscreenPin(ep, "#fb923c", e.def.pin, w, h);
      continue;
    }
    if (e.hp < e.maxHp || e.elite) {
      const ep = projectToScreen(e.x, e.y + e.hTop + (e.elite ? ABOVE_CROWN : ABOVE_HEAD), e.z, vp, w, h);
      if (ep.inFront && ep.visible) {
        const bw = e.elite ? 42 : 30;
        fxUsed = true;
        fxCtx.fillStyle = "rgba(15,23,32,0.8)";
        fxCtx.fillRect(ep.x - bw * 0.5, ep.y - 3, bw, 5);
        fxCtx.fillStyle = e.elite ? "#facc15" : "#ef4444";
        fxCtx.fillRect(ep.x - bw * 0.5 + 1, ep.y - 2, (bw - 2) * clamp(e.hp / e.maxHp, 0, 1), 3);
      }
    }
  }

  // Floating damage numbers
  fxCtx.textAlign = "center";
  fxCtx.textBaseline = "middle";
  for (let i = 0; i < G.floats.length; i++) {
    const f = G.floats[i];
    const sp = projectToScreen(f.x, f.y, f.z, vp, w, h);
    if (!sp.inFront || !sp.visible) continue;
    const a = clamp(f.life / f.maxLife, 0, 1);
    fxUsed = true;
    fxCtx.globalAlpha = a;
    fxCtx.font = f.big ? "900 18px system-ui,sans-serif" : "800 13px system-ui,sans-serif";
    fxCtx.strokeStyle = "rgba(0,0,0,0.85)";
    fxCtx.lineWidth = f.big ? 4 : 3;
    fxCtx.strokeText(f.text, sp.x, sp.y);
    fxCtx.fillStyle = f.color;
    fxCtx.fillText(f.text, sp.x, sp.y);
  }
  fxCtx.globalAlpha = 1;
}

function drawProgressRing(sp, prog, col, label) {
  if (!sp.inFront || !sp.visible) return;
  fxUsed = true;
  fxCtx.beginPath();
  fxCtx.arc(sp.x, sp.y, 20, 0, Math.PI * 2);
  fxCtx.fillStyle = "rgba(12,18,26,0.72)";
  fxCtx.fill();
  fxCtx.lineWidth = 4;
  fxCtx.strokeStyle = col;
  fxCtx.beginPath();
  fxCtx.arc(sp.x, sp.y, 17, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * clamp(prog, 0, 1));
  fxCtx.stroke();
  fxCtx.font = "900 10px system-ui,sans-serif";
  fxCtx.fillStyle = "#fff";
  fxCtx.textAlign = "center";
  fxCtx.textBaseline = "middle";
  fxCtx.fillText(Math.round(prog * 100) + "%", sp.x, sp.y);
  if (label) { // with a dark edge, it may stand in front of a bright beam or the sky
    fxCtx.strokeStyle = "rgba(12,18,26,0.85)";
    fxCtx.lineWidth = 3;
    fxCtx.strokeText(label, sp.x, sp.y - 28);
    fxCtx.fillText(label, sp.x, sp.y - 28);
  }
}

function drawOffscreenPin(sp, col, label, w, h) {
  if (sp.inFront && sp.visible) return;
  fxUsed = true;
  const cx = w * 0.5, cy = h * 0.5;
  let dx = sp.x - cx, dy = sp.y - cy;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const padX = Math.min(cx - 32, w * 0.42);
  const padY = Math.min(cy - 56, h * 0.36);
  const px = clamp(cx + dx * Math.min(padX, padY * 1.4), 32, w - 32);
  const py = clamp(cy + dy * Math.min(padY, padX * 1.4), 68, h - 86);
  const ang = Math.atan2(dy, dx);
  fxCtx.save();
  fxCtx.translate(px, py);
  fxCtx.fillStyle = "rgba(12,18,26,0.82)";
  fxCtx.beginPath(); fxCtx.arc(0, 0, 16, 0, Math.PI * 2); fxCtx.fill();
  fxCtx.strokeStyle = col; fxCtx.lineWidth = 2; fxCtx.stroke();
  fxCtx.save();
  fxCtx.rotate(ang);
  fxCtx.fillStyle = col;
  fxCtx.beginPath(); fxCtx.moveTo(13, 0); fxCtx.lineTo(5, -5); fxCtx.lineTo(5, 5); fxCtx.closePath(); fxCtx.fill();
  fxCtx.restore();
  fxCtx.font = "900 9px system-ui,sans-serif";
  fxCtx.fillStyle = "#fff";
  fxCtx.textAlign = "center";
  fxCtx.textBaseline = "middle";
  fxCtx.fillText(label, 0, 0);
  fxCtx.restore();
}
