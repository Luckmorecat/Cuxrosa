"use strict";

/* Turns the model builders of the content files (see defineModel) into meshes on the graphics card. */

function buildAllModels(engine) {
  const M = {};
  M.terrain = buildTerrainMesh(engine);
  for (const name in MODEL_BUILDERS) {
    const mb = new MeshBuilder();
    try {
      MODEL_BUILDERS[name](mb);
    } catch (err) {
      throw new Error(`The model "${name}" has an error: ${err.message}`, { cause: err });
    }
    M[name] = mb.build(engine);
  }
  let totalTris = 0;
  for (const k in M) totalTris += M[k].count / 3;
  M._totalAssetTris = Math.round(totalTris);
  return M;
}

// The ground of the active map, as a grid with one flat colour per triangle.
function buildTerrainMesh(engine) {
  const mb = new MeshBuilder();
  const span = 2 * (ARENA_RADIUS + 14); // a little beyond the walkable circle
  const N = Math.ceil(span / 4);
  const step = span / N;
  const x0 = -span * 0.5;

  function colorForTri(a, b, c) {
    const cx = (a[0] + b[0] + c[0]) / 3;
    const cy = (a[1] + b[1] + c[1]) / 3;
    const cz = (a[2] + b[2] + c[2]) / 3;
    // Compute slope normal y
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    const base = toRgb(MAP.groundColor(cx, cy, cz, Math.abs(ny / len)));
    // Slight deterministic per-triangle brightness variation for crisp low-poly facets
    const hash = Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453;
    const jit = 0.94 + (hash - Math.floor(hash)) * 0.12;
    return [clamp(base[0]*jit,0,1), clamp(base[1]*jit,0,1), clamp(base[2]*jit,0,1)];
  }

  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const px = x0 + ix * step;
      const pz = x0 + iz * step;
      const p00 = [px, terrainHeight(px, pz), pz];
      const p10 = [px + step, terrainHeight(px + step, pz), pz];
      const p01 = [px, terrainHeight(px, pz + step), pz + step];
      const p11 = [px + step, terrainHeight(px + step, pz + step), pz + step];
      mb.addTri(p00, p01, p11, colorForTri(p00, p01, p11));
      mb.addTri(p00, p11, p10, colorForTri(p00, p11, p10));
    }
  }
  return mb.build(engine);
}

// A run on another map needs another ground; everything else stays.
function rebuildTerrain() {
  const ground = buildTerrainMesh(engine); // first, the map may have an error
  engine.freeMesh(models.terrain);
  models.terrain = ground;
}
