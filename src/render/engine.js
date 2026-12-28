"use strict";

/* The renderer: everything that talks to WebGL. scene.js decides what is in the picture, this file draws it with few calls.

   Every mesh of every model lies in one block of memory on the graphics card. During a picture, put() collects instances:
   "this mesh, here, with this colour". send() sorts them by mesh and hands them over in one go; then every mesh is drawn once,
   with all its instances and its outline. So a crowd of 100 foes takes as many calls as a crowd of 5.

   A picture:  beginFrame()  put()...  send()  drawTerrain()  drawMarks()  drawFoggyGround()  drawModels()  drawPortal()  drawSky()
   drawGlass()  drawEffects()  drawWarnings() */

const LINE = { width: 0.042, least: 1.2, most: 3.2 }; // of the outline: metres, and pixels of the page
const LINES_FADE = [LINES_END - 14, LINES_END - 2];   // in between they fade. Done a little early, because large models reach nearer than their middle
/* Foes near the camera are like glass, so that they do not hide the hero and what threatens him. Shares of the way from the camera
   to what it looks at: solid from `solid` on, as thin as they get up to `thin`. least: how solid they are there */
const GLASS = { solid: 0.63, thin: 0.5, least: 0.28 }; // what hides the hero is not solid either, wherever it is: see sight.js
const HIGH_SUN = Math.sin(Math.acos(GLOW) + Math.asin(HAZE)); // from there on, its glow does not reach what isLostInFog() leaves out
const FIELD_OF_VIEW = 58 * Math.PI / 180, NEAREST = 0.5, FURTHEST = 220;

/* How an instance is drawn: without its outline, with it, like glass with it, or with it and after all effects, so that none of them
   hides it. In this order: what is next to each other can share a call, see drawMeshes(). HIDING: scenery that is like glass, because
   the hero is behind it. It comes after everybody whom one should see through it, see drawGlass() */
const PLAIN = 0, LINED = 1, GLASSY = 2, WARNING = 3, HIDING = 4, PASSES = 5;
const IN_FRONT = LINED; // effects have no outline: with them it means that they are in front of such scenery
const MOST_INSTANCES = 2048, INSTANCE_WORDS = 15, INSTANCE_BYTES = INSTANCE_WORDS * 4;
const KEPT_FREE = 128;    // of them, for what hurts the hero: it is put last, see putDanger()
const ARCS = 96, ARC = 2 * Math.PI / ARCS;
const PORTION = 64;       // instances are sent in multiples of that
const STREAM_BUFFERS = 3; // in turns: writing to one that a picture still needs would make the browser wait
const FIRST_INSTANCE_SLOT = 4;

/* Uniforms by name, for all programs. `when`: how often the value changes. A new one needs nothing else. */
const UNIFORMS = {
  uVP: { when: "frame", set: (gl, at, e) => gl.uniformMatrix4fv(at, false, e.vp) },
  uEye: { when: "frame", set: (gl, at, e) => gl.uniform3f(at, e.eyeX, e.eyeY, e.eyeZ) },
  uTime: { when: "frame", set: (gl, at) => gl.uniform1f(at, fxTime) },
  uLine: { when: "frame", set: (gl, at, e) => gl.uniform4f(at, LINE.width, LINE.least * e.pixelRatio, LINE.most * e.pixelRatio, e.pixel) },
  uGlass: { when: "frame", set: (gl, at, e) => gl.uniform3f(at, e.glassEnd, (1 - GLASS.least) / (e.glassEnd * (1 - GLASS.thin / GLASS.solid)), GLASS.least) },
  uInk: { when: "once", set: (gl, at) => gl.uniform2f(at, LINES_FADE[0], 1 / (LINES_FADE[1] - LINES_FADE[0])) },
  uPixel: { when: "frame", set: (gl, at, e) => gl.uniform1f(at, e.pixel) },
  uPagePixel: { when: "frame", set: (gl, at, e) => gl.uniform1f(at, e.pixel * e.pixelRatio) },
  // Right and up as the camera sees it
  uRight: { when: "frame", set: (gl, at, { view: v }) => gl.uniform3f(at, v[0], v[4], v[8]) },
  uUp: { when: "frame", set: (gl, at, { view: v }) => gl.uniform3f(at, v[1], v[5], v[9]) },
  // The direction that a pixel of the sky looks into is uRayZ + x * uRayX + y * uRayY. The sandbox shifts the lens, that is what p[8] and p[9] are for
  uRayX: { when: "frame", set: (gl, at, { view: v, proj: p }) => gl.uniform3f(at, v[0] / p[0], v[4] / p[0], v[8] / p[0]) },
  uRayY: { when: "frame", set: (gl, at, { view: v, proj: p }) => gl.uniform3f(at, v[1] / p[5], v[5] / p[5], v[9] / p[5]) },
  uRayZ: {
    when: "frame",
    set(gl, at, { view: v, proj: p }) {
      const x = p[8] / p[0], y = p[9] / p[5];
      gl.uniform3f(at, v[0] * x + v[1] * y - v[2], v[4] * x + v[5] * y - v[6], v[8] * x + v[9] * y - v[10]);
    },
  },
  uGrade: {
    when: "light",
    set(gl, at, e) {
      const { now } = lighting, i = THEME_COLORS.length * 3;
      gl.uniform4f(at, now[i], now[i + 1], now[i + 2], 1 / e.canvas.height);
    },
  },
  uSun: { when: "light", set: (gl, at) => gl.uniform3fv(at, lighting.sun) },
  uHalf: { when: "light", set: (gl, at, e) => gl.uniform2f(at, e.canvas.width / 2, e.canvas.height / 2) },
  uFog: { when: "map", set: (gl, at, e) => gl.uniform2f(at, MAP.fog[0], 1 / (e.fogEnd - MAP.fog[0])) },
  uGrid: { when: "map", set: (gl, at, { ground: g }) => gl.uniform3f(at, g.size, g.square, g.half) },
  uHeights: { when: "map", set: (gl, at, { ground: g }) => gl.uniform2f(at, g.low, g.range) },
  uGround: { when: "map", set: (gl, at, { ground: g }) => gl.uniform2f(at, g.patches, g.blades) },
  uPath: { when: "map", set: (gl, at, { ground: g }) => gl.uniform3fv(at, g.path) },
  uPathEdge: { when: "map", set: (gl, at, { ground: g }) => gl.uniform3fv(at, g.edge) },
  uRock: { when: "map", set: (gl, at, { ground: g }) => gl.uniform3fv(at, g.rock) },
  uHeight: { when: "once", set: (gl, at) => gl.uniform1i(at, 0) }, // number of the texture unit
  uNoise: { when: "once", set: (gl, at) => gl.uniform1i(at, 1) },
  uSeeThrough: { when: "once", set: (gl, at) => gl.uniform2f(at, 0, 0) },
};
// The colours of the theme: uSky, uLight...
for (const key of THEME_COLORS.filter((k) => k !== "sun")) {
  const i = THEME_COLORS.indexOf(key) * 3;
  UNIFORMS["u" + key[0].toUpperCase() + key.slice(1)] = { when: "light", set: (gl, at) => { const { now } = lighting; gl.uniform3f(at, now[i], now[i + 1], now[i + 2]); } };
}

