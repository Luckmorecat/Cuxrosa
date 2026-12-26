"use strict";

/* The WebGL renderer: one shader program, one draw call per mesh. No dependencies. */
class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const opts = { antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: true };
    const gl = canvas.getContext("webgl", opts) || canvas.getContext("experimental-webgl", opts) || canvas.getContext("webgl2", opts);
    if (!gl) throw new Error("WebGL not supported");
    this.gl = gl;
    this.quality = "high";
    this.viewW = 1;
    this.viewH = 1;
    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.vp = new Float32Array(16);
    this.model = new Float32Array(16);
    this.drawCalls = 0;
    this.lost = false; // the browser has taken the graphics away, see ui/interruptions.js
    this.setup();
  }

  // Everything that lives on the graphics card, apart from the meshes. Runs again after the graphics were lost.
  setup() {
    const gl = this.gl;
    const vsSrc = `
      attribute vec3 aPos;
      attribute vec3 aNorm;
      attribute vec3 aCol;
      uniform mat4 uVP;
      uniform mat4 uModel;
      uniform vec3 uInvScale;
      uniform vec3 uCamPos;
      varying vec3 vNorm;
      varying vec3 vCol;
      varying float vDist;
      void main() {
        vec4 worldPos = uModel * vec4(aPos, 1.0);
        gl_Position = uVP * worldPos;
        vNorm = normalize(mat3(uModel) * (aNorm * uInvScale));
        vCol = aCol;
        vDist = length(worldPos.xyz - uCamPos);
      }
    `;
    const fsSrc = `
      precision mediump float;
      varying vec3 vNorm;
      varying vec3 vCol;
      varying float vDist;
      uniform vec3 uSunDir;
      uniform vec3 uFogCol;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform vec3 uTint;
      uniform float uFlash;
      uniform vec3 uEmissive;
      uniform float uAlpha;
      void main() {
        vec3 n = normalize(vNorm);
        if (!gl_FrontFacing) n = -n;
        float ndl = max(dot(n, uSunDir), 0.0);
        float hemi = n.y * 0.5 + 0.5;
        vec3 ambient = mix(vec3(0.32, 0.36, 0.42), vec3(0.68, 0.78, 0.90), hemi);
        vec3 col = vCol * uTint * (ambient * 0.72 + vec3(1.0, 0.96, 0.86) * ndl * 0.78);
        col += uEmissive;
        col = mix(col, vec3(1.0, 1.0, 1.0), uFlash);
        float fog = clamp((vDist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
        col = mix(col, uFogCol, fog);
        gl_FragColor = vec4(col, uAlpha);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error("Shader error: " + gl.getShaderInfoLog(sh));
      }
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error("Program link error: " + gl.getProgramInfoLog(prog));
    }
    this.prog = prog;
    gl.useProgram(prog);

    this.loc = {
      aPos: gl.getAttribLocation(prog, "aPos"),
      aNorm: gl.getAttribLocation(prog, "aNorm"),
      aCol: gl.getAttribLocation(prog, "aCol"),
      uVP: gl.getUniformLocation(prog, "uVP"),
      uModel: gl.getUniformLocation(prog, "uModel"),
      uInvScale: gl.getUniformLocation(prog, "uInvScale"),
      uCamPos: gl.getUniformLocation(prog, "uCamPos"),
      uSunDir: gl.getUniformLocation(prog, "uSunDir"),
      uFogCol: gl.getUniformLocation(prog, "uFogCol"),
      uFogNear: gl.getUniformLocation(prog, "uFogNear"),
      uFogFar: gl.getUniformLocation(prog, "uFogFar"),
      uTint: gl.getUniformLocation(prog, "uTint"),
      uFlash: gl.getUniformLocation(prog, "uFlash"),
      uEmissive: gl.getUniformLocation(prog, "uEmissive"),
      uAlpha: gl.getUniformLocation(prog, "uAlpha"),
    };
    gl.enableVertexAttribArray(this.loc.aPos);
    gl.enableVertexAttribArray(this.loc.aNorm);
    gl.enableVertexAttribArray(this.loc.aCol);

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const sdLen = Math.hypot(0.45, 0.82, 0.35);
    gl.uniform3f(this.loc.uSunDir, 0.45 / sdLen, 0.82 / sdLen, 0.35 / sdLen);
    this.boundMesh = null;
    this.resize();
  }

  setQuality(q) {
    this.quality = q;
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dprCap = this.quality === "high" ? 1.5 : 1.0;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  uploadMesh(pos, norm, col) {
    const gl = this.gl;
    const mk = (arr) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr instanceof Float32Array ? arr : new Float32Array(arr), gl.STATIC_DRAW);
      return b;
    };
    return {
      vboPos: mk(pos),
      vboNorm: mk(norm),
      vboCol: mk(col),
      count: pos.length / 3,
    };
  }

  freeMesh(mesh) {
    for (const buffer of [mesh.vboPos, mesh.vboNorm, mesh.vboCol]) this.gl.deleteBuffer(buffer);
    if (this.boundMesh === mesh) this.boundMesh = null;
  }

  beginFrame(camX, camY, camZ, tgtX, tgtY, tgtZ, fogRgb, fogNear, fogFar, fovDeg) {
    const gl = this.gl;
    this.drawCalls = 0;
    this.boundMesh = null;
    gl.clearColor(fogRgb[0], fogRgb[1], fogRgb[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    const aspect = this.viewW / Math.max(1, this.viewH);
    mat4Perspective(this.proj, (fovDeg || 58) * Math.PI / 180, aspect, 0.5, 220);
    mat4LookAt(this.view, camX, camY, camZ, tgtX, tgtY, tgtZ);
    mat4Mul(this.vp, this.proj, this.view);
    gl.uniformMatrix4fv(this.loc.uVP, false, this.vp);
    gl.uniform3f(this.loc.uCamPos, camX, camY, camZ);
    gl.uniform3f(this.loc.uFogCol, fogRgb[0], fogRgb[1], fogRgb[2]);
    gl.uniform1f(this.loc.uFogNear, fogNear);
    gl.uniform1f(this.loc.uFogFar, fogFar);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  setTransparentPass(on) {
    const gl = this.gl;
    if (on) {
      gl.enable(gl.BLEND);
      gl.depthMask(false);
    } else {
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  }

  drawMesh(mesh, px, py, pz, rx, ry, rz, sx, sy, sz, tint, flash, emissive, alpha) {
    const gl = this.gl;
    if (this.boundMesh !== mesh) {
      this.boundMesh = mesh;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vboPos);
      gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vboNorm);
      gl.vertexAttribPointer(this.loc.aNorm, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vboCol);
      gl.vertexAttribPointer(this.loc.aCol, 3, gl.FLOAT, false, 0, 0);
    }
    mat4TRS(this.model, px, py, pz, rx, ry, rz, sx, sy, sz);
    gl.uniformMatrix4fv(this.loc.uModel, false, this.model);
    gl.uniform3f(this.loc.uInvScale, 1 / (Math.abs(sx) || 1), 1 / (Math.abs(sy) || 1), 1 / (Math.abs(sz) || 1));
    if (tint) gl.uniform3f(this.loc.uTint, tint[0], tint[1], tint[2]);
    else gl.uniform3f(this.loc.uTint, 1, 1, 1);
    gl.uniform1f(this.loc.uFlash, flash || 0);
    if (emissive) gl.uniform3f(this.loc.uEmissive, emissive[0], emissive[1], emissive[2]);
    else gl.uniform3f(this.loc.uEmissive, 0, 0, 0);
    gl.uniform1f(this.loc.uAlpha, alpha === undefined ? 1 : alpha);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    this.drawCalls++;
  }
}
