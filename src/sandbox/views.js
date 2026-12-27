"use strict";

/* Other ways to look at a scene, option `view`:

     levels    the same moment with basic, rich and max effects, beside each other
     layers    how often each pixel is filled by something see-through: marks, flames, sparks... That is what makes phones slow.
               Black: only solid things. Every layer adds the same amount of light, from red over orange to white

   Both draw with the renderer of the game and only change what it uses for one picture. */
{
  const LEVELS = ["Basic", "Rich", "All effects"];
  let shift = null; // while one of several pictures is drawn: where its middle is in the window, from -1 to 1

  /* Every picture gets its share of the window, and a lens that is shifted so that it shows the middle of the scene. `draw` draws
     one picture, `after(i, x, y, w, h)` can put something on top of it. */
  function drawLevels(draw, after) {
    const { gl, canvas, look } = engine, { innerWidth: w, innerHeight: h } = window, cover = Sandbox.panel.cover();
    const right = w - cover.right, bottom = h - cover.bottom, across = right > bottom, scale = canvas.width / w;
    fxCtx.clearRect(0, 0, w, h);
    fxUsed = true; // for the next picture that is not drawn by this function
    gl.enable(gl.SCISSOR_TEST);
    try {
      LEVELS.forEach((name, i) => {
        const wide = across ? right / 3 : right, high = across ? bottom : bottom / 3, x = across ? wide * i : 0, y = across ? 0 : high * i;
        shift = { x: (x + wide / 2) / w * 2 - 1, y: 1 - (y + high / 2) / h * 2 };
        gl.scissor(Math.round(x * scale), Math.round((h - y - high) * scale), Math.ceil(wide * scale), Math.ceil(high * scale));
        engine.look = { ...look, effects: i };
        draw();
        after(i, x, y, wide, high);
        fxCtx.fillStyle = "#0c121a";
        if (i) fxCtx.fillRect(x - (across ? 1 : 0), y - (across ? 0 : 1), across ? 2 : wide, across ? high : 2);
        fxCtx.font = "800 14px system-ui,sans-serif"; fxCtx.textAlign = "left"; fxCtx.textBaseline = "top";
        fxCtx.fillRect(x + 8, y + 8, fxCtx.measureText(name).width + 14, 23);
        fxCtx.fillStyle = "#fff"; fxCtx.fillText(name, x + 15, y + 13);
      });
    } finally {
      shift = null;
      engine.look = look;
      gl.disable(gl.SCISSOR_TEST);
    }
  }

  /* ---------- Layers ---------- */
  const SOLID = ["terrain", "model", "sky", "portal"];
  const STEP = [48, 16, 1]; // light per layer in red and green. Blue counts them
  let counters = null;      // programs that count, { gl, of: the programs that they stand for, programs }
  function countingPrograms() {
    const { gl, programs, made } = engine;
    if (counters && counters.gl === gl && counters.of === programs) return counters.programs;
    const usual = { ...PROGRAMS };
    for (const name in PROGRAMS) {
      const light = SOLID.includes(name) ? [0, 0, 0] : STEP, { fragment } = PROGRAMS[name];
      // The usual colour takes part, or the compiler would leave everything out that leads to it
      const main = `\nvoid main() { usual(); gl_FragColor = vec4(${light.map((v) => `${v}.0 / 255.0`).join(", ")}, 1.0) + gl_FragColor * 0.0; }`;
      PROGRAMS[name] = { ...PROGRAMS[name], fragment: fragment.replace(/void main\(\)/, "void usual()") + main };
    }
    try {
      engine.made = {};
      engine.makePrograms();
      counters = { gl, of: programs, programs: engine.programs };
    } finally {
      Object.assign(PROGRAMS, usual);
      engine.made = made; engine.programs = programs;
    }
    return counters.programs;
  }
  function drawLayers(draw) {
    const { programs } = engine, counting = countingPrograms(), { gl } = engine;
    engine.programs = counting;
    // Solid things add nothing and take nothing away: what they hide later was drawn all the same
    const always = { enable: gl.enable, disable: gl.disable };
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable = (what) => { if (what !== gl.BLEND) always.disable.call(gl, what); };
    try { draw(); } finally {
      delete gl.disable;
      gl.disable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      engine.programs = programs;
    }
  }
  /* Draws the scene that way and returns the average number of layers, the most, and the share of the pixels with 4 or more.
     Straight after drawing, because the browser may throw a picture away as soon as a script ends. */
  function measureLayers(level = engine.look.effects) {
    const { look } = engine;
    engine.look = { ...look, effects: level };
    try { Sandbox.views.showing = "layers"; renderScene(); } finally { engine.look = look; Sandbox.views.showing = ""; }
    const { gl } = engine, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let sum = 0, most = 0, many = 0;
    for (let i = 2; i < pixels.length; i += 4) { const n = pixels[i]; sum += n; if (n > most) most = n; if (n >= 4) many++; }
    return { average: sum / (w * h), most, many: many / (w * h) };
  }

  Sandbox.views = {
    TITLES: { normal: "Normal", levels: "Effects: basic, rich, max", layers: "See-through layers" },
    showing: "", // instead of the option, for a single picture
    get shift() { return shift; },
    drawLevels, drawLayers, measureLayers,
  };
}
