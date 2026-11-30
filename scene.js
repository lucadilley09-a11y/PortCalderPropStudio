'use strict';
/*
 * scene.js: scene graph (Node, MeshNode, PointLight, Scene), Material, Camera,
 * and the environment (sun, sky, fog, day/night cycle).
 */
(function () {
  const GE = window.GE;
  const { vec3, quat, mat4, Frustum } = GE;

  let materialId = 0;
  class Material {
    /**
     * opts: { color: 0xRRGGBB, roughness 0..1, metallic 0..1,
     *         emissive: 0xRRGGBB, emissiveIntensity, map: Texture,
     *         mapScale: [u, v], doubleSided }
     */
    constructor(opts = {}) {
      this.id = ++materialId;
      this.color = GE.color(opts.color !== undefined ? opts.color : 0xffffff);
      this.roughness = opts.roughness !== undefined ? opts.roughness : 0.8;
      this.metallic = opts.metallic || 0;
      this.emissive = GE.color(opts.emissive || 0x000000);
      const ei = opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 1;
      vec3.scale(this.emissive, this.emissive, ei);
      this.map = opts.map || null;
      this.mapScale = new Float32Array(opts.mapScale || [1, 1]);
      this.doubleSided = !!opts.doubleSided;
    }
  }

  class Node {
    constructor(name = '') {
      this.name = name;
      this.position = vec3.create();
      this.rotation = quat.create();
      this.scale = vec3.create(1, 1, 1);
      this.local = mat4.create();
      this.world = mat4.create();
      this.parent = null;
      this.children = [];
      this.visible = true;
      /** Static nodes only recompute their matrix when you call markDirty(). */
      this.static = false;
      this._dirty = true;
      this._worldVisible = true;
    }
    setPosition(x, y, z) { vec3.set(this.position, x, y, z); this._dirty = true; return this; }
    setScale(x, y = x, z = x) { vec3.set(this.scale, x, y, z); this._dirty = true; return this; }
    setRotation(x, y, z) { quat.fromEuler(this.rotation, x, y, z); this._dirty = true; return this; }
    markDirty() { this._dirty = true; return this; }

    add(child) {
      if (child.parent) child.parent.remove(child);
      child.parent = this;
      this.children.push(child);
      child._dirty = true;
      const scene = this._scene();
      if (scene) scene._register(child);
      return child;
    }
    remove(child) {
      const i = this.children.indexOf(child);
      if (i < 0) return;
      this.children.splice(i, 1);
      child.parent = null;
      const scene = this._scene();
      if (scene) scene._unregister(child);
    }
    _scene() {
      let n = this;
      while (n.parent) n = n.parent;
      return n.isScene ? n : null;
    }
    traverse(fn) {
      fn(this);
      for (const c of this.children) c.traverse(fn);
    }
    _update(parentChanged, parentVisible) {
      const changed = parentChanged || this._dirty || !this.static;
      if (changed) {
        mat4.fromRTS(this.local, this.rotation, this.position, this.scale);
        if (this.parent && !this.parent.isScene) mat4.multiply(this.world, this.parent.world, this.local);
        else this.world.set(this.local);
        this._dirty = false;
        this._onWorldChanged();
      }
      this._worldVisible = parentVisible && this.visible;
      const ch = this.children;
      for (let i = 0; i < ch.length; i++) ch[i]._update(changed, this._worldVisible);
    }
    _onWorldChanged() {}
  }

  class MeshNode extends Node {
    constructor(mesh, material, name = '') {
      super(name);
      this.isMesh = true;
      this.mesh = mesh;
      this.material = material;
      /** Per-object tint (linear RGBA); multiplies the material color. */
      this.tint = new Float32Array([1, 1, 1, 1]);
      this.castShadow = true;
      /** Beyond this camera distance the object is skipped. */
      this.maxDistance = Infinity;
      /** Optional level-of-detail list, sorted by distance: [{ mesh, distance }]. */
      this.lods = null;
      this._wc = vec3.create(); // world bounding-sphere center
      this._wr = 0;             // world bounding-sphere radius
      this._rIndex = -1;
    }
    setTint(hex) { GE.color(hex, this.tint); return this; }
    _onWorldChanged() {
      vec3.transformMat4(this._wc, this.mesh.center, this.world);
      this._wr = this.mesh.radius * mat4.maxScale(this.world);
    }
  }

  class PointLight extends Node {
    constructor(color = 0xffffff, intensity = 5, range = 12) {
      super('light');
      this.isLight = true;
      this.color = GE.color(color);
      this.intensity = intensity;
      this.range = range;
      this._lIndex = -1;
    }
  }

  class Camera {
    constructor() {
      this.position = vec3.create(0, 2, 5);
      this.yaw = 0;   // radians, 0 looks toward -Z
      this.pitch = 0; // radians, + looks up
      this.fov = 65 * GE.DEG;
      this.near = 0.1;
      this.far = 1600;
      this.aspect = 1;
      this.forward = vec3.create(0, 0, -1);
      this.view = mat4.create();
      this.proj = mat4.create();
      this.viewProj = mat4.create();
      this.invViewProj = mat4.create();
      this.frustum = new Frustum();
      this._target = vec3.create();
      this._up = vec3.create(0, 1, 0);
    }
    lookAt(x, y, z) {
      const dx = x - this.position[0], dy = y - this.position[1], dz = z - this.position[2];
      this.yaw = Math.atan2(-dx, -dz);
      this.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    }
    updateMatrices() {
      const cp = Math.cos(this.pitch);
      vec3.set(this.forward, -Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
      vec3.add(this._target, this.position, this.forward);
      mat4.lookAt(this.view, this.position, this._target, this._up);
      mat4.perspective(this.proj, this.fov, this.aspect, this.near, this.far);
      mat4.multiply(this.viewProj, this.proj, this.view);
      mat4.invert(this.invViewProj, this.viewProj);
      this.frustum.setFromMatrix(this.viewProj);
    }
  }

  const _tmp3 = vec3.create();
  // Palette for the day/night cycle (linear RGB).
  const C = {
    nightZenith: [0.003, 0.005, 0.016], dayZenith: [0.11, 0.28, 0.72],
    nightHorizon: [0.012, 0.018, 0.038], dayHorizon: [0.5, 0.64, 0.82], sunsetHorizon: [0.85, 0.38, 0.15],
    sunset: [1.0, 0.36, 0.1], noon: [1.0, 0.92, 0.8], moon: [0.5, 0.62, 1.0],
    dayGround: [0.22, 0.2, 0.16], nightGround: [0.004, 0.005, 0.009],
  };

  class Scene extends Node {
    constructor() {
      super('scene');
      this.isScene = true;
      this.renderables = [];
      this.lights = [];
      this.env = {
        lightDir: vec3.create(0.4, 0.8, 0.3), lightColor: vec3.create(3, 3, 3), lightIntensity: 3,
        sunDir: vec3.create(0.4, 0.8, 0.3), moonDir: vec3.create(-0.4, -0.8, -0.3),
        sunColor: vec3.create(), sunGlow: vec3.create(),
        zenith: vec3.create(), horizon: vec3.create(), ground: vec3.create(),
        skyAmbient: vec3.create(), groundAmbient: vec3.create(),
        fogColor: vec3.create(), fogDensity: 0.0024, night: 0, exposure: 1.0,
      };
      this.timeOfDay = 12;
      this.setTimeOfDay(12);
    }
    updateWorld() {
      const ch = this.children;
      for (let i = 0; i < ch.length; i++) ch[i]._update(false, true);
    }
    _register(node) {
      node.traverse((n) => {
        if (n.isMesh && n._rIndex < 0) { n._rIndex = this.renderables.length; this.renderables.push(n); }
        if (n.isLight && n._lIndex < 0) { n._lIndex = this.lights.length; this.lights.push(n); }
      });
    }
    _unregister(node) {
      const swapRemove = (arr, n, key) => {
        const i = n[key], last = arr.pop();
        if (last !== n) { arr[i] = last; last[key] = i; }
        n[key] = -1;
      };
      node.traverse((n) => {
        if (n.isMesh && n._rIndex >= 0) swapRemove(this.renderables, n, '_rIndex');
        if (n.isLight && n._lIndex >= 0) swapRemove(this.lights, n, '_lIndex');
      });
    }

    /** Sets sun position, sky colors, ambient and fog for a time in hours (0-24). */
    setTimeOfDay(hours) {
      const e = this.env, S = GE.smoothstep, mix = GE.mix3;
      this.timeOfDay = ((hours % 24) + 24) % 24;
      const a = ((this.timeOfDay - 6) / 12) * Math.PI;
      vec3.normalize(e.sunDir, vec3.set(e.sunDir, Math.cos(a), Math.sin(a), 0.38));
      vec3.scale(e.moonDir, e.sunDir, -1);
      const el = e.sunDir[1];
      const day = S(-0.12, 0.22, el);
      const golden = (1 - S(0.0, 0.32, Math.abs(el + 0.03))) * S(-0.2, -0.02, el + 0.1);

      mix(e.zenith, C.nightZenith, C.dayZenith, day);
      mix(e.horizon, C.nightHorizon, C.dayHorizon, day);
      mix(e.horizon, e.horizon, C.sunsetHorizon, golden * 0.75);
      vec3.scale(e.ground, e.horizon, 0.35);
      mix(e.sunColor, C.sunset, C.noon, S(0.0, 0.45, el));

      const sunI = 3.6 * S(0.0, 0.1, el);
      const moonI = 0.35 * S(0.0, 0.15, -el);
      if (el >= 0) {
        vec3.copy(e.lightDir, e.sunDir);
        vec3.scale(e.lightColor, e.sunColor, sunI);
        e.lightIntensity = sunI;
      } else {
        vec3.copy(e.lightDir, e.moonDir);
        vec3.scale(e.lightColor, C.moon, moonI);
        e.lightIntensity = moonI;
      }
      const sunGlowT = 0.7 * S(-0.12, 0.04, el);
      vec3.lerp(e.sunGlow, e.horizon, vec3.scale(_tmp3, e.sunColor, 1.1), sunGlowT);

      vec3.lerp(e.skyAmbient, e.zenith, e.horizon, 0.35);
      vec3.scale(e.skyAmbient, e.skyAmbient, 1.25);
      mix(e.groundAmbient, C.nightGround, C.dayGround, day);
      vec3.copy(e.fogColor, e.horizon);
      e.night = 1 - S(-0.22, 0.02, el);
      // Keep nights readable instead of pitch black.
      e.skyAmbient[0] += 0.012 * e.night; e.skyAmbient[1] += 0.016 * e.night; e.skyAmbient[2] += 0.03 * e.night;
    }
  }

  GE.Material = Material;
  GE.Node = Node;
  GE.MeshNode = MeshNode;
  GE.PointLight = PointLight;
  GE.Camera = Camera;
  GE.Scene = Scene;
})();
