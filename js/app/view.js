'use strict';
/*
 * view.js: the 3D viewport. Keeps engine nodes in step with the document,
 * runs the orbit camera, picks parts under a finger, and runs the walk preview.
 */
(function () {
  const PS = window.PS, { V, Q } = PS;
  const GE = window.GE;

  const View = {
    engine: null, nodes: new Map(), meshes: new Map(), selected: new Set(), mode: 'edit',
    orbit: { target: [0, 0.5, 0], dist: 6, yaw: Math.PI - 0.6, pitch: -0.38 }, _goal: null, onFrame: null, light: 'day',
    showFigure: true,

    init(canvas) {
      const low = (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
      this.low = !!low;
      this.engine = new GE.Engine(canvas, { antialias: true, maxPixelRatio: 2, renderScale: low ? 0.6 : 0.8, shadows: !low, shadowMapSize: 2048, maxPointLights: 4, adaptiveResolution: true });
      this.engine.input.pointerLockEnabled = false;
      this.renderer = this.engine.renderer; this.scene = this.engine.scene; this.camera = this.engine.camera;
      this.renderer.shadows.distance = 18;
      this.camera.fov = 50 * GE.DEG;
      this._buildWorkshop();
      this.setLight('day');
      this.engine.onUpdate = (dt) => this._update(dt);
      PS.Doc.on((k) => { if (k === 'parts' || k === 'load') this.sync(); this.wake(); });
      // Only redraw while something is happening; an idle editor costs no GPU time.
      ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup', 'resize'].forEach((n) => window.addEventListener(n, () => this.wake(), { passive: true, capture: true }));
      this.engine.start();
    },

    _buildWorkshop() {
      const r = this.renderer, S = this.scene;
      const grid = r.createTexture(PS.Textures.gridCanvas());
      const floorMat = new GE.Material({ color: 0x8a8c8e, roughness: 0.95, map: grid, mapScale: [80, 80] });
      const floor = new GE.MeshNode(r.createMesh(GE.Geometry.plane(80, 80)), floorMat, 'floor');
      floor.static = true; floor.castShadow = false; floor.setPosition(0, -0.002, 0); S.add(floor);
      const mk = (shape, size, pos, color, rot, glow) => {
        const m = new GE.MeshNode(r.createMesh(PS.Shapes.build(shape, size)), new GE.Material({ color, roughness: 0.6, emissive: glow ? color : 0, emissiveIntensity: 0.6 }), 'marker');
        m.static = true; m.castShadow = false; m.setPosition(...pos); if (rot) m.rotation.set(rot); m.markDirty(); S.add(m); return m;
      };
      this.markers = [
        mk('box', [0.5, 0.004, 0.02], [0.25, 0.001, 0], 0xd04a3a, null, true),
        mk('box', [0.02, 0.004, 0.5], [0, 0.001, 0.25], 0x3a6ad0, null, true),
        mk('box', [0.025, 0.004, 0.45], [0, 0.001, -0.42], 0xe0e0d8, null, true),
        mk('pyramid', [0.16, 0.004, 0.16], [0, 0.001, -0.7], 0xe0e0d8, Q.axisAngle([0, 1, 0], 45), true),
      ];
      // A 1.8 m person for scale.
      const fig = new GE.Node('figure'); fig.static = true; S.add(fig);
      const body = new GE.Material({ color: 0x5d6670, roughness: 0.9 });
      const add = (shape, size, pos) => { const m = new GE.MeshNode(r.createMesh(PS.Shapes.build(shape, size)), body, 'fig'); m.static = true; m.setPosition(...pos); fig.add(m); return m; };
      add('bevel', [0.42, 0.62, 0.24], [0, 1.18, 0]); add('sphere', [0.22, 0.26, 0.24], [0, 1.67, 0]);
      add('bevel', [0.17, 0.86, 0.18], [-0.11, 0.43, 0]); add('bevel', [0.17, 0.86, 0.18], [0.11, 0.43, 0]);
      add('bevel', [0.12, 0.64, 0.13], [-0.29, 1.12, 0]); add('bevel', [0.12, 0.64, 0.13], [0.29, 1.12, 0]);
      this.figure = fig;
      // Walk-preview avatar (third person).
      const av = new GE.Node('avatar'); av.static = true; S.add(av); av.visible = false;
      const shirt = new GE.Material({ color: 0x4a5a3a, roughness: 0.9 }), jeans = new GE.Material({ color: 0x2e4157, roughness: 0.9 }), skin = new GE.Material({ color: 0xc69a78, roughness: 0.85 });
      const ap = (shape, size, pos, mat) => { const m = new GE.MeshNode(r.createMesh(PS.Shapes.build(shape, size)), mat, 'avatar'); m.static = true; m.setPosition(...pos); av.add(m); return m; };
      this.avatarParts = {
        torso: ap('bevel', [0.44, 0.6, 0.26], [0, 1.2, 0], shirt), head: ap('sphere', [0.22, 0.26, 0.24], [0, 1.66, 0], skin),
        legL: ap('bevel', [0.17, 0.88, 0.18], [-0.11, 0.44, 0], jeans), legR: ap('bevel', [0.17, 0.88, 0.18], [0.11, 0.44, 0], jeans),
        armL: ap('bevel', [0.12, 0.62, 0.13], [-0.3, 1.14, 0], shirt), armR: ap('bevel', [0.12, 0.62, 0.13], [0.3, 1.14, 0], shirt),
      };
      this.avatar = av;
    },

    setLight(name) {
      const S = this.scene;
      this.light = name;
      const L = { day: [15.2, 1.05, 0.0010], overcast: [13, 0.82, 0.0035], dusk: [18.15, 1.25, 0.0030] }[name] || [15.2, 1.05, 0.001];
      S.setTimeOfDay(L[0]); S.env.exposure = L[1]; S.env.fogDensity = L[2];
      this.wake && this.wake();
      // Neutral, slightly warm fill so materials read true (the sky alone tints everything blue).
      const a = S.env.skyAmbient, avg = (a[0] + a[1] + a[2]) / 3;
      a[0] = avg * 1.02; a[1] = avg * 0.99; a[2] = avg * 0.93;
      if (name === 'overcast') { S.env.lightColor.forEach((v, i) => { S.env.lightColor[i] = v * 0.35; }); S.env.skyAmbient.forEach((v, i) => { S.env.skyAmbient[i] = v * 1.6; }); }
    },

    /* ---------- document -> engine ---------- */
    meshFor(part) {
      const g = PS.Shapes.build(part.shape, part.size, part.seed);
      let m = this.meshes.get(g.key);
      if (!m) { m = { mesh: this.renderer.createMesh(g), geo: g, used: 0 }; this.meshes.set(g.key, m); }
      m.used = performance.now();
      return m;
    },
    sync() {
      const parts = PS.Doc.parts, seen = new Set();
      for (const p of parts) {
        seen.add(p.id);
        let n = this.nodes.get(p.id);
        const m = this.meshFor(p);
        if (!n) { n = new GE.MeshNode(m.mesh, null, p.name); n.static = true; this.scene.add(n); this.nodes.set(p.id, n); }
        n.mesh = m.mesh; n._geo = m.geo; n.material = PS.Materials.engineMaterial(this.renderer, p);
        n.position.set(p.pos); n.rotation.set(p.rot); n.visible = !p.hidden; n.markDirty();
      }
      for (const [id, n] of this.nodes) if (!seen.has(id)) { this.scene.remove(n); this.nodes.delete(id); this.selected.delete(id); }
      this._tint();
      this._placeFigure();
      clearTimeout(this._sweepT); this._sweepT = setTimeout(() => this._sweep(), 4000);
    },
    _sweep() {
      const used = new Set([...this.nodes.values()].map((n) => n.mesh));
      const now = performance.now();
      for (const [k, m] of this.meshes) if (!used.has(m.mesh) && now - m.used > 3000) { m.mesh.dispose(); this.meshes.delete(k); }
    },
    setSelection(ids) { this.selected = new Set(ids); this._tint(); },
    _tint() {
      const walk = this.mode === 'walk';
      for (const [id, n] of this.nodes) { const s = !walk && this.selected.has(id); n.tint[0] = s ? 1.12 : 1; n.tint[1] = s ? 1.22 : 1; n.tint[2] = s ? 1.5 : 1; }
    },
    _placeFigure() {
      const vis = PS.Doc.parts.filter((p) => !p.hidden), b = PS.Parts.bounds(vis);
      const x = vis.length ? Math.min(-0.9, b.min[0] - 0.7) : -1.2;
      this.figure.setPosition(x, 0, vis.length ? b.center[2] : 0);
      this.figure.visible = this.showFigure && this.mode === 'edit';
      // Keep the FRONT arrow just in front of the prop instead of underneath it.
      this.frontZ = Math.min(0, vis.length ? b.min[2] - 0.15 : 0);
      this.markers[2].setPosition(0, 0.001, this.frontZ - 0.42); this.markers[3].setPosition(0, 0.001, this.frontZ - 0.7);
    },

    /* ---------- camera ---------- */
    applyOrbit() {
      const o = this.orbit, c = this.camera, cp = Math.cos(o.pitch);
      const f = [-Math.sin(o.yaw) * cp, Math.sin(o.pitch), -Math.cos(o.yaw) * cp];
      c.yaw = o.yaw; c.pitch = o.pitch;
      c.position[0] = o.target[0] - f[0] * o.dist; c.position[1] = o.target[1] - f[1] * o.dist; c.position[2] = o.target[2] - f[2] * o.dist;
      c.near = PS.clamp(o.dist * 0.01, 0.01, 0.2); c.far = 500;
    },
    orbitBy(dx, dy) { const o = this.orbit; o.yaw -= dx * 0.0065; o.pitch = PS.clamp(o.pitch - dy * 0.0055, -1.5, 1.2); this._goal = null; },
    zoomBy(f) { this.orbit.dist = PS.clamp(this.orbit.dist * f, 0.15, 150); this._goal = null; },
    panBy(dx, dy) {
      const c = this.camera, o = this.orbit, h = this.canvasRect().height || 1;
      const k = (2 * o.dist * Math.tan(c.fov / 2)) / h;
      const right = [Math.cos(o.yaw), 0, -Math.sin(o.yaw)], up = V.cross(right, c.forward).map((v) => -v);
      o.target = V.add(o.target, V.add(V.mul(right, -dx * k), V.mul(up, dy * k)));
      this._goal = null;
    },
    /** Smoothly frame a box (or the whole prop). */
    frame(parts, instant) {
      const list = (parts && parts.length ? parts : PS.Doc.parts).filter((p) => !p.hidden);
      const b = list.length ? PS.Parts.bounds(list) : { center: [0, 0.5, 0], size: [2, 1, 2] };
      const r = Math.max(0.15, V.len(b.size) / 2);
      const dist = PS.clamp((r / Math.sin(this.camera.fov / 2)) * 1.08, 0.25, 140);
      this._goal = { target: b.center.slice(), dist };
      if (instant) { this.orbit.target = b.center.slice(); this.orbit.dist = dist; this._goal = null; }
    },
    canvasRect() { return this.engine.canvas.getBoundingClientRect(); },

    /* ---------- projection and picking ---------- */
    updateCamera() {
      const r = this.canvasRect();
      this.camera.aspect = (r.width || 1) / (r.height || 1);
      this.camera.updateMatrices();
    },
    project(p) {
      const m = this.camera.viewProj, r = this.canvasRect();
      const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      if (w <= 1e-5) return null;
      return { x: (x / w * 0.5 + 0.5) * r.width, y: (1 - (y / w * 0.5 + 0.5)) * r.height, depth: w };
    },
    ray(cx, cy) {
      const r = this.canvasRect(), nx = ((cx - r.left) / r.width) * 2 - 1, ny = 1 - ((cy - r.top) / r.height) * 2, m = this.camera.invViewProj;
      const un = (z) => { const x = m[0] * nx + m[4] * ny + m[8] * z + m[12], y = m[1] * nx + m[5] * ny + m[9] * z + m[13], zz = m[2] * nx + m[6] * ny + m[10] * z + m[14], w = m[3] * nx + m[7] * ny + m[11] * z + m[15]; return [x / w, y / w, zz / w]; };
      const a = un(-1), b = un(1);
      return { o: a, d: V.norm(V.sub(b, a)) };
    },
    /** Nearest part under a screen point: {part, t, point, normal} or null. */
    pick(cx, cy, opts = {}) {
      const { o, d } = this.ray(cx, cy);
      return this.pickRay(o, d, opts);
    },
    pickRay(o, d, opts = {}) {
      let best = null;
      for (const p of PS.Doc.parts) {
        if (p.hidden || (opts.exclude && opts.exclude.has(p.id)) || (opts.skipLocked && p.locked)) continue;
        const inv = Q.conj(p.rot), lo = Q.rotate(inv, V.sub(o, p.pos)), ld = Q.rotate(inv, d), h = p.size.map((v) => v / 2 + 0.002);
        const tb = PS.rayBox(lo, ld, h.map((v) => -v), h);
        if (tb < 0 || (best && tb > best.t)) continue;
        const g = PS.Shapes.build(p.shape, p.size, p.seed), P = g.positions, I = g.indices;
        for (let k = 0; k < I.length; k += 3) {
          const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
          const A = [P[a], P[a + 1], P[a + 2]], B = [P[b], P[b + 1], P[b + 2]], C = [P[c], P[c + 1], P[c + 2]];
          const t = PS.rayTri(lo, ld, A, B, C);
          if (t > 0 && (!best || t < best.t)) {
            let n = V.norm(V.cross(V.sub(B, A), V.sub(C, A)));
            if (V.dot(n, ld) > 0) n = V.mul(n, -1);
            best = { part: p, t, point: V.add(o, V.mul(d, t)), normal: Q.rotate(p.rot, n) };
          }
        }
      }
      return best;
    },
    groundHit(cx, cy, y = 0) {
      const { o, d } = this.ray(cx, cy);
      if (Math.abs(d[1]) < 1e-6) return null;
      const t = (y - o[1]) / d[1];
      return t > 0 ? V.add(o, V.mul(d, t)) : null;
    },

    /* ---------- walk preview ---------- */
    walk: null,
    startWalk(third) {
      const b = PS.Parts.bounds(PS.Doc.parts.filter((p) => !p.hidden));
      const start = PS.Doc.parts.length ? [b.center[0], 0, b.min[2] - 2.5] : [0, 0, -4];
      this.walk = { pos: start, vy: 0, yaw: Math.PI, pitch: -0.1, third: !!third, move: [0, 0], look: [0, 0], jump: false, phase: 0, keys: new Set() };
      this.walk.boxes = PS.Doc.parts.filter((p) => !p.hidden).map((p) => PS.Parts.bounds([p]));
      this.mode = 'walk'; this._tint(); this._placeFigure();
      this.avatar.visible = !!third;
    },
    stopWalk() { this.mode = 'edit'; this.walk = null; this.avatar.visible = false; this._tint(); this._placeFigure(); },
    _walkStep(dt) {
      const w = this.walk, k = w.keys;
      let f = w.move[1] + (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      let s = w.move[0] + (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
      const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
      const run = k.has('ShiftLeft') || k.has('ShiftRight') ? 1.8 : 1, sp = 4.2 * run * dt;
      const sy = Math.sin(w.yaw), cy = Math.cos(w.yaw), p = w.pos;
      p[0] += (-sy * f + cy * s) * sp; p[2] += (-cy * f - sy * s) * sp;
      const R = 0.28, feet = p[1], head = feet + 1.75;
      let ground = 0;
      for (const b of w.boxes) {
        const inside = p[0] > b.min[0] - R && p[0] < b.max[0] + R && p[2] > b.min[2] - R && p[2] < b.max[2] + R;
        if (!inside) continue;
        if (b.max[1] <= feet + 0.42) { ground = Math.max(ground, b.max[1]); continue; }
        if (b.min[1] >= head) continue;
        // push out along the shallowest side
        const dx1 = b.max[0] + R - p[0], dx2 = p[0] - (b.min[0] - R), dz1 = b.max[2] + R - p[2], dz2 = p[2] - (b.min[2] - R);
        const m = Math.min(dx1, dx2, dz1, dz2);
        if (m === dx1) p[0] += dx1; else if (m === dx2) p[0] -= dx2; else if (m === dz1) p[2] += dz1; else p[2] -= dz2;
      }
      if ((w.jump || k.has('Space')) && p[1] <= ground + 0.001) w.vy = 5.2;
      w.jump = false;
      w.vy -= 16 * dt; p[1] += w.vy * dt;
      if (p[1] <= ground) { p[1] = ground; w.vy = 0; }
      const moving = l > 0.05;
      w.phase = moving ? w.phase + dt * 9 * run : w.phase * 0.85;
      const sw = Math.sin(w.phase) * 0.5 * (moving ? 1 : 0), A = this.avatarParts;
      A.legL.rotation.set(Q.axisAngle([1, 0, 0], sw * 50)); A.legR.rotation.set(Q.axisAngle([1, 0, 0], -sw * 50));
      A.armL.rotation.set(Q.axisAngle([1, 0, 0], -sw * 40)); A.armR.rotation.set(Q.axisAngle([1, 0, 0], sw * 40));
      Object.values(A).forEach((n) => n.markDirty());
      this.avatar.setPosition(p[0], p[1], p[2]); this.avatar.rotation.set(Q.axisAngle([0, 1, 0], (w.yaw * 180) / Math.PI)); this.avatar.markDirty();
      const c = this.camera; c.yaw = w.yaw; c.pitch = w.pitch; c.near = 0.05;
      if (w.third) {
        const cp = Math.cos(w.pitch), fw = [-Math.sin(w.yaw) * cp, Math.sin(w.pitch), -Math.cos(w.yaw) * cp];
        const eye = [p[0], p[1] + 1.55, p[2]], d = 3.2;
        c.position[0] = eye[0] - fw[0] * d + Math.cos(w.yaw) * 0.45; c.position[1] = Math.max(0.2, eye[1] - fw[1] * d + 0.25); c.position[2] = eye[2] - fw[2] * d - Math.sin(w.yaw) * 0.45;
      } else { c.position[0] = p[0]; c.position[1] = p[1] + 1.62; c.position[2] = p[2]; }
    },
    lookBy(dx, dy) { if (!this.walk) return; this.walk.yaw -= dx * 0.005; this.walk.pitch = PS.clamp(this.walk.pitch - dy * 0.004, -1.3, 1.2); },

    wake() { this._awake = performance.now(); },
    _update(dt) {
      if (this.mode === 'walk' && this.walk) this._walkStep(dt);
      else {
        if (this._goal) {
          const g = this._goal, o = this.orbit, k = 1 - Math.pow(0.0005, dt);
          o.target = V.lerp(o.target, g.target, k); o.dist += (g.dist - o.dist) * k;
          if (V.len(V.sub(o.target, g.target)) < 0.001 && Math.abs(o.dist - g.dist) < 0.001) this._goal = null;
        }
        this.applyOrbit();
      }
      this.updateCamera();
      const r = this.canvasRect();
      if (r.width !== this._lw || r.height !== this._lh) { this._lw = r.width; this._lh = r.height; this.wake(); }
      const busy = this.mode === 'walk' || this._goal || performance.now() - (this._awake || 0) < 700 || this.engine.renderer.width === 0;
      if (busy && this.onFrame) this.onFrame(dt);
      return !!busy;
    },
  };
  PS.View = View;
})();