// Four numbers from 0 to 1 in the 32 bits of one, for colours
function packBytes(r, g, b, a) {
  const byte = (v) => v <= 0 ? 0 : v >= 1 ? 255 : v * 255 + 0.5 | 0;
  return byte(r) | byte(g) << 8 | byte(b) << 16 | byte(a) << 24;
}

// The name of the graphics card. Chrome and Safari hide it at first. Firefox does not, and warns about the extension
function gpuNameOf(gl) {
  const name = String(gl.getParameter(gl.RENDERER)), info = name === "WebKit WebGL" && gl.getExtension("WEBGL_debug_renderer_info");
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : name;
}

// Along x or z: how far is the eye from the pieces of the ground on which a ball at `at` can stand? size: that of a piece. They begin at -half
function metresTo(at, radius, eye, half, size) {
  const ahead = at > eye, near = ahead ? at - radius : at + radius, row = (near + half) / size;
  return Math.max(0, ahead ? Math.floor(row) * size - half - eye : eye - Math.ceil(row) * size + half);
}

class Engine {
  /* watchCanvas(canvas) is called for every canvas that is used: smooth edges can only be chosen when a canvas is new, so a
     change of the settings may put another one in its place. */
  constructor(canvas, watchCanvas = () => {}) {
    this.canvas = canvas;
    this.watchCanvas = watchCanvas;
    this.gl = null;     // from the first setGraphics() on
    this.lost = false;  // the browser has taken the graphics away, see ui/interruptions.js
    this.graphics = null; // the value of every option in GRAPHICS, see looks.js
    this.quality = "";  // the preset that this is, or "custom"
    this.look = null;   // what it means, from lookOf()
    this.smooth = false; // did the context ask for smooth edges?
    this.refused = null; // these edges are wanted, but the browser gives no context for them
    // For tests: without them the renderer does what it does on devices that cannot do it, or draws what is out of sight
    this.use = { instancing: true, heightTexture: true, culling: true };

    this.viewW = this.viewH = 1;
    this.pixelRatio = 1; // pixels of the canvas per pixel of the page
    this.scale = 1;      // of width and height, see auto-resolution.js
    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.vp = new Float32Array(16);
    this.eyeX = this.eyeY = this.eyeZ = 0;
    this.pixel = 0; // world units per pixel at distance 1
    this.planes = new Float32Array(20); // left, right, bottom, top, near: a, b, c, d of ax + by + cz + d >= 0
    this.frame = 0;

    // What belongs to the content stays here, so that it can be handed to a new graphics card
    this.packed = null; // all models, see loadModels()
    this.ground = null; // see groundMesh() in terrain.js
    this.meshes = [];   // the index of a mesh is its id
    this.modelsFrom = 0;
    this.mapVersion = 0;
    this.makeMarks();
    this.makeRoom();

    // Instances of the picture, as they come and sorted by mesh
    this.instances = 0;
    this.warned = false;
    const room = () => new ArrayBuffer(MOST_INSTANCES * INSTANCE_BYTES), coming = room(), sorted = room();
    this.comingFloats = new Float32Array(coming); this.comingWords = new Int32Array(coming);
    this.sortedFloats = new Float32Array(sorted); this.sortedBytes = new Uint8Array(sorted); this.sortedWords = new Int32Array(sorted);
    this.batchOf = new Uint16Array(MOST_INSTANCES); // mesh * PASSES + pass
    this.glassy = new Uint32Array(MOST_INSTANCES); this.glassCount = 0; // those like glass, see noteGlass()
    this.portions = Array.from({ length: MOST_INSTANCES / PORTION }, (_, i) => new Uint8Array(sorted, 0, (i + 1) * PORTION * INSTANCE_BYTES));
    this.drawCalls = 0;
    this.stats = { instances: 0, outOfSight: 0 };
  }

