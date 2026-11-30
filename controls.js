'use strict';
/*
 * controls.js: first-person camera controller with two modes.
 *  - 'fly':  free camera (WASD, Space up, C / Ctrl down, Shift fast, wheel = speed)
 *  - 'walk': gravity, jumping, terrain following, circle colliders
 */
(function () {
  const GE = window.GE;

  class CameraController {
    /**
     * opts: { mode, heightAt(x, z) -> y, colliders: SpatialHash of {x, z, r, top},
     *         minGround: lowest walkable height (e.g. just under water) }
     */
    constructor(camera, input, opts = {}) {
      this.camera = camera;
      this.input = input;
      this.mode = opts.mode || 'fly';
      this.heightAt = opts.heightAt || null;
      this.colliders = opts.colliders || null;
      this.minGround = opts.minGround !== undefined ? opts.minGround : -Infinity;
      this.flySpeed = 18;
      this.walkSpeed = 5.5;
      this.runMultiplier = 1.9;
      this.sensitivity = 0.0022;
      this.eyeHeight = 1.7;
      this.radius = 0.4;
      this.gravity = 24;
      this.jumpSpeed = 8.5;
      this.velocity = new Float32Array(3);
      this.onGround = false;
      this._mouse = {};
      this._near = [];
    }
    setMode(mode) {
      this.mode = mode;
      this.velocity.fill(0);
      this.onGround = false;
    }
    toggleMode() { this.setMode(this.mode === 'fly' ? 'walk' : 'fly'); return this.mode; }

    update(dt) {
      const c = this.camera, inp = this.input, m = inp.consumeMouse(this._mouse);
      if (inp.locked) {
        c.yaw -= m.dx * this.sensitivity;
        c.pitch -= m.dy * this.sensitivity;
      }
      const look = 1.8 * dt;
      if (inp.isDown('ArrowLeft')) c.yaw += look;
      if (inp.isDown('ArrowRight')) c.yaw -= look;
      if (inp.isDown('ArrowUp')) c.pitch += look;
      if (inp.isDown('ArrowDown')) c.pitch -= look;
      c.pitch = GE.clamp(c.pitch, -1.55, 1.55);
      if (m.wheel) this.flySpeed = GE.clamp(this.flySpeed * Math.pow(1.0015, -m.wheel), 2, 300);

      let f = 0, r = 0;
      if (inp.isDown('KeyW')) f += 1;
      if (inp.isDown('KeyS')) f -= 1;
      if (inp.isDown('KeyD')) r += 1;
      if (inp.isDown('KeyA')) r -= 1;
      const fast = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight');
      const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
      const p = c.position;

      if (this.mode === 'fly') {
        let u = 0;
        if (inp.isDown('Space') || inp.isDown('KeyE')) u += 1;
        if (inp.isDown('KeyC') || inp.isDown('ControlLeft') || inp.isDown('KeyQ')) u -= 1;
        const fw = c.forward;
        let mx = fw[0] * f + cy * r, my = fw[1] * f + u, mz = fw[2] * f - sy * r;
        const len = Math.hypot(mx, my, mz);
        if (len > 0) {
          const s = (this.flySpeed * (fast ? 4 : 1) * dt) / len;
          p[0] += mx * s; p[1] += my * s; p[2] += mz * s;
        }
        if (this.heightAt) {
          const g = Math.max(this.heightAt(p[0], p[2]), this.minGround) + 0.6;
          if (p[1] < g) p[1] = g;
        }
        return;
      }

      // ---- Walk mode ----
      const v = this.velocity;
      let tx = -sy * f + cy * r, tz = -cy * f - sy * r;
      const tl = Math.hypot(tx, tz);
      const speed = this.walkSpeed * (fast ? this.runMultiplier : 1);
      if (tl > 0) { tx = (tx / tl) * speed; tz = (tz / tl) * speed; }
      const accel = Math.min(1, dt * (this.onGround ? 12 : 3));
      v[0] += (tx - v[0]) * accel;
      v[2] += (tz - v[2]) * accel;
      if (this.onGround && inp.wasPressed('Space')) { v[1] = this.jumpSpeed; this.onGround = false; }
      v[1] -= this.gravity * dt;

      p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;

      if (this.colliders) {
        const near = this.colliders.query(p[0], p[2], this.radius + 2, this._near);
        const feet = p[1] - this.eyeHeight;
        for (let i = 0; i < near.length; i++) {
          const o = near[i];
          if (o.top !== undefined && feet > o.top) continue;
          const dx = p[0] - o.x, dz = p[2] - o.z, min = o.r + this.radius;
          const d2 = dx * dx + dz * dz;
          if (d2 < min * min && d2 > 1e-8) {
            const d = Math.sqrt(d2), push = (min - d) / d;
            p[0] += dx * push; p[2] += dz * push;
          }
        }
      }

      if (this.heightAt) {
        const ground = Math.max(this.heightAt(p[0], p[2]), this.minGround) + this.eyeHeight;
        const wasOnGround = this.onGround;
        if (p[1] <= ground) {
          p[1] = ground;
          if (v[1] < 0) v[1] = 0;
          this.onGround = true;
        } else if (wasOnGround && v[1] <= 0 && p[1] - ground < 0.5) {
          p[1] = ground; v[1] = 0; this.onGround = true; // stick to slopes going downhill
        } else {
          this.onGround = false;
        }
      }
    }
  }

  GE.CameraController = CameraController;
})();
