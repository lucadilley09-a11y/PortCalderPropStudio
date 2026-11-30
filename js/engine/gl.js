'use strict';
/*
 * gl.js: thin wrappers over WebGL2 objects — Shader, Mesh, Texture.
 */
(function () {
  const GE = window.GE;

  /* Per-instance layout shared by every mesh: mat4 model (16 floats) + vec4 tint (4 floats). */
  const FLOATS_PER_INSTANCE = 20;
  const INSTANCE_STRIDE = FLOATS_PER_INSTANCE * 4;
  GE.FLOATS_PER_INSTANCE = FLOATS_PER_INSTANCE;
  GE.INSTANCE_STRIDE = INSTANCE_STRIDE;

  /* Attribute locations, fixed across all shaders so one VAO works for every pass. */
  GE.ATTR = { POSITION: 0, NORMAL: 1, UV: 2, MODEL0: 3, TINT: 7, COLOR: 8 };

  function compile(gl, type, src, name) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      const log = gl.getShaderInfoLog(s);
      console.error(src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
      throw new Error(`${name} ${type === gl.VERTEX_SHADER ? 'vertex' : 'fragment'} shader failed to compile:\n${log}`);
    }
    return s;
  }

  class Shader {
    constructor(gl, vsSrc, fsSrc, name = 'shader') {
      this.gl = gl;
      const vs = compile(gl, gl.VERTEX_SHADER, vsSrc, name);
      const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc, name);
      const p = gl.createProgram();
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
        throw new Error(`${name} program failed to link:\n${gl.getProgramInfoLog(p)}`);
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      this.program = p;
      /** Uniform locations by name (arrays are stored under their base name). */
      this.u = {};
      const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) {
        const info = gl.getActiveUniform(p, i);
        this.u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
      }
    }
    use() { this.gl.useProgram(this.program); }
  }

  let meshId = 0;
  class Mesh {
    /** Use renderer.createMesh(geometry) rather than calling this directly. */
    constructor(gl, geo, instanceBuffer) {
      this.gl = gl;
      this.id = ++meshId;
      this._buffers = [];
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      const attr = (loc, data, size) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        this._buffers.push(b);
      };
      attr(GE.ATTR.POSITION, geo.positions, 3);
      attr(GE.ATTR.NORMAL, geo.normals, 3);
      if (geo.uvs) attr(GE.ATTR.UV, geo.uvs, 2);
      if (geo.colors) attr(GE.ATTR.COLOR, geo.colors, 3);

      // Instance attributes; the renderer re-points their offset per batch.
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      for (let i = 0; i < 5; i++) {
        const loc = GE.ATTR.MODEL0 + i;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, INSTANCE_STRIDE, i * 16);
        gl.vertexAttribDivisor(loc, 1);
      }

      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
      this._buffers.push(ib);
      gl.bindVertexArray(null);

      this.indexType = geo.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      this.indexCount = geo.indices.length;
      this.triangles = this.indexCount / 3;
      this.center = new Float32Array(geo.center);
      this.radius = geo.radius;
    }
    dispose() {
      const gl = this.gl;
      for (const b of this._buffers) gl.deleteBuffer(b);
      gl.deleteVertexArray(this.vao);
      this._buffers.length = 0;
    }
  }

  class Texture {
    /**
     * source: canvas, image, ImageBitmap or {width, height, data: Uint8Array RGBA}.
     * opts: { repeat=true, mipmaps=true, srgb=true, nearest=false }
     */
    constructor(gl, source, opts = {}, aniso = null) {
      this.gl = gl;
      const t = (this.texture = gl.createTexture());
      const srgb = opts.srgb !== false, mips = opts.mipmaps !== false;
      gl.bindTexture(gl.TEXTURE_2D, t);
      const internal = srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
      if (source.data) {
        gl.texImage2D(gl.TEXTURE_2D, 0, internal, source.width, source.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, source.data);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, internal, gl.RGBA, gl.UNSIGNED_BYTE, source);
      }
      const wrap = opts.repeat === false ? gl.CLAMP_TO_EDGE : gl.REPEAT;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      if (opts.nearest) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.NEAREST_MIPMAP_LINEAR : gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      }
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      if (aniso && mips) {
        const max = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
        gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
      }
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    dispose() { this.gl.deleteTexture(this.texture); }
  }

  GE.Shader = Shader;
  GE.Mesh = Mesh;
  GE.Texture = Texture;
})();