  /* ---------- Settings, canvas, context ---------- */
  setGraphics(values) {
    this.graphics = values;
    this.quality = qualityOf(values);
    this.look = lookOf(values);
    if (this.lost) this.resize(); else this.useLook(); // while the graphics are away nothing can be made
  }
  // Also after the graphics were lost: they come back with the edges that they had
  useLook() {
    const { antialias } = this.look, right = this.gl && antialias === this.smooth;
    // Once refused, every other change would ask again in vain
    if (right || this.refused === antialias || !this.open()) {
      this.refused = right ? null : antialias;
      this.makePrograms();
    }
    this.resize();
  }
  /* Opens the context and fills it. If there is one already, the new one gets a canvas of its own and takes over when all is
     in place. Returns false if that does not work, for example because the browser is short of memory: then the old one goes
     on, with the edges that it has. */
  open() {
    const old = this.gl && { ...this }, canvas = old ? old.canvas.cloneNode(false) : this.canvas;
    if (old) canvas.width = canvas.height = 1; // resize() comes later, until then both need memory
    const options = { antialias: this.look.antialias, alpha: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false };
    const gl = canvas.getContext("webgl", options) || canvas.getContext("experimental-webgl", options);
    if (!gl) {
      if (old) return false;
      throw new Error("WebGL not supported");
    }
    const drop = (unused) => { const away = unused.getExtension("WEBGL_lose_context"); if (away) away.loseContext(); }; // otherwise its memory is only free when the browser finds the time
    this.canvas = canvas;
    this.gl = gl;
    this.smooth = this.look.antialias;
    try {
      this.setup();
      if (old && gl.isContextLost()) throw new Error("The new graphics were lost at once");
    } catch (err) {
      if (!old) throw err;
      console.error(err);
      Object.assign(this, old); // setup() only puts new things in the place of others
      drop(gl);
      return false;
    }
    if (old) {
      old.canvas.replaceWith(canvas);
      drop(old.gl);
    }
    this.watchCanvas(canvas);
    return true;
  }
  resize() {
    const { canvas, look } = this;
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    const most = Math.sqrt(look.mostPixels / Math.max(1, this.viewW * this.viewH));
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, look.pixelRatio, most) * this.scale;
    const [width, height] = [this.viewW, this.viewH].map((size) => Math.max(1, Math.floor(size * this.pixelRatio)));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; } // each time it gets new memory
    this.gl.viewport(0, 0, width, height);
    for (const id in this.programs) this.programs[id].light = -1; // uGrade and uHalf
  }

  setScale(scale) { this.scale = scale; this.resize(); }

  // Makes everything that lives on the graphics card. Runs again for a new canvas and after the graphics were lost.
  setup() {
    const { gl } = this;
    this.instanced = this.use.instancing ? gl.getExtension("ANGLE_instanced_arrays") : null; // the one from before does not work any more
    this.canBend = this.use.heightTexture && gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0;
    this.made = {}; // programs by name and switches
    this.makePrograms();
    this.stream = Array.from({ length: STREAM_BUFFERS }, () => this.makeBuffer(gl.ARRAY_BUFFER, MOST_INSTANCES * INSTANCE_BYTES, gl.DYNAMIC_DRAW));
    this.markBuffers = this.replaceBuffers(null, this.markShapes);
    this.noise = this.makeTexture(1, NOISE_SIZE, noisePixels(), gl.LINEAR, gl.REPEAT);
    this.modelBuffers = this.groundBuffers = this.heightTexture = null;
    if (this.packed) this.sendModels();
    if (this.ground) this.sendTerrain();
    // Slots stay switched on all the time; a program only looks at those that it uses
    for (let i = 0; i < FIRST_INSTANCE_SLOT; i++) gl.enableVertexAttribArray(i);
    if (this.instanced) {
      for (let i = 0; i < INSTANCE.length; i++) { gl.enableVertexAttribArray(FIRST_INSTANCE_SLOT + i); this.instanced.vertexAttribDivisorANGLE(FIRST_INSTANCE_SLOT + i, 1); }
      this.useStream();
      this.useBatch(0); // nothing can be drawn while a slot has no buffer, not even the ground, which has no instances
    } else for (let i = 0; i < INSTANCE.length; i++) gl.disableVertexAttribArray(FIRST_INSTANCE_SLOT + i);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // colours come multiplied with their opacity
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }
  makeBuffer(target, data, usage) {
    const { gl } = this, buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, usage);
    return buffer;
  }
  makeTexture(unit, size, pixels, filter, wrap) {
    const { gl } = this, texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, filter);
    for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, wrap);
    return texture;
  }

  /* ---------- Programs ----------
     this.programs: the ones for the current settings. Others of the same context are kept. A setting with other edges has a
     context of its own, so its programs are made anew each time. */
  makePrograms() {
    const switches = [...this.look.defines, ...(this.canBend ? ["VTF"] : [])], key = switches.join();
    this.programs = this.made[key] || (this.made[key] = Object.fromEntries(Object.entries(PROGRAMS).map(([name, source]) => [name, this.makeProgram(name, source, switches)])));
  }
  makeProgram(name, { vertex, fragment, attributes }, switches) {
    const { gl } = this, program = gl.createProgram(), head = switches.map((s) => `#define ${s}\n`).join("");
    const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, head + source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    attributes.forEach((attribute, slot) => { if (attribute) gl.bindAttribLocation(program, slot, attribute); });
    gl.linkProgram(program);
    // Asking only once saves waiting for every single shader. While the graphics are lost nothing works, and that is no mistake: all is made anew when they come back
    if (!gl.isContextLost() && !gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`The program "${name}" does not work: ${[gl.getProgramInfoLog(program), ...shaders.map((s) => gl.getShaderInfoLog(s))].filter(Boolean).join(" ")}`);
    for (const shader of shaders) gl.deleteShader(shader); // the program keeps what it needs

    const uniforms = { once: [], map: [], light: [], frame: [] }, places = {};
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const id = gl.getActiveUniform(program, i).name, at = gl.getUniformLocation(program, id);
      if (!UNIFORMS[id]) throw new Error(`The program "${name}" wants ${id}, which is not in UNIFORMS`);
      uniforms[UNIFORMS[id].when].push({ at, set: UNIFORMS[id].set });
      places[id] = at;
    }
    gl.useProgram(program);
    this.setUniforms(uniforms.once);
    return { program, uniforms, places, map: -1, light: -1, frame: -1 }; // the last three: for which map, light and picture the uniforms are
  }
  // Uniforms that seldom change, for all programs at once
  updatePrograms() {
    for (const name in this.programs) {
      const p = this.programs[name], newMap = p.map !== this.mapVersion, newLight = p.light !== lighting.version;
      if (!newMap && !newLight) continue;
      this.gl.useProgram(p.program);
      if (newMap) { p.map = this.mapVersion; this.setUniforms(p.uniforms.map); }
      if (newLight) { p.light = lighting.version; this.setUniforms(p.uniforms.light); }
    }
  }
  useProgram(name) {
    const p = this.programs[name];
    this.gl.useProgram(p.program);
    if (p.frame !== this.frame) { p.frame = this.frame; this.setUniforms(p.uniforms.frame); }
    return p;
  }
  gpuName() { return gpuNameOf(this.gl); }
  setUniforms(list) { for (let i = 0; i < list.length; i++) list[i].set(this.gl, list[i].at, this); }

  /* ---------- Meshes ---------- */
  /* Takes the meshes of all models, as MeshBuilder.bake() returns them, and gives each its place. Replaces the ones before.
     Returns the meshes for put(). */
  loadModels(list) {
    const pieces = list.flatMap((baked) => [baked, outlineOf(baked)]); // each outline right after its body: one call draws both
    let corners = 0, count = 0;
    for (const piece of pieces) { corners += piece.count; count += piece.indices.length; }
    if (corners > 65536) throw new Error(`All models together have ${corners} corners, but there is only room for 65536. Which are the largest? The model viewer of the sandbox shows their triangles`);
    const vertices = new Uint8Array(corners * VERTEX_BYTES), indices = new Uint16Array(count);
    this.meshes.length = this.modelsFrom;
    let corner = 0, first = 0;
    for (const piece of pieces) {
      vertices.set(new Uint8Array(piece.vertices), corner * VERTEX_BYTES);
      piece.first = first;
      for (const i of piece.indices) indices[first++] = i + corner;
      corner += piece.count;
    }
    const meshes = list.map((baked, i) => this.addMesh(pieces[i * 2].first, baked.indices.length, baked.lined));
    this.packed = { vertices, indices };
    this.sendModels();
    this.makeRoom();
    return meshes;
  }
  addMesh(first, count, lined = 0) {
    const mesh = { id: this.meshes.length, first, count, lined }; // first and count of its indices, and how many more after them are its outline
    this.meshes.push(mesh);
    return mesh;
  }
  makeRoom() {
    const batches = this.meshes.length * PASSES;
    this.batchSize = new Uint16Array(batches);
    this.batchFrom = new Uint16Array(batches);
    this.batchNext = new Uint16Array(batches);
    this.dangerSize = new Uint16Array(batches); // how many of them, the last ones, were put after putDanger()
  }
  replaceBuffers(old, { vertices, indices }) {
    const { gl } = this;
    if (old) { gl.deleteBuffer(old.vertices); gl.deleteBuffer(old.indices); }
    return { vertices: this.makeBuffer(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW), indices: this.makeBuffer(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW) };
  }
  sendModels() { this.modelBuffers = this.replaceBuffers(this.modelBuffers, this.packed); }

  // The ground of a map, see groundMesh()
  loadTerrain(ground) {
    this.ground = ground;
    this.foggy = []; this.foggyCount = 0; // see drawTerrain()
    this.mapVersion++;
    this.sendTerrain();
  }
  sendTerrain() {
    const { gl } = this;
    this.groundBuffers = this.replaceBuffers(this.groundBuffers, this.ground);
    if (this.heightTexture) gl.deleteTexture(this.heightTexture);
    this.heightTexture = this.makeTexture(0, this.ground.size + 1, heightPixels(this.ground), gl.NEAREST, gl.CLAMP_TO_EDGE);
  }

  /* The flat grids for marks on the ground, the shapes for effects (see effect-shaders.js) and the triangle for the sky. They are
     the first meshes, before those of the models. */
  makeMarks() {
    const corners = [], indices = [];
    const grid = (nx, ny, corner) => {
      const base = corners.length / 4, first = indices.length;
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) corners.push(...corner(i / nx, j / ny));
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, b = a + nx + 1; indices.push(a, b, b + 1, a, b + 1, a + 1); }
      return this.addMesh(first, indices.length - first);
    };
    const patch = (nx, ny) => grid(nx, ny, (u, v) => [u * 2 - 1, v * 2 - 1, 0, 0]);
    // Round, because the corners of a square would cost a fifth more. A little too large, so that the circle fits into its straight edges
    const disc = (n, rings, hole = 0) => grid(n, rings, (u, v) => { const a = u * 2 * Math.PI, r = lerp(hole, 1, v) / Math.cos(Math.PI / n); return [Math.sin(a) * r, Math.cos(a) * r, 0, 0]; });
    this.marks = {
      shadow: disc(12, 2), patch: disc(28, 5), halo: disc(32, 3, 0.5), lane: patch(3, 16),
      ring: grid(96, 1, (u, v) => [Math.sin(u * 2 * Math.PI), Math.cos(u * 2 * Math.PI), v, 1]),
      arc: grid(2, 1, (u, v) => [Math.sin((u - 0.5) * ARC), Math.cos((u - 0.5) * ARC), v, 1]), // a piece of a ring, see putRing()
    };
    const { shadow, patch: large, halo, lane, ring, arc } = this.marks;
    this.markOrder = [{ program: "shadow", mesh: shadow }, ...[halo, large, ring, arc, lane].map((mesh) => ({ program: "mark", mesh }))];
    const shapes = this.shapes = {
      portal: patch(1, 1),
      dome: grid(24, 14, (u, v) => { const a = -u * 2 * Math.PI, b = (v - 0.5) * Math.PI; return [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a), 0]; }),
      strip: grid(1, 12, (u, v) => [u * 2 - 1, v, 0, 0]),
      slash: grid(30, 1, (u, v) => [u, v, 0, 0]),
      sprite: disc(8, 1),
    };
    const order = (...names) => names.map((program) => ({ program, mesh: shapes[program] }));
    this.portalOrder = order("portal");
    this.domeOrder = order("dome");
    this.effectOrder = order("strip", "slash", "sprite");
    this.skyFrom = corners.length / 4;
    corners.push(-1, -1, 0, 0, 3, -1, 0, 0, -1, 3, 0, 0);
    this.modelsFrom = this.meshes.length;
    this.markShapes = { vertices: new Float32Array(corners), indices: new Uint16Array(indices) };
  }

  /* ---------- A picture ---------- */
  beginFrame({ x, y, z, atX, atY, atZ }) {
    const { gl, vp, proj, planes } = this;
    this.frame++;
    this.fogEnd = Math.max(MAP.fog[0] + 1, MAP.fog[1]);
    this.updatePrograms();
    this.drawCalls = this.instances = this.glassCount = this.stats.outOfSight = 0;
    this.dangerFrom = Infinity;
    this.room = MOST_INSTANCES - KEPT_FREE;
    mat4Perspective(proj, FIELD_OF_VIEW, this.viewW / Math.max(1, this.viewH), NEAREST, FURTHEST);
    mat4LookAt(this.view, x, y, z, atX, atY, atZ);
    mat4Mul(vp, proj, this.view);
    this.eyeX = x; this.eyeY = y; this.eyeZ = z;
    this.glassEnd = GLASS.solid * Math.hypot(atX - x, atY - y, atZ - z); // metres into the picture
    this.pixel = 2 / (this.canvas.height * proj[5]);
    for (let i = 0; i < 5; i++) {
      const axis = i >> 1, sign = i & 1 ? -1 : 1;
      let l = 0;
      for (let k = 0; k < 4; k++) { const v = vp[k * 4 + 3] + sign * vp[k * 4 + axis]; planes[i * 4 + k] = v; if (k < 3) l += v * v; }
      l = Math.sqrt(l);
      for (let k = 0; k < 4; k++) planes[i * 4 + k] /= l;
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); // the sky covers what is left
  }

  // Can a ball at this place be in the picture?
  inSight(x, y, z, radius) {
    if (!this.use.culling) return true;
    const { planes: p } = this;
    for (let i = 0; i < 20; i += 4) {
      if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -radius) { this.stats.outOfSight++; return false; }
    }
    return true;
  }
  /* The same for a box, see groundMesh(). A long and flat one fits much better than a ball around it. With a hand's width to spare,
     because the graphics card rounds in its own way */
  boxInSight({ x, y, z, halfX, halfY, halfZ }) {
    if (!this.use.culling) return true;
    const { planes: p } = this;
    for (let i = 0; i < 20; i += 4) {
      const a = p[i], b = p[i + 1], c = p[i + 2], reach = Math.abs(a) * halfX + Math.abs(b) * halfY + Math.abs(c) * halfZ;
      if (a * x + b * y + c * z + p[i + 3] < -reach - 0.1) return false;
    }
    return true;
  }
  /* Is it so deep in the fog that nobody can tell whether it is there? What is wholly beyond the end of the fog has one colour, and what
     is behind it has the same: more ground in the fog, or the sky up to a little above the horizon, unless a low sun glows there.
     top: its highest point. near: metres to its nearest one */
  isLostInFog(top, near) { return this.use.culling && near > this.fogEnd && top - this.eyeY < HAZE * near && lighting.sun[1] > HIGH_SUN; }
  /* Can one see anything of a ball at this place? This is for every thing in every picture, so what is before the end of the fog, like most, is
     sorted out here, and the rest is a function of its own. In one piece it is slower */
  canBeSeen(x, y, z, radius) {
    if (!this.inSight(x, y, z, radius)) return false;
    const awayX = x - this.eyeX, awayZ = z - this.eyeZ, end = this.fogEnd + radius;
    return awayX * awayX + awayZ * awayZ < end * end || !this.isBallLost(x, y, z, radius);
  }
  /* Is it lost in the fog? For that the piece of the ground where it stands has to be wholly in there. Then so are all behind it, because
     none of them is in a nearer row or column, and what is in the fog comes after the marks, see drawFoggyGround() */
  isBallLost(x, y, z, radius) {
    const { half, pieceX, pieceZ } = this.ground, dx = metresTo(x, radius, this.eyeX, half, pieceX), dz = metresTo(z, radius, this.eyeZ, half, pieceZ);
    return this.isLostInFog(y + radius, Math.sqrt(dx * dx + dz * dz));
  }
  // How far into the picture, straight ahead
  depthOf(x, y, z) { const { vp } = this; return vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; }
  // Does a ball at this place reach so near that a foe is no longer solid there?
  isNear(x, y, z, radius) { return this.depthOf(x, y, z) - radius < this.glassEnd; }
  distanceTo(x, y, z) {
    const dx = x - this.eyeX, dy = y - this.eyeY, dz = z - this.eyeZ;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /* One more copy of a mesh. rows: its matrix, 3 rows of 4. pass: PLAIN, LINED, GLASSY, WARNING or HIDING. color and shine: iTint and
     iGlow of the shaders, from packBytes(). solid: below 1 only for what is like glass. What the numbers mean is up to the shader, see
     drawModel(), putMark() and fx.js. */
  put(mesh, pass, rows, color, shine, solid = 1) {
    const i = this.instances;
    if (i >= this.room) {
      if (!this.warned) console.warn(`More than ${this.room} things in one picture, the last ones are left out`);
      this.warned = true;
      return;
    }
    this.instances = i + 1;
    this.batchOf[i] = mesh.id * PASSES + pass;
    if (pass === GLASSY || pass === HIDING) this.noteGlass(i, this.depthOf(rows[3], rows[7], rows[11]));
    const f = i * INSTANCE_WORDS, floats = this.comingFloats;
    for (let k = 0; k < 12; k++) floats[f + k] = rows[k];
    this.comingWords[f + 12] = color; this.comingWords[f + 13] = shine; floats[f + 14] = solid;
  }

  /* One whole number says how near it is, in steps of less than a millimetre, and which instance it is. So send() can sort them by
     themselves: with a function that compares two, sorting a crowd leaves a third of all the garbage of a picture. */
  noteGlass(i, depth) { this.glassy[this.glassCount++] = Math.floor(clamp(1 - depth / FURTHEST, 0, 1) * (2 ** 32 / MOST_INSTANCES - 1)) * MOST_INSTANCES + i; }

  // What is put from now on can hurt the hero. There is always room for it, and foes like glass do not hide it, see drawGlass()
  putDanger() { this.dangerFrom = this.instances; this.room = MOST_INSTANCES; }

  /* Sorts the instances by mesh and hands them to the graphics card. Of those like glass the furthest comes first, so that one
     sees it through the others. */
  send() {
    const { batchSize, batchFrom, batchNext, batchOf, dangerSize, glassy, glassCount, instances, gl } = this;
    this.stats.instances = instances;
    batchSize.fill(0); dangerSize.fill(0);
    for (let i = 0; i < instances; i++) batchSize[batchOf[i]]++;
    for (let i = this.dangerFrom; i < instances; i++) dangerSize[batchOf[i]]++;
    for (let b = 0, at = 0; b < batchSize.length; b++) { batchFrom[b] = batchNext[b] = at; at += batchSize[b]; }
    for (let i = 0; i < instances; i++) { const pass = batchOf[i] % PASSES; if (pass !== GLASSY && pass !== HIDING) this.sortIn(i); }
    if (glassCount > 1) glassy.subarray(0, glassCount).sort();
    this.hasGlass = this.isHiding = false;
    for (let k = 0; k < glassCount; k++) { const i = glassy[k] % MOST_INSTANCES; this.sortIn(i); if (batchOf[i] % PASSES === GLASSY) this.hasGlass = true; else this.isHiding = true; }
    if (!this.instanced || !instances) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stream[this.frame % STREAM_BUFFERS]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.portions[Math.ceil(instances / PORTION) - 1]);
  }

  sortIn(i) {
    const { comingWords, sortedWords } = this, from = i * INSTANCE_WORDS, to = this.batchNext[this.batchOf[i]]++ * INSTANCE_WORDS;
    for (let k = 0; k < INSTANCE_WORDS; k++) sortedWords[to + k] = comingWords[from + k]; // whole numbers: colours read as floats could change
  }

  useModelLayout(buffers) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.indices);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VERTEX_BYTES, 0);
    gl.vertexAttribPointer(1, 4, gl.BYTE, true, VERTEX_BYTES, 12);
    gl.vertexAttribPointer(2, 4, gl.BYTE, true, VERTEX_BYTES, 16);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, VERTEX_BYTES, 20);
  }
  useMarkLayout() {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.markBuffers.vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.markBuffers.indices);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
  }
  // From now on useBatch() reads instances. Comes after a layout, which binds another buffer
  useStream() { if (this.instanced) this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.stream[this.frame % STREAM_BUFFERS]); }
  useBatch(from) {
    if (!this.instanced) return;
    const { gl } = this, at = from * INSTANCE_BYTES;
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, INSTANCE_BYTES, at);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, INSTANCE_BYTES, at + 16);
    gl.vertexAttribPointer(6, 4, gl.FLOAT, false, INSTANCE_BYTES, at + 32);
    gl.vertexAttribPointer(7, 4, gl.UNSIGNED_BYTE, true, INSTANCE_BYTES, at + 48);
    gl.vertexAttribPointer(8, 4, gl.UNSIGNED_BYTE, true, INSTANCE_BYTES, at + 52);
    gl.vertexAttribPointer(9, 1, gl.FLOAT, false, INSTANCE_BYTES, at + 56);
  }
  drawInstances(mesh, from, count, indices = mesh.count) {
    const { gl } = this;
    if (this.instanced) {
      this.instanced.drawElementsInstancedANGLE(gl.TRIANGLES, indices, gl.UNSIGNED_SHORT, mesh.first * 2, count);
      this.drawCalls++;
      return;
    }
    // About 1 device in 5000 has to draw them one by one
    const f = this.sortedFloats, b = this.sortedBytes;
    for (let i = from; i < from + count; i++) {
      const w = i * INSTANCE_WORDS, c = w * 4 + 48;
      for (let k = 0; k < 3; k++) gl.vertexAttrib4f(4 + k, f[w + k * 4], f[w + k * 4 + 1], f[w + k * 4 + 2], f[w + k * 4 + 3]);
      for (let k = 0; k < 2; k++) gl.vertexAttrib4f(7 + k, b[c + k * 4] / 255, b[c + k * 4 + 1] / 255, b[c + k * 4 + 2] / 255, b[c + k * 4 + 3] / 255);
      gl.vertexAttrib1f(9, f[w + 14]);
      gl.drawElements(gl.TRIANGLES, indices, gl.UNSIGNED_SHORT, mesh.first * 2);
      this.drawCalls++;
    }
  }

  /* The pieces that can be in the picture. In a row, one call draws them all from the first to the last. What is out of sight between two
     of them, behind a hill top at the lower edge for example, costs less than another call.
     Those that are wholly in the fog are only noted, for drawFoggyGround() */
  drawTerrain() {
    const { ground: { pieces, rows }, eyeX, eyeZ, fogEnd } = this;
    this.useProgram("terrain");
    this.useModelLayout(this.groundBuffers);
    this.foggyCount = 0;
    let first = 0, end = 0, inFog = false, last = null; // of the pieces that the next call draws, and the row of the last one
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (!this.boxInSight(row)) continue;
      for (let i = row.from; i < row.to; i++) {
        const piece = pieces[i];
        if (!this.boxInSight(piece)) continue;
        const dx = Math.max(0, Math.abs(piece.x - eyeX) - piece.halfX), dz = Math.max(0, Math.abs(piece.z - eyeZ) - piece.halfZ);
        const near = Math.sqrt(dx * dx + dz * dz), foggy = near > fogEnd;
        if (foggy && this.isLostInFog(piece.y + piece.halfY, near)) continue;
        if (foggy !== inFog || (piece.first !== end && row !== last)) { this.drawOrNote(first, end, inFog); first = piece.first; inFog = foggy; }
        end = piece.end; last = row;
      }
    }
    this.drawOrNote(first, end, inFog);
  }
  drawOrNote(first, end, inFog) {
    if (!inFog) this.drawGround(first, end);
    else { this.foggy[this.foggyCount++] = first; this.foggy[this.foggyCount++] = end; }
  }
  /* The rest comes after the marks: at a crest these stand out by a pixel. Before the fog one would see that, and it would be there or
     not with what is left out */
  drawFoggyGround() {
    if (!this.foggyCount) return;
    this.useProgram("terrain");
    this.useModelLayout(this.groundBuffers);
    for (let i = 0; i < this.foggyCount; i += 2) this.drawGround(this.foggy[i], this.foggy[i + 1]);
  }
  drawGround(first, end) {
    const { gl } = this;
    if (first === end) return;
    gl.drawElements(gl.TRIANGLES, end - first, gl.UNSIGNED_SHORT, first * 2);
    this.drawCalls++;
  }

  // Right after the ground and before everything else, so that nobody who stands on a mark is tinted by it.
  drawMarks() {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    // Flat marks would sink into the hills. Rather seen through a hill than not at all
    if (!this.canBend) gl.disable(gl.DEPTH_TEST);
    this.drawShapes(this.markOrder);
    if (!this.canBend) gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  // Those of these shapes that are in the picture, one after the other. danger: only what can hurt the hero
  drawShapes(order, pass = PLAIN, danger = false) {
    const { batchSize, batchFrom, dangerSize } = this;
    let started = false;
    for (let i = 0; i < order.length; i++) {
      const { program, mesh } = order[i], batch = mesh.id * PASSES + pass, count = (danger ? dangerSize : batchSize)[batch], from = batchFrom[batch] + batchSize[batch] - count;
      if (!count) continue;
      if (!started) { this.useMarkLayout(); this.useStream(); started = true; }
      this.useProgram(program);
      this.useBatch(from);
      this.drawInstances(mesh, from, count);
    }
  }

  // Without the meshes that a foe like glass has, in this picture. They come after everything else that is solid
  drawModels() { this.drawMeshes(PLAIN, GLASSY, false); }
  /* So one sees the ground, the hero and others through such a foe. Solid foes share the calls of the meshes that they have in
     common with one like glass, of their own kind or of another. Some of their parts may be missing behind it: calls of their own
     would be up to 50 more in a crowd.
     What can hurt the hero comes before it, so that no shot flies unseen behind it, and once more in its usual place. The other
     effects only come later: before it, those in front of the solid foes in these calls would be covered.
     Scenery that hides the hero comes last, in calls of its own: whoever is behind it, foes and effects, is there already. The effects
     in front of it come in their usual place. All that can hurt the hero counts as in front, and comes before it, too: a shot in front
     of the middle of a portal may be behind one of its pillars, and one behind the nearest tree may be in front of the next. */
  drawGlass() {
    const { gl, hasGlass, isHiding } = this;
    if (hasGlass || isHiding) this.drawWarnings();
    if (hasGlass) {
      this.drawEffects(isHiding ? IN_FRONT : PLAIN, true);
      gl.enable(gl.BLEND);
      this.drawMeshes(PLAIN, GLASSY, true);
      gl.disable(gl.BLEND);
    }
    if (isHiding) {
      this.drawEffects(PLAIN);
      this.drawEffects(IN_FRONT, true);
      gl.enable(gl.BLEND);
      this.drawPortal(HIDING);
      this.drawMeshes(HIDING, HIDING);
      gl.disable(gl.BLEND);
    }
  }
  /* What can hit the hero comes last. It lies as deep in the picture as before, so foes and hills still hide it, but no flame
     and no flash of the hero does. LEQUAL: also where drawGlass() has drawn it already */
  drawWarnings() {
    const { gl } = this;
    gl.depthFunc(gl.LEQUAL);
    this.drawMeshes(WARNING, WARNING);
    gl.depthFunc(gl.LESS);
  }
  /* The meshes of models from some passes that follow each other. Bodies that have an outline are drawn together with it.
     glass: only the meshes with (true) or without (false) a foe like glass */
  drawMeshes(first, last, glass) {
    const { gl, batchSize, batchFrom, meshes } = this;
    let started = false;
    for (let id = this.modelsFrom; id < meshes.length; id++) {
      const mesh = meshes[id], batch = id * PASSES, from = batchFrom[batch + first], end = batchFrom[batch + last] + batchSize[batch + last];
      if (from === end || (glass !== undefined && glass !== batchSize[batch + GLASSY] > 0)) continue;
      if (!started) {
        started = true;
        const { places } = this.useProgram("model");
        const { character, thing } = this.look.lines, hiding = first === HIDING;
        gl.uniform2f(places.uSeeThrough, !glass && !hiding ? 0 : (hiding ? thing : character) ? 1 : 2, hiding ? 0 : 1);
        this.useModelLayout(this.modelBuffers);
        this.useStream();
      }
      const lined = mesh.lined ? batchFrom[batch + Math.max(first, LINED)] : end;
      if (lined > from) { this.useBatch(from); this.drawInstances(mesh, from, lined - from); }
      if (end > lined) { this.useBatch(lined); this.drawInstances(mesh, lined, end - lined, mesh.count + mesh.lined); }
    }
  }

  // After everything solid: only the pixels that are left cost something.
  drawSky() {
    const { gl } = this;
    this.useProgram("sky");
    this.useMarkLayout();
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, this.skyFrom, 3);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    this.drawCalls++;
  }

  // The swirl in the gate is seen from both sides, and solid like the gate, or like glass with it
  drawPortal(pass = PLAIN) {
    const { gl } = this;
    gl.disable(gl.CULL_FACE);
    this.drawShapes(this.portalOrder, pass);
    gl.enable(gl.CULL_FACE);
  }

  /* Effects in the air, over everything solid. A dome only shows its near half, everything else can be seen from both sides: the
     shapes face the camera, or are flat. pass: PLAIN, or IN_FRONT if the others are drawn already. danger: only those that can hurt the hero */
  drawEffects(pass = this.isHiding ? IN_FRONT : PLAIN, danger = false) {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    this.drawShapes(this.domeOrder, pass, danger);
    gl.disable(gl.CULL_FACE);
    this.drawShapes(this.effectOrder, pass, danger);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}

