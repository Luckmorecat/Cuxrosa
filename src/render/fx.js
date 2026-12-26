"use strict";

/* Effects: what shines, sparks and fades. scene.js calls putEffects() once per picture, after everything solid.

   They are models, too (src/content/models/items.js and the files of the weapons), drawn with the program "glow": see-through,
   and faded out where a shape has a glow of its own. To give an effect a shader of its own: add it to PROGRAMS in shaders.js,
   draw it at the end of drawGlowing() in engine.js, and put its instances here. */

const LIGHT = { shrine: [0.2, 0.95, 0.6], chest: [1, 0.85, 0.2], portal: [0.95, 0.2, 0.18], altar: [0.22, 0.78, 1] };
const DOME = [0.3, 0.82, 1], BLADE = [0.7, 0.88, 1], BOLT = [1, 0.95, 0.55];

// Lights that show the way from afar. They fade with the fog like everything else, but are not left out at its end as things are
function putBeam(x, y, z, width, height, color, opacity) {
  place(x, y, z, 0, 0, 0, width, height, width);
  drawGlow(models.beam, color, opacity, 0.85, 0);
}

function putEffects(s) {
  const breath = 0.9 + 0.1 * Math.sin(fxTime * 2.1);
  for (let i = 0; i < s.shrines.length; i++) { const sh = s.shrines[i]; if (!sh.used) putBeam(sh.x, sh.y, sh.z, 0.8, 22, LIGHT.shrine, 0.42 * breath); }
  for (let i = 0; i < s.chests.length; i++) { const c = s.chests[i]; if (!c.opened && c.free) putBeam(c.x, c.y, c.z, 0.7, 18, LIGHT.chest, 0.5 * breath); }
  for (let i = 0; i < s.altars.length; i++) { const a = s.altars[i]; if (!a.done) putBeam(a.x, a.y, a.z, 0.8, 22, LIGHT.altar, 0.5 * breath); }
  if (!s.mainBossSummoned) putBeam(PORTAL_X, terrainHeight(PORTAL_X, PORTAL_Z), PORTAL_Z, 1.9, 34, LIGHT.portal, 0.45 * breath);

  // The shield of the main boss
  for (let i = 0; i < s.enemies.length; i++) {
    const e = s.enemies[i];
    if (!e.isMainBoss || e.dead || !e.shielded) continue;
    const { r, h, y } = e.def.shield;
    place(e.x, e.y + y, e.z, 0, fxTime * 0.4, 0, r, h, r);
    drawGlow(models.dome, DOME, 0.75 * breath, 0.35, 1);
  }

  for (let i = 0; i < s.slashes.length; i++) {
    const sl = s.slashes[i], k = sl.life / sl.maxLife, size = (sl.range / 3.25) * (1.08 - k * 0.12);
    place(sl.x, sl.y, sl.z, 0, sl.yaw - Math.PI * 0.5, 0, size, 1, size);
    drawGlow(models.swordSlash, BLADE, k * 0.9, 0.25, 0.5);
  }
  for (let i = 0; i < s.bolts.length; i++) {
    const b = s.bolts[i], k = b.life / b.maxLife, width = 1.2 * k + 0.3;
    place(b.x, b.y, b.z, 0, i * 1.3, 0, width, 1.3, width);
    drawGlow(models.bolt, BOLT, k, 0.4, 0.5);
  }
}

// Sparks and splinters are solid: small cubes that shrink
function putParticles(list) {
  for (let i = 0; i < list.length; i++) {
    const p = list[i], size = p.sc * clamp(p.life / p.maxLife, 0, 1);
    place(p.x, p.y, p.z, p.rx, p.ry, 0, size);
    drawModel(models.cube, 0, p.col, 0, p.col, 0);
  }
}
