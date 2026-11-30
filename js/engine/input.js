'use strict';
/*
 * input.js: keyboard + mouse with pointer lock.
 * Keys use KeyboardEvent.code ('KeyW', 'Space', 'ShiftLeft', ...), so WASD
 * works on any keyboard layout.
 */
(function () {
  const GE = window.GE;

  class Input {
    constructor(canvas) {
      this.canvas = canvas;
      this.keys = new Set();
      this.pressed = new Set();
      this.buttons = new Set();
      this.clicked = new Set();
      this.dx = 0; this.dy = 0; this.wheel = 0;
      this.locked = false;
      this.pointerLockEnabled = true;

      const block = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
      window.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        if (!e.repeat) this.pressed.add(e.code);
        this.keys.add(e.code);
        if (block.has(e.code)) e.preventDefault();
      });
      window.addEventListener('keyup', (e) => this.keys.delete(e.code));
      window.addEventListener('blur', () => { this.keys.clear(); this.buttons.clear(); });

      canvas.addEventListener('mousedown', (e) => {
        this.buttons.add(e.button);
        this.clicked.add(e.button);
        if (this.pointerLockEnabled && !this.locked) this.requestLock();
      });
      window.addEventListener('mouseup', (e) => this.buttons.delete(e.button));
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      window.addEventListener('mousemove', (e) => {
        if (this.locked) { this.dx += e.movementX; this.dy += e.movementY; }
      });
      canvas.addEventListener('wheel', (e) => { this.wheel += e.deltaY; e.preventDefault(); }, { passive: false });
      document.addEventListener('pointerlockchange', () => {
        this.locked = document.pointerLockElement === canvas;
        this.dx = this.dy = 0;
      });
    }
    requestLock() {
      try {
        const r = this.canvas.requestPointerLock();
        if (r && r.catch) r.catch(() => {});
      } catch (_) { /* not available (e.g. inside some iframes) */ }
    }
    exitLock() { if (this.locked) document.exitPointerLock(); }
    isDown(code) { return this.keys.has(code); }
    /** True only on the frame the key went down. */
    wasPressed(code) { return this.pressed.has(code); }
    wasClicked(button = 0) { return this.clicked.has(button); }
    /** Returns and resets mouse movement accumulated since the last call. */
    consumeMouse(out = {}) {
      out.dx = this.dx; out.dy = this.dy; out.wheel = this.wheel;
      this.dx = this.dy = this.wheel = 0;
      return out;
    }
    endFrame() { this.pressed.clear(); this.clicked.clear(); }
  }

  GE.Input = Input;
})();
