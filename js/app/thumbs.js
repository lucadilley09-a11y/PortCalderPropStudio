'use strict';
/*
 * thumbs.js: renders small preview pictures of shapes, parts, templates and
 * materials with a second, hidden renderer, so the library shows real 3D
 * thumbnails instead of icons.
 */
(function () {
  const PS = window.PS, GE = window.GE;
  const T = {
    r: null, cache: new Map(), queue: [], busy: false,
    _init() {
      if (this.r || this.failed) return !!this.r;
      try {
        const c = document.createElement('canvas'); c.width = c.height = 160;
        c.style.cssText = 'position:fixed;left:-400px;top:0;width:160px;height:160px;pointer-events:none;opacity:0';
        document.body.appendChild(c);
        this.r = new GE.Renderer(c, { antialias: true, preserveDrawingBuffer: true, shadows: false, maxPixelRatio: 1, renderScale: 1, maxPointLights: 1 });
        this.scene = new GE.Scene(); this.cam = new GE.Camera(); this.canvas = c;
        const S = this.scene; S.setTimeOfDay(14.5); S.env.fogDensity = 0; S.env.exposure = 1.15;
        const bg = GE.color(0x2a2d31);
        ['zenith', 'horizon', 'ground', 'sunGlow', 'fogColor'].forEach((k) => S.env[k].set(bg)); S.env.sunColor.set([0, 0, 0]);
        this.meshes = new Map();
      } catch (_) { this.failed = true; }
      return !!this.r;
    },
    /** Calls back with a data URL (or null). Results are cached by key. */
    get(key, partsFn, cb) {
      if (this.cache.has(key)) { cb(this.cache.get(key)); return; }
      this.queue.push({ key, partsFn, cb }); this._pump();
    },
    _pump() {
      if (this.busy || !this.queue.length) return;
      this.busy = true;
      setTimeout(() => {
        const job = this.queue.shift();
        let url = null;
        try { url = this._render(job.partsFn()); } catch (e) { console.warn('thumbnail failed', e); }
        this.cache.set(job.key, url); job.cb(url); this.busy = false; this._pump();
      }, 0);
    },
    _render(parts) {
      if (!this._init()) return null;
      const S = this.scene;
      for (const n of S.children.slice()) S.remove(n);
      for (const p of parts) {
        const g = PS.Shapes.build(p.shape, p.size, p.seed);
        let m = this.meshes.get(g.key); if (!m) { m = this.r.createMesh(g); this.meshes.set(g.key, m); }
        const n = new GE.MeshNode(m, PS.Materials.engineMaterial(this.r, p)); n.position.set(p.pos); n.rotation.set(p.rot); n.markDirty(); S.add(n);
      }
      const b = PS.Parts.bounds(parts), c = this.cam, rad = Math.max(0.01, PS.V.len(b.size) / 2);
      c.fov = 30 * GE.DEG; c.yaw = Math.PI - 0.62; c.pitch = -0.42; c.near = rad * 0.05; c.far = rad * 50;
      const cp = Math.cos(c.pitch), f = [-Math.sin(c.yaw) * cp, Math.sin(c.pitch), -Math.cos(c.yaw) * cp], d = (rad / Math.sin(c.fov / 2)) * 1.02;
      c.position.set([b.center[0] - f[0] * d, b.center[1] - f[1] * d, b.center[2] - f[2] * d]);
      this.r.render(S, c);
      return this.canvas.toDataURL('image/png');
    },
  };
  PS.Thumbs = T;
})();
