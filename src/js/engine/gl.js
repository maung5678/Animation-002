// =============================================================================
//  gl.js · JavaScript + WebGL2 — the compositor.
//  Two Canvas 2D layers (world, UI) are uploaded as premultiplied textures and
//  combined with the procedural sky and the post effects written in GLSL
//  (src/glsl/*.frag, stitched together by the PHP page template).
// =============================================================================

export class Compositor {
  constructor(canvas, vertSrc, fragSrc) {
    const gl = canvas.getContext("webgl2", {
      alpha: false, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;
    this.canvas = canvas;
    const prog = gl.createProgram();
    gl.attachShader(prog, this.#shader(gl.VERTEX_SHADER, vertSrc));
    gl.attachShader(prog, this.#shader(gl.FRAGMENT_SHADER, fragSrc));
    gl.bindAttribLocation(prog, 0, "aPos");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    this.prog = prog;
    gl.useProgram(prog);

    // fullscreen quad
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // uniform reflection: name → {loc, type, size}
    this.u = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      const name = info.name.replace(/\[0\]$/, "");
      this.u[name] = { loc: gl.getUniformLocation(prog, info.name), type: info.type, size: info.size };
    }

    this.tex = {};
    let unit = 0;
    for (const name of ["uWorld", "uUI"]) {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.tex[name] = { t, unit };
      if (this.u[name]) gl.uniform1i(this.u[name].loc, unit);
      unit++;
    }
  }

  #shader(type, src) {
    const gl = this.gl;
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      const lines = src.split("\n").map((l, i) => `${String(i + 1).padStart(4)}| ${l}`).join("\n");
      throw new Error("shader compile failed:\n" + log + "\n" + lines);
    }
    return s;
  }

  /** Upload a canvas into a layer texture (premultiplied, top row first). */
  upload(name, source) {
    const gl = this.gl, { t, unit } = this.tex[name];
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  /** Set uniforms from a plain object; arrays of vectors are flattened. */
  set(values) {
    const gl = this.gl;
    for (const [name, v] of Object.entries(values)) {
      const u = this.u[name];
      if (!u || v === undefined || v === null) continue;
      const flat = typeof v === "number" ? [v] : v.flat ? v.flat(2) : Array.from(v);
      switch (u.type) {
        case gl.FLOAT: gl.uniform1fv(u.loc, flat); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, flat); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, flat); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, flat); break;
        case gl.INT: case gl.SAMPLER_2D: gl.uniform1i(u.loc, flat[0] | 0); break;
        default: throw new Error("unsupported uniform type for " + name);
      }
    }
  }

  draw() {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
