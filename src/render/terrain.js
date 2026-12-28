"use strict";

/* The ground as it is drawn: a grid with soft light, and the same heights as a texture for everything that lies on it. The
   rules do not use any of this, for them the ground is terrainHeight() in game/world.js. */

const SQUARE = 2;         // metres, about
const MOST_SQUARES = 254; // per side, because corners are numbered with 16 bits
const BORDER = 14;        // the ground goes on that far behind the edge of the arena
/* Squares per piece. Smaller ones fit the picture better: with 4 x 12 the most expensive one has 2% fewer triangles. But each piece is
   looked at for every picture, and along z it takes more calls, one for every row */
const PIECE_X = 8, PIECE_Z = 14;
const DEFAULT_GROUND = { path: [0.84, 0.77, 0.6], edge: [0.6, 0.46, 0.31], rock: [0.53, 0.59, 0.7] };

/* Behind the edge the height of a map may rise without limit, and at the corners of the grid it would hide the sky. So there it
   levels off to a ridge of hills. Where somebody can walk nothing is changed: the hero is stopped 1.5 before the edge. */
function drawnHeight(x, z) {
  const h = terrainHeight(x, z), r = Math.hypot(x, z), walkable = ARENA_RADIUS - 1.5;
  if (r <= walkable) return h;
  const a = Math.atan2(z, x), top = terrainHeight(x / r * walkable, z / r * walkable) + 11 + 3.5 * Math.sin(a * 5) + 2 * Math.sin(a * 13 + 1);
  return h < top - 4 ? h : top - 4 * Math.exp(-(h - top + 4) / 4);
}

/* Makes the grid of the active map. Returns { vertices, indices, pieces, rows, pieceX, pieceZ, size, square, half, heights, low, range, colors }, ready
   for engine.loadTerrain(). Corners are packed like those of models, see MeshBuilder.bake().
   Squares that lie together are also together in `indices`, piece after piece and row after row, so that engine.drawTerrain() can
   leave out the pieces that are not in the picture and draws neighbours with one call. The triangles are those of groundAt(). */
function groundMesh() {
  const half = ARENA_RADIUS + BORDER, size = Math.min(MOST_SQUARES, Math.ceil(half * 2 / SQUARE)), square = half * 2 / size, side = size + 1;
  const vertices = new ArrayBuffer(side * side * VERTEX_BYTES), floats = new Float32Array(vertices), signed = new Int8Array(vertices), bytes = new Uint8Array(vertices);
  const heights = new Float32Array(side * side), { path, rock } = MAP;
  let low = Infinity, high = -Infinity;
  for (let iz = 0; iz < side; iz++) {
    for (let ix = 0; ix < side; ix++) {
      const i = iz * side + ix, x = ix * square - half, z = iz * square - half, y = drawnHeight(x, z);
      const nx = drawnHeight(x - 1, z) - drawnHeight(x + 1, z), nz = drawnHeight(x, z - 1) - drawnHeight(x, z + 1), l = Math.hypot(nx, 2, nz), slope = 2 / l;
      const color = toRgb(MAP.groundColor(x, y, z, slope));
      heights[i] = y; low = Math.min(low, y); high = Math.max(high, y);
      floats[i * 6] = x; floats[i * 6 + 1] = y; floats[i * 6 + 2] = z;
      const at = i * VERTEX_BYTES;
      signed[at + 12] = nx / l * 127; signed[at + 13] = slope * 127; signed[at + 14] = nz / l * 127;
      signed[at + 15] = rock ? clamp(rock.amount(x, y, z, slope), 0, 1) * 127 : 0;
      for (let k = 0; k < 3; k++) bytes[at + 20 + k] = Math.round(clamp(color[k], 0, 1) * 255);
      bytes[at + 23] = path ? clamp(path.amount(x, y, z, slope), 0, 1) * 255 : 0;
    }
  }
  const indices = new Uint16Array(size * size * 6), pieces = [], rows = [];
  let n = 0;
  for (let z0 = 0; z0 < size; z0 += PIECE_Z) {
    const from = pieces.length;
    for (let x0 = 0; x0 < size; x0 += PIECE_X) {
      const x1 = Math.min(size, x0 + PIECE_X), z1 = Math.min(size, z0 + PIECE_Z), first = n;
      for (let iz = z0; iz < z1; iz++) {
        for (let ix = x0; ix < x1; ix++) {
          const a = iz * side + ix;
          for (const corner of [a, a + side, a + side + 1, a, a + side + 1, a + 1]) indices[n++] = corner;
        }
      }
      let bottom = Infinity, top = -Infinity;
      for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) { const y = heights[iz * side + ix]; bottom = Math.min(bottom, y); top = Math.max(top, y); }
      // The box that it fits into: its middle, and half of its width, height and depth
      const [x, y, z] = [(x0 + x1) / 2 * square - half, (bottom + top) / 2, (z0 + z1) / 2 * square - half];
      pieces.push({ first, end: n, x, y, z, halfX: (x1 - x0) / 2 * square, halfY: (top - bottom) / 2, halfZ: (z1 - z0) / 2 * square });
    }
    // The same for the whole row: if it is behind the camera, nobody has to look at its pieces
    const row = pieces.slice(from), bottom = Math.min(...row.map((p) => p.y - p.halfY)), top = Math.max(...row.map((p) => p.y + p.halfY)), { z, halfZ } = row[0];
    rows.push({ from, to: pieces.length, x: 0, y: (bottom + top) / 2, z, halfX: half, halfY: (top - bottom) / 2, halfZ });
  }
  return {
    vertices, indices, pieces, rows, pieceX: PIECE_X * square, pieceZ: PIECE_Z * square, count: indices.length, size, square, half, heights, low, range: Math.max(1, high - low),
    path: path ? toRgb(path.color) : DEFAULT_GROUND.path, edge: path ? toRgb(path.edge) : DEFAULT_GROUND.edge, rock: rock ? toRgb(rock.color) : DEFAULT_GROUND.rock,
    patches: MAP.patches, blades: MAP.grass ? 0.16 : 0,
  };
}

// Its heights as a texture: 16 bits per corner in red and green
function heightPixels({ heights, low, range }) {
  const pixels = new Uint8Array(heights.length * 4);
  heights.forEach((h, i) => {
    const v = Math.round((h - low) / range * 65535);
    pixels[i * 4] = v >> 8; pixels[i * 4 + 1] = v & 255;
  });
  return pixels;
}

// The height of the drawn grid at any place: exactly where the graphics card puts the ground there
function groundAt(x, z) {
  const { size, square, half, heights } = models.terrain, side = size + 1;
  const gx = clamp((x + half) / square, 0, size - 0.001), gz = clamp((z + half) / square, 0, size - 0.001);
  const cx = Math.floor(gx), cz = Math.floor(gz), fx = gx - cx, fz = gz - cz, i = cz * side + cx;
  const a = heights[i], d = heights[i + side + 1], b = fz > fx ? heights[i + side] : heights[i + 1];
  return fz > fx ? a + (b - a) * fz + (d - b) * fx : a + (b - a) * fx + (d - b) * fz;
}

// A run on another map needs another ground; everything else stays.
function rebuildTerrain() {
  const ground = groundMesh(); // first, the map may have an error
  engine.loadTerrain(ground);
  models.terrain = ground;
}
