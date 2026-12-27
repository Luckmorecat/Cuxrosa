"use strict";

/* Everything the sandbox and the benchmark measure or read from the renderer goes through this file. If the renderer
   changes, this is the only file to adapt.

   Calls to WebGL are counted by swapping the prototype of the context for the length of one frame. Without the sandbox
   there is nothing of this in the game, and frames that are timed run on the untouched context. They still take about 5%
   longer once calls have been counted, because the browser forgets some of its optimisations. Extensions are covered as long
   as their functions are called on the extension object (ext.draw...(), not a copy of the function). */
{
  const EXTENSIONS = ["ANGLE_instanced_arrays", "OES_vertex_array_object"];
  const TRIANGLES = { 4: (n) => n / 3, 5: (n) => n - 2, 6: (n) => n - 2 }; // list, strip, fan
  const zero = () => ({ draws: 0, calls: 0, tris: 0, uploadBytes: 0, uploads: 0, created: 0, programs: 0, clears: 0, targets: 0 });
  let c = zero();

  function draw(mode, n, copies = 1) {
    c.draws++;
    if (TRIANGLES[mode]) c.tris += TRIANGLES[mode](n) * copies;
  }
  const upload = (data) => { c.uploads++; c.uploadBytes += typeof data === "number" ? 0 : data && data.byteLength || 0; };
  const last = (args) => args[args.length - 1];
  // What a call means besides being a call. created: memory or programs that a frame should not have to ask for
  const MEANING = {
    drawArrays: (a) => draw(a[0], a[2]), drawElements: (a) => draw(a[0], a[1]),
    drawArraysInstancedANGLE: (a) => draw(a[0], a[2], a[3]), drawElementsInstancedANGLE: (a) => draw(a[0], a[1], a[4]),
    drawArraysInstanced: (a) => draw(a[0], a[2], a[3]), drawElementsInstanced: (a) => draw(a[0], a[1], a[4]), // WebGL 2
    bufferSubData: (a) => upload(a[2]), bufferData: (a) => { c.created++; upload(a[1]); },
    texSubImage2D: (a) => upload(last(a)), texImage2D: (a) => { c.created++; upload(last(a)); },
    createBuffer: () => { c.created++; }, createTexture: () => { c.created++; }, createFramebuffer: () => { c.created++; },
    compileShader: () => { c.created++; }, linkProgram: () => { c.created++; },
    useProgram: () => { c.programs++; }, clear: () => { c.clears++; }, bindFramebuffer: (a) => { if (a[1]) c.targets++; },
  };

  const countingPrototypes = new Map(); // normal prototype -> one that counts
  function countingPrototype(proto) {
    if (countingPrototypes.has(proto)) return countingPrototypes.get(proto);
    const counting = Object.create(proto);
    for (const name of Object.getOwnPropertyNames(proto)) {
      const fn = Object.getOwnPropertyDescriptor(proto, name).value;
      if (typeof fn !== "function" || name === "constructor") continue;
      const meaning = MEANING[name];
      counting[name] = function (...args) {
        c.calls++;
        if (meaning) meaning(args);
        return fn.apply(this, args);
      };
    }
    countingPrototypes.set(proto, counting);
    return counting;
  }

  // Runs work() and returns what it asked of WebGL.
  function count(work) {
    const gl = engine.gl; // read every time, a renderer may replace its canvas
    const watched = [gl, ...EXTENSIONS.map((name) => gl.getExtension(name)).filter(Boolean)].map((o) => [o, Object.getPrototypeOf(o)]);
    c = zero();
    for (const [o, proto] of watched) Object.setPrototypeOf(o, countingPrototype(proto));
    try { work(); } finally { for (const [o, proto] of watched) Object.setPrototypeOf(o, proto); }
    c.tris = Math.round(c.tris);
    return c;
  }

  const pixel = new Uint8Array(4);
  function gpuName() {
    const gl = engine.gl;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }
  Sandbox.probe = {
    count,
    gpuName,
    isSoftware: () => /swiftshader|llvmpipe|software|basic render/i.test(gpuName()),
    // Returns once the graphics card has finished everything so far. gl.finish() does not wait in every browser, reading a pixel does.
    waitForGpu() { const gl = engine.gl; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); },
    canvas: () => ({ width: engine.canvas.width, height: engine.canvas.height, pixelRatio: window.devicePixelRatio || 1 }),
    // Numbers that the renderer keeps itself, if it has engine.stats
    engineStats: () => Object.fromEntries(Object.entries(engine.stats || {}).filter(([, v]) => typeof v === "number")),
    // How many foes, projectiles, sparks... there are
    objects: () => ({ ...Object.fromEntries(Object.entries(G).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length])), sparks: countParticles() }),
    qualities: () => Object.keys(QUALITIES),
    qualityTitle: (id) => (QUALITIES[id] || CUSTOM).label,
    quality: () => engine.quality,
    setQuality: (id) => Sandbox.probe.setGraphics({ quality: id }),
    // The value of every option in a preset, and in use
    presetValues: (id) => QUALITIES[id].values,
    graphicsValues: () => engine.graphics,
    // [{ id, title, values: [[value, title]] }]
    graphicsOptions: () => Object.entries(GRAPHICS).map(([id, { title, values }]) => ({ id, title, values })),
    // wanted: { quality: a preset, and single options that differ from it, for example shadow: "characters" }
    setGraphics(wanted) {
      const values = { ...QUALITIES[wanted.quality].values };
      for (const id in values) if (wanted[id] !== undefined) values[id] = wanted[id];
      if (Object.keys(values).some((id) => values[id] !== engine.graphics[id])) useGraphics(values);
    },
    // What is in use, in the same form. base: the preset to start from if it is a mix
    graphics(base) {
      const quality = QUALITIES[engine.quality] ? engine.quality : base, { values } = QUALITIES[quality], now = engine.graphics;
      return { quality, ...Object.fromEntries(Object.keys(values).map((id) => [id, now[id] === values[id] ? undefined : now[id]])) };
    },
    // Size, triangles and names of the parts of a model as it is defined, without outline, shadow and other additions
    model: (name) => ({ tris: models[name].tris, min: models[name].min, max: models[name].max, parts: models[name].parts.map((p) => p.name) }),
  };
}
