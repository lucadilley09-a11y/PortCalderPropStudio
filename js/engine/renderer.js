'use strict';
/*
 * renderer.js: the WebGL2 renderer.
 *
 * What makes it fast:
 *  - Automatic instancing: every object sharing a mesh + material is drawn in a
 *    single instanced draw call, no matter how many there are.
 *  - One instance-buffer upload per pass (not one per object).
 *  - Frustum culling with bounding spheres, per-object draw distance and LOD.
 *  - Draws sorted by material then mesh to minimise state changes.
 *  - Shadow pass ignores materials, so batches merge even further.
 *  - Stable (texel-snapped) shadow map that follows the camera, hardware PCF.
 *  - Only the closest visible point lights are sent to the GPU.
 *  - Sky drawn last at max depth so early-Z skips covered pixels.
 */
(function () {
  const GE = window.GE;
  const { mat4, Frustum } = GE;
  const FPI = GE.FLOATS_PER_INSTANCE;
  const STRIDE = GE.INSTANCE_STRIDE;
  const BIAS = new Float32Array([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1]);

  /** Groups visible objects into batches keyed by (material, mesh). Reused every frame. */
  class RenderQueue {
    constructor() { this.map = new Map(); this.active = []; this.count = 0; }
    reset() {
      for (let i = 0; i < this.active.length; i++) this.active[i].items.length = 0;
      this.active.length = 0;
      this.count = 0;
    }
    add(key, mesh, material, item) {
      let b = this.map.get(key);
      if (!b) { b = { key, mesh, material, items: [], first: 0 }; this.map.set(key, b); }
      if (b.items.length === 0) this.active.push(b);
      b.items.push(item);
      this.count++;
    }
    sort() { this.active.sort((a, b) => a.key - b.key); }
  }

  class Renderer {
    constructor(canvas, opts = {}) {
      const gl = canvas.getContext('webgl2', {
        antialias: opts.antialias !== false, alpha: false, depth: true, stencil: false,
        powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserveDrawingBuffer,
      });
      if (!gl) throw new Error('WebGL2 is not available in this browser or on this GPU.');
      this.gl = gl;
      this.canvas = canvas;
      this.maxPointLights = opts.maxPointLights || 4;
      this.pixelRatio = Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio || 1);
      this.renderScale = opts.renderScale || 0.85;
      this.shadows = { enabled: opts.shadows !== false, size: opts.shadowMapSize || 1024, distance: 55, normalBias: 0.05 };
      this.stats = { drawCalls: 0, triangles: 0, visible: 0, total: 0, shadowCasters: 0, lights: 0 };
      this.width = 0;
      this.height = 0;
      this.anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');

      this.instanceBuffer = gl.createBuffer();
      this._instCap = 4096;
      this._instData = new Float32Array(this._instCap * FPI);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, this._instData.byteLength, gl.DYNAMIC_DRAW);

      const S = GE.Shaders;
      this.litShader = new GE.Shader(gl, S.litVS, S.litFS.replace('__MAX_PL__', String(this.maxPointLights)), 'lit');
      this.depthShader = new GE.Shader(gl, S.depthVS, S.depthFS, 'depth');
      this.skyShader = new GE.Shader(gl, S.skyVS, S.skyFS, 'sky');
      this._skyVao = gl.createVertexArray();

      this.whiteTexture = new GE.Texture(gl, { width: 1, height: 1, data: new Uint8Array([255, 255, 255, 255]) }, { mipmaps: false });
      this._initShadowMap(this.shadows.size);

      this.litShader.use();
      gl.uniform1i(this.litShader.u.uMap, 0);
      gl.uniform1i(this.litShader.u.uShadowMap, 1);

      gl.vertexAttrib4f(GE.ATTR.COLOR, 1, 1, 1, 1); // default vertex color when a mesh has none
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      this._mainQ = new RenderQueue();
      this._shadowQ = new RenderQueue();
      this._lightView = mat4.create();
      this._lightProj = mat4.create();
      this._lightVP = mat4.create();
      this._shadowMatrix = mat4.create();
      this._shadowFrustum = new Frustum();
      this._plPos = new Float32Array(4 * this.maxPointLights);
      this._plCol = new Float32Array(4 * this.maxPointLights);
      this._plTmp = [];
      this._origin = new Float32Array(3);
      this._center = new Float32Array(3);
      this._up = new Float32Array([0, 1, 0]);
      this.resize();
    }

    createMesh(geometry) { return new GE.Mesh(this.gl, geometry, this.instanceBuffer); }
    createTexture(source, opts) { return new GE.Texture(this.gl, source, opts, this.anisotropy); }

    _initShadowMap(size) {
      const gl = this.gl;
      if (this._shadowTex) { gl.deleteTexture(this._shadowTex); gl.deleteFramebuffer(this._shadowFbo); }
      const t = (this._shadowTex = gl.createTexture());
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      this._shadowFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this._shadowFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        console.warn('Shadow framebuffer incomplete, shadows disabled.');
        this.shadows.enabled = false;
      }
      this.shadows.size = size;
    }
    setShadowMapSize(size) { this._initShadowMap(size); }

    /** Matches the canvas resolution to its on-screen size. Cheap to call every frame. */
    resize() {
      const c = this.canvas;
      const s = this.pixelRatio * this.renderScale;
      const w = Math.max(1, Math.floor(c.clientWidth * s));
      const h = Math.max(1, Math.floor(c.clientHeight * s));
      if (w !== this.width || h !== this.height) {
        c.width = this.width = w;
        c.height = this.height = h;
      }
    }

    render(scene, camera) {
      const gl = this.gl, st = this.stats, env = scene.env;
      this.resize();
      scene.updateWorld();
      camera.aspect = this.width / this.height;
      camera.updateMatrices();
      st.drawCalls = 0; st.triangles = 0; st.total = scene.renderables.length;

      // ---- Shadow pass ----
      const doShadows = this.shadows.enabled && env.lightIntensity > 0.001;
      st.shadowCasters = 0;
      if (doShadows) {
        this._updateShadowMatrix(env.lightDir, camera);
        this._shadowFrustum.setFromMatrix(this._lightVP);
        const q = this._shadowQ;
        this._collect(scene.renderables, this._shadowFrustum, camera.position, q, true);
        st.shadowCasters = q.count;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this._shadowFbo);
        gl.viewport(0, 0, this.shadows.size, this.shadows.size);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        if (q.count) {
          this._upload(q);
          this.depthShader.use();
          gl.uniformMatrix4fv(this.depthShader.u.uViewProj, false, this._lightVP);
          gl.disable(gl.CULL_FACE);
          gl.enable(gl.POLYGON_OFFSET_FILL);
          gl.polygonOffset(1.6, 3.0);
          this._drawQueue(q, true);
          gl.disable(gl.POLYGON_OFFSET_FILL);
          gl.enable(gl.CULL_FACE);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      // ---- Main pass ----
      gl.viewport(0, 0, this.width, this.height);
      gl.clearColor(env.fogColor[0], env.fogColor[1], env.fogColor[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const q = this._mainQ;
      this._collect(scene.renderables, camera.frustum, camera.position, q, false);
      st.visible = q.count;
      if (q.count) {
        this._upload(q);
        this._setFrameUniforms(scene, camera, doShadows);
        this._drawQueue(q, false);
      }

      // ---- Sky ----
      const sk = this.skyShader, u = sk.u;
      sk.use();
      gl.uniformMatrix4fv(u.uInvViewProj, false, camera.invViewProj);
      gl.uniform3fv(u.uCameraPos, camera.position);
      gl.uniform3fv(u.uZenith, env.zenith);
      gl.uniform3fv(u.uHorizon, env.horizon);
      gl.uniform3fv(u.uGround, env.ground);
      gl.uniform3fv(u.uSunDir, env.sunDir);
      gl.uniform3fv(u.uSunColor, env.sunColor);
      gl.uniform3fv(u.uSunGlow, env.sunGlow);
      gl.uniform3fv(u.uMoonDir, env.moonDir);
      gl.uniform1f(u.uNight, env.night);
      gl.uniform1f(u.uExposure, env.exposure);
      gl.depthMask(false);
      gl.bindVertexArray(this._skyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.depthMask(true);
      st.drawCalls++;
    }

    _updateShadowMatrix(lightDir, camera) {
      const R = this.shadows.distance, size = this.shadows.size;
      const p = camera.position, f = camera.forward;
      const fl = Math.hypot(f[0], f[2]) || 1;
      // Center the shadow box a bit ahead of the camera, where the player is looking.
      const cx = p[0] + (f[0] / fl) * R * 0.45, cy = p[1], cz = p[2] + (f[2] / fl) * R * 0.45;
      this._center[0] = -lightDir[0]; this._center[1] = -lightDir[1]; this._center[2] = -lightDir[2];
      mat4.lookAt(this._lightView, this._origin, this._center, this._up);
      const v = this._lightView;
      let lx = v[0] * cx + v[4] * cy + v[8] * cz;
      let ly = v[1] * cx + v[5] * cy + v[9] * cz;
      const lz = v[2] * cx + v[6] * cy + v[10] * cz;
      // Snap to whole shadow texels so shadows don't shimmer as the camera moves.
      const texel = (2 * R) / size;
      lx = Math.round(lx / texel) * texel;
      ly = Math.round(ly / texel) * texel;
      const D = R * 3;
      mat4.ortho(this._lightProj, lx - R, lx + R, ly - R, ly + R, -lz - D, -lz + D);
      mat4.multiply(this._lightVP, this._lightProj, this._lightView);
      mat4.multiply(this._shadowMatrix, BIAS, this._lightVP);
    }

    _collect(list, frustum, camPos, q, shadowPass) {
      q.reset();
      const cx = camPos[0], cy = camPos[1], cz = camPos[2];
      for (let i = 0, n = list.length; i < n; i++) {
        const r = list[i];
        if (!r._worldVisible || (shadowPass && !r.castShadow)) continue;
        const c = r._wc;
        const dx = c[0] - cx, dy = c[1] - cy, dz = c[2] - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        const md = r.maxDistance + r._wr;
        if (d2 > md * md) continue;
        if (!frustum.intersectsSphere(c[0], c[1], c[2], r._wr)) continue;
        let mesh = r.mesh;
        if (r.lods) {
          mesh = null;
          const L = r.lods;
          for (let k = 0; k < L.length; k++) {
            const dd = L[k].distance;
            if (d2 <= dd * dd) { mesh = L[k].mesh; break; }
          }
          if (!mesh) continue;
        }
        if (shadowPass) q.add(mesh.id, mesh, null, r);
        else q.add(r.material.id * 65536 + mesh.id, mesh, r.material, r);
      }
      q.sort();
    }

    _upload(q) {
      const gl = this.gl, total = q.count;
      if (total > this._instCap) {
        while (this._instCap < total) this._instCap *= 2;
        this._instData = new Float32Array(this._instCap * FPI);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this._instData.byteLength, gl.DYNAMIC_DRAW);
      }
      const d = this._instData;
      let o = 0, idx = 0;
      const act = q.active;
      for (let b = 0; b < act.length; b++) {
        const bucket = act[b], items = bucket.items;
        bucket.first = idx;
        for (let i = 0; i < items.length; i++) {
          const it = items[i], w = it.world, t = it.tint;
          d[o] = w[0]; d[o + 1] = w[1]; d[o + 2] = w[2]; d[o + 3] = w[3];
          d[o + 4] = w[4]; d[o + 5] = w[5]; d[o + 6] = w[6]; d[o + 7] = w[7];
          d[o + 8] = w[8]; d[o + 9] = w[9]; d[o + 10] = w[10]; d[o + 11] = w[11];
          d[o + 12] = w[12]; d[o + 13] = w[13]; d[o + 14] = w[14]; d[o + 15] = w[15];
          d[o + 16] = t[0]; d[o + 17] = t[1]; d[o + 18] = t[2]; d[o + 19] = t[3];
          o += FPI;
          idx++;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, o);
    }

    _setFrameUniforms(scene, camera, doShadows) {
      const gl = this.gl, env = scene.env, L = this.litShader, u = L.u;
      L.use();
      gl.uniformMatrix4fv(u.uViewProj, false, camera.viewProj);
      gl.uniformMatrix4fv(u.uShadowMatrix, false, this._shadowMatrix);
      gl.uniform1f(u.uNormalBias, this.shadows.normalBias * (this.shadows.distance / 75));
      gl.uniform3fv(u.uCameraPos, camera.position);
      gl.uniform3fv(u.uLightDir, env.lightDir);
      gl.uniform3fv(u.uLightColor, env.lightColor);
      gl.uniform3fv(u.uSkyAmbient, env.skyAmbient);
      gl.uniform3fv(u.uGroundAmbient, env.groundAmbient);
      gl.uniform3fv(u.uFogColor, env.fogColor);
      gl.uniform1f(u.uFogDensity, env.fogDensity);
      gl.uniform3fv(u.uSunDir, env.sunDir);
      gl.uniform3fv(u.uSunGlow, env.sunGlow);
      gl.uniform1f(u.uExposure, env.exposure);
      gl.uniform1i(u.uShadowsOn, doShadows ? 1 : 0);
      gl.uniform1f(u.uShadowTexel, 1 / this.shadows.size);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this._shadowTex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.whiteTexture.texture);

      // Pick the nearest visible point lights.
      const tmp = this._plTmp, cp = camera.position;
      tmp.length = 0;
      for (const l of scene.lights) {
        if (!l._worldVisible || l.intensity <= 0) continue;
        const w = l.world;
        if (!camera.frustum.intersectsSphere(w[12], w[13], w[14], l.range)) continue;
        const dx = w[12] - cp[0], dy = w[13] - cp[1], dz = w[14] - cp[2];
        l._d2 = dx * dx + dy * dy + dz * dz;
        tmp.push(l);
      }
      if (tmp.length > this.maxPointLights) tmp.sort((a, b) => a._d2 - b._d2);
      const n = Math.min(tmp.length, this.maxPointLights);
      for (let i = 0; i < n; i++) {
        const l = tmp[i], w = l.world;
        this._plPos[i * 4] = w[12]; this._plPos[i * 4 + 1] = w[13]; this._plPos[i * 4 + 2] = w[14]; this._plPos[i * 4 + 3] = l.range;
        this._plCol[i * 4] = l.color[0] * l.intensity; this._plCol[i * 4 + 1] = l.color[1] * l.intensity;
        this._plCol[i * 4 + 2] = l.color[2] * l.intensity; this._plCol[i * 4 + 3] = 1;
      }
      this.stats.lights = n;
      gl.uniform1i(u.uPointCount, n);
      gl.uniform4fv(u.uPointPos, this._plPos);
      gl.uniform4fv(u.uPointColor, this._plCol);
    }

    _applyMaterial(m) {
      const gl = this.gl, u = this.litShader.u;
      gl.uniform3fv(u.uBaseColor, m.color);
      gl.uniform1f(u.uRoughness, m.roughness);
      gl.uniform1f(u.uMetallic, m.metallic);
      gl.uniform3fv(u.uEmissive, m.emissive);
      if (m.map) {
        gl.bindTexture(gl.TEXTURE_2D, m.map.texture); // unit 0 is active
        gl.uniform1i(u.uHasMap, 1);
        gl.uniform2fv(u.uMapScale, m.mapScale);
      } else {
        gl.uniform1i(u.uHasMap, 0);
      }
    }

    _drawQueue(q, depthOnly) {
      const gl = this.gl, st = this.stats, ib = this.instanceBuffer, act = q.active;
      let curMat = null, culling = true;
      for (let b = 0; b < act.length; b++) {
        const bucket = act[b], mesh = bucket.mesh, count = bucket.items.length;
        if (!depthOnly && bucket.material !== curMat) {
          curMat = bucket.material;
          this._applyMaterial(curMat);
          const want = !curMat.doubleSided;
          if (want !== culling) { if (want) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE); culling = want; }
        }
        gl.bindVertexArray(mesh.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, ib);
        const base = bucket.first * STRIDE;
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, STRIDE, base);
        gl.vertexAttribPointer(4, 4, gl.FLOAT, false, STRIDE, base + 16);
        gl.vertexAttribPointer(5, 4, gl.FLOAT, false, STRIDE, base + 32);
        gl.vertexAttribPointer(6, 4, gl.FLOAT, false, STRIDE, base + 48);
        gl.vertexAttribPointer(7, 4, gl.FLOAT, false, STRIDE, base + 64);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.indexCount, mesh.indexType, 0, count);
        st.drawCalls++;
        st.triangles += mesh.triangles * count;
      }
      if (!culling) gl.enable(gl.CULL_FACE);
      gl.bindVertexArray(null);
    }
  }

  GE.Renderer = Renderer;
})();