/* Clouds of chance for effects: red soft, green billowing, blue fine, alpha streaks along x. It repeats itself without a seam. */
const NOISE_SIZE = 128;
function noisePixels() {
  let seed = 1234567;
  const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // Random values on n x n points, softly joined. With m points along x instead of n: stretched
  const grid = (n) => {
    const at = Float32Array.from({ length: n * n }, chance), soft = (t) => t * t * (3 - 2 * t);
    return (x, y, m = n) => {
      const u = x * m / NOISE_SIZE, v = y * n / NOISE_SIZE, i = Math.floor(u), j = Math.floor(v), a = soft(u - i), b = soft(v - j);
      const j0 = (j % n) * n, j1 = ((j + 1) % n) * n, i0 = i % m, i1 = (i + 1) % m;
      return lerp(lerp(at[j0 + i0], at[j0 + i1], a), lerp(at[j1 + i0], at[j1 + i1], a), b);
    };
  };
  const rough = grid(8), middle = grid(16), fine = grid(32), streaks = grid(64), pixels = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  const cells = 6, cell = NOISE_SIZE / cells, points = Array.from({ length: cells * cells }, (_, i) => [(i % cells + chance()) * cell, (Math.floor(i / cells) + chance()) * cell]);
  const nearest = (x, y) => { // distance to the nearest point, looking only at the cells around
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    let best = Infinity;
    for (let j = cy - 1; j <= cy + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        const p = points[(j + cells) % cells * cells + (i + cells) % cells];
        const dx = p[0] + Math.floor(i / cells) * NOISE_SIZE - x, dy = p[1] + Math.floor(j / cells) * NOISE_SIZE - y;
        best = Math.min(best, dx * dx + dy * dy);
      }
    }
    return Math.sqrt(best);
  };
  for (let y = 0; y < NOISE_SIZE; y++) {
    for (let x = 0; x < NOISE_SIZE; x++) {
      const i = (y * NOISE_SIZE + x) * 4, m = middle(x, y), f = fine(x, y);
      pixels[i] = 255 * clamp((rough(x, y) * 0.55 + m * 0.3 + f * 0.15 - 0.2) / 0.6, 0, 1);
      pixels[i + 1] = 255 * clamp(clamp(1 - nearest(x, y) / 17, 0, 1) * 0.8 + m * 0.3 - 0.05, 0, 1);
      pixels[i + 2] = 255 * f;
      pixels[i + 3] = 255 * (streaks(x, y, 4) * 0.7 + fine(x, y, 8) * 0.3);
    }
  }
  return pixels;
}
