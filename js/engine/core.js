'use strict';
/*
 * GE — a small, fast WebGL2 3D engine.
 * core.js: namespace, helpers, seeded random numbers and Perlin noise.
 * All engine files are plain scripts (no modules) so the game runs straight
 * from index.html with a double-click, no local server needed.
 */
(function () {
  const GE = (window.GE = window.GE || {});
  GE.VERSION = '1.0.0';
  GE.DEG = Math.PI / 180;

  GE.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  GE.lerp = (a, b, t) => a + (b - a) * t;
  GE.smoothstep = (a, b, x) => {
    const t = GE.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  /** Hex sRGB color (0xRRGGBB) -> linear Float32Array(3). Shaders work in linear space. */
  GE.color = function (hex, out) {
    out = out || new Float32Array(3);
    out[0] = Math.pow(((hex >> 16) & 255) / 255, 2.2);
    out[1] = Math.pow(((hex >> 8) & 255) / 255, 2.2);
    out[2] = Math.pow((hex & 255) / 255, 2.2);
    return out;
  };

  /** Mix two 3-component colors into out. */
  GE.mix3 = function (out, a, b, t) {
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = a[2] + (b[2] - a[2]) * t;
    return out;
  };

  /** Seeded random generator (mulberry32). Returns a function giving [0,1). */
  GE.rng = function (seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /** 2D Perlin noise with fBm helpers. */
  class Noise {
    constructor(seed = 1) {
      const r = GE.rng(seed);
      const p = new Uint8Array(256);
      for (let i = 0; i < 256; i++) p[i] = i;
      for (let i = 255; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        const t = p[i]; p[i] = p[j]; p[j] = t;
      }
      this.perm = new Uint8Array(512);
      for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    }
    static _grad(h, x, y) {
      switch (h & 7) {
        case 0: return x + y;
        case 1: return -x + y;
        case 2: return x - y;
        case 3: return -x - y;
        case 4: return x;
        case 5: return -x;
        case 6: return y;
        default: return -y;
      }
    }
    /** Returns roughly [-1, 1]. */
    noise2(x, y) {
      const p = this.perm;
      let X = Math.floor(x), Y = Math.floor(y);
      const xf = x - X, yf = y - Y;
      X &= 255; Y &= 255;
      const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
      const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
      const aa = p[p[X] + Y], ab = p[p[X] + Y + 1];
      const ba = p[p[X + 1] + Y], bb = p[p[X + 1] + Y + 1];
      const g = Noise._grad;
      const x1 = g(aa, xf, yf) + (g(ba, xf - 1, yf) - g(aa, xf, yf)) * u;
      const x2 = g(ab, xf, yf - 1) + (g(bb, xf - 1, yf - 1) - g(ab, xf, yf - 1)) * u;
      return x1 + (x2 - x1) * v;
    }
    /** Fractal Brownian motion, normalized to roughly [-1, 1]. */
    fbm(x, y, octaves = 5, lacunarity = 2, gain = 0.5) {
      let sum = 0, amp = 1, freq = 1, norm = 0;
      for (let i = 0; i < octaves; i++) {
        sum += amp * this.noise2(x * freq, y * freq);
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return sum / norm;
    }
  }
  GE.Noise = Noise;
})();
