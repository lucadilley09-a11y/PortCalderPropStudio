'use strict';
/*
 * engine.js: ties everything together — game loop, timing, stats overlay.
 *
 *   const engine = new GE.Engine(canvas, { stats: true });
 *   engine.onUpdate = (dt, time) => { ... per-frame logic ... };
 *   engine.onFixedUpdate = (step) => { ... physics at a steady 60 Hz ... };
 *   engine.start();
 */
(function () {
  const GE = window.GE;

  class Engine {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.renderer = new GE.Renderer(canvas, opts);
      this.input = new GE.Input(canvas);
      this.scene = new GE.Scene();
      this.camera = new GE.Camera();
      this.fixedStep = 1 / 60;
      this.maxFixedSteps = 5;
      this.adaptiveResolution = opts.adaptiveResolution !== false;
      this._resolutionTimer = 0;
      this.time = 0;
      this.timeScale = 1;
      this.onUpdate = null;
      this.onFixedUpdate = null;
      this.running = false;
      this._acc = 0;
      this._last = 0;
      this._frame = this._frame.bind(this);

      this.fps = 0;
      this.cpuMs = 0;
      this._fpsFrames = 0;
      this._fpsTime = 0;
      this._cpuAcc = 0;
      this.statsEl = null;
      if (opts.stats) this.showStats(true);

      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.stop();
        console.error('WebGL context lost — reload the page to continue.');
      });
    }

    showStats(on) {
      if (on && !this.statsEl) {
        this.statsEl = document.createElement('div');
        this.statsEl.className = 'ge-stats';
        document.body.appendChild(this.statsEl);
      } else if (!on && this.statsEl) {
        this.statsEl.remove();
        this.statsEl = null;
      }
    }
    toggleStats() { this.showStats(!this.statsEl); }

    start() {
      if (this.running) return;
      this.running = true;
      this._last = performance.now();
      requestAnimationFrame(this._frame);
    }
    stop() { this.running = false; }

    _frame(now) {
      if (!this.running) return;
      requestAnimationFrame(this._frame);
      const t0 = performance.now();
      let dt = (now - this._last) / 1000;
      this._last = now;
      if (!(dt > 0)) dt = 0;
      if (dt > 0.1) dt = 0.1; // after a tab switch, don't simulate a huge jump
      dt *= this.timeScale;
      this.time += dt;

      if (this.onFixedUpdate) {
        this._acc += dt;
        let steps = 0;
        while (this._acc >= this.fixedStep && steps < this.maxFixedSteps) {
          this.onFixedUpdate(this.fixedStep, this.time);
          this._acc -= this.fixedStep;
          steps++;
        }
        if (steps === this.maxFixedSteps) this._acc = 0;
      }
      const keep = this.onUpdate ? this.onUpdate(dt, this.time) : true;

      // onUpdate may return false to skip drawing an unchanged frame.
      if (keep !== false) this.renderer.render(this.scene, this.camera);
      this.input.endFrame();

      const cpu = performance.now() - t0;
      this._cpuAcc += cpu;
      this._fpsFrames++;
      this._fpsTime += (now - (this._prevNow || now)) / 1000;
      this._prevNow = now;
      if (keep === false) { this._fpsFrames = 0; this._fpsTime = 0; this._cpuAcc = 0; }
      if (this._fpsTime >= 0.5) {
        this.fps = this._fpsFrames / this._fpsTime;
        this.cpuMs = this._cpuAcc / this._fpsFrames;
        this._fpsFrames = 0; this._fpsTime = 0; this._cpuAcc = 0;
        this._drawStats();
        if (this.adaptiveResolution) {
          this._resolutionTimer += 0.5;
          if (this._resolutionTimer >= 1.5) {
            const scale = this.renderer.renderScale;
            if (this.fps < 48 && scale > 0.50) this.renderer.renderScale = Math.max(0.50, +(scale - 0.10).toFixed(2));
            else if (this.fps > 58 && scale < 1) this.renderer.renderScale = Math.min(1, +(scale + 0.05).toFixed(2));
            this._resolutionTimer = 0;
          }
        }
      }
    }

    _drawStats() {
      if (!this.statsEl) return;
      const s = this.renderer.stats, r = this.renderer;
      const k = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n));
      this.statsEl.textContent =
        `${this.fps.toFixed(0)} FPS   ${this.cpuMs.toFixed(2)} ms CPU\n` +
        `draw calls  ${s.drawCalls}\n` +
        `triangles   ${k(s.triangles)}\n` +
        `objects     ${k(s.visible)} / ${k(s.total)} visible\n` +
        `shadow objs ${k(s.shadowCasters)}\n` +
        `lights      ${s.lights}\n` +
        `resolution  ${r.width}x${r.height}`;
    }
  }

  GE.Engine = Engine;
})();
