'use strict';
/*
 * textures.js: procedural, seamless material textures (no image files).
 * Each texture covers 1 m x 1 m and multiplies the part's colour, so it is
 * mostly near-white detail: grain, chips, stains, mortar lines, dirt.
 * `wear` (0 clean, 1 worn, 2 grimy) layers dirt, drips and scuffs on top.
 */
(function () {
  const PS = window.PS;
  const N = 256;

  function hash(x, y, seed) {
    let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function vnoise(x, y, period, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const p = (a) => ((a % period) + period) % period;
    const a = hash(p(xi), p(yi), seed), b = hash(p(xi + 1), p(yi), seed), c = hash(p(xi), p(yi + 1), seed), d = hash(p(xi + 1), p(yi + 1), seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  // Anisotropic noise needs separate periods per axis.
  function vnoise2(x, y, px, py, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const wx = (a) => ((a % px) + px) % px, wy = (a) => ((a % py) + py) % py;
    const a = hash(wx(xi), wy(yi), seed), b = hash(wx(xi + 1), wy(yi), seed), c = hash(wx(xi), wy(yi + 1), seed), d = hash(wx(xi + 1), wy(yi + 1), seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm2(px, py, fx, fy, oct, seed) {
    let sum = 0, amp = 0.5, norm = 0;
    for (let o = 0; o < oct; o++) { const ax = fx << o, ay = fy << o; sum += amp * vnoise2((px / N) * ax, (py / N) * ay, ax, ay, seed + o * 31); norm += amp; amp *= 0.5; }
    return sum / norm;
  }
  const n2 = (x, y, f, oct, seed) => fbm2(x, y, f, f, oct, seed);
  const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ss = (a, b, x) => { const t = c01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const grey = (v) => [v, v, v];

  // Each recipe returns [r, g, b] 0..1 for pixel (x, y). y grows downward (= down in the world).
  const R = {
    plain: () => grey(1),
    plastic: (x, y) => grey(0.93 + 0.07 * n2(x, y, 8, 4, 1)),
    rubber: (x, y) => grey(0.86 + 0.14 * n2(x, y, 16, 3, 15)),
    glass: (x, y) => grey(0.9 + 0.1 * n2(x, y, 4, 3, 18)),
    wood(x, y) {
      // vertical boards 0.125 m wide, grain running down the board
      const bw = N / 8, b = Math.floor(x / bw), fx = (x % bw) / bw;
      const seam = fx < 0.035 || fx > 0.965;
      const warp = fbm2(x, y, 4, 2, 3, 9 + b) * 5;
      const grain = 0.5 + 0.5 * Math.sin((fx * 9 + warp + hash(b, 1, 2) * 6) * Math.PI);
      const streak = fbm2(x, y, 32, 2, 3, 40 + b);
      const tone = 0.74 + 0.16 * hash(b, 0, 11) + 0.07 * grain - 0.08 * streak;
      const knot = ss(0.92, 0.97, n2(x, y, 6, 2, 70 + b)) * 0.35;
      const v = seam ? tone * 0.42 : tone - knot;
      return [v, v * 0.94, v * 0.86];
    },
    plywood(x, y) {
      const swirl = fbm2(x, y, 3, 6, 4, 21), band = 0.5 + 0.5 * Math.sin((y / N) * 40 + swirl * 9);
      const v = 0.84 + 0.08 * band + 0.06 * n2(x, y, 12, 3, 22);
      return [v, v * 0.95, v * 0.85];
    },
    painted(x, y) {
      const n = n2(x, y, 6, 5, 2), chip = n2(x, y, 16, 4, 3);
      const c = ss(0.7, 0.73, chip);
      const paint = 0.9 + 0.1 * n, bare = [0.52 + 0.1 * n, 0.42 + 0.08 * n, 0.34 + 0.06 * n];
      return [paint * (1 - c) + bare[0] * c, paint * (1 - c) + bare[1] * c, paint * (1 - c) + bare[2] * c];
    },
    steel(x, y) {
      const streak = fbm2(x, y, 2, 64, 3, 5), smudge = n2(x, y, 3, 4, 6);
      return grey(0.86 + 0.1 * streak - 0.14 * ss(0.55, 0.85, smudge));
    },
    tin(x, y) {
      // galvanised sheet: spangle mottling and rust runs dripping down
      const sp = n2(x, y, 24, 2, 41), run = fbm2(x, y, 48, 3, 3, 42), patch = n2(x, y, 3, 4, 43);
      const rust = ss(0.62, 0.8, run * 0.6 + patch * 0.6) * 0.8;
      const v = 0.82 + 0.12 * sp;
      return [v * (1 - rust) + 0.6 * rust, v * (1 - rust) + 0.33 * rust, v * (1 - rust) + 0.18 * rust];
    },
    rusty(x, y) {
      const n = n2(x, y, 5, 6, 7), fine = n2(x, y, 32, 3, 8);
      const rust = ss(0.42, 0.62, n * 0.85 + fine * 0.3), base = 0.72 + 0.14 * fine;
      return [base * (1 - rust) + (0.62 + 0.15 * fine) * rust, base * (1 - rust) + (0.32 + 0.08 * fine) * rust, base * (1 - rust) + (0.18 + 0.05 * fine) * rust];
    },
    concrete(x, y) {
      const n = n2(x, y, 6, 6, 12), pit = hash(x, y, 13) > 0.985 ? 0.62 : 1;
      const stain = 1 - 0.2 * ss(0.55, 0.8, n2(x, y, 2, 4, 14));
      const v = (0.8 + 0.16 * n) * pit * stain;
      return [v, v, v * 0.97];
    },
    block(x, y) {
      // cinder blocks 0.4 x 0.2 m (whole numbers per 1 m tile: 2.5 does not tile, so 0.5 x 0.25 m)
      const bw = N / 2, bh = N / 4, row = Math.floor(y / bh), ox = row % 2 ? bw / 2 : 0;
      const fx = ((x + ox) % bw) / bw, fy = (y % bh) / bh, mortar = fx < 0.02 || fx > 0.98 || fy < 0.04 || fy > 0.96;
      const c = R.concrete(x, y);
      const k = mortar ? 0.7 : 0.95 + 0.06 * hash(Math.floor((x + ox) / bw), row, 51);
      return c.map((v) => v * k);
    },
    brick(x, y) {
      // 0.25 x 0.0625 m courses (16 per metre), stretcher bond
      const bw = N / 4, bh = N / 16, row = Math.floor(y / bh), ox = row % 2 ? bw / 2 : 0;
      const bi = Math.floor((x + ox) / bw), fx = ((x + ox) % bw) / bw, fy = (y % bh) / bh;
      const mortar = fx < 0.04 || fx > 0.96 || fy < 0.12 || fy > 0.88;
      if (mortar) { const m = 1.35 + 0.1 * n2(x, y, 16, 2, 52); return [m, m * 0.98, m * 0.92]; }
      const t = 0.82 + 0.18 * hash(bi, row, 53) + 0.08 * n2(x, y, 24, 2, 54);
      return [t, t * 0.95, t * 0.92];
    },
    fabric(x, y) {
      const wv = ((x >> 1) + (y >> 1)) % 2 ? 0.94 : 1, n = n2(x, y, 8, 4, 61);
      return grey(wv * (0.86 + 0.12 * n));
    },
    soil(x, y) {
      const n = n2(x, y, 8, 5, 71), stones = hash(x >> 2, y >> 2, 72) > 0.96 ? 1.35 : 1;
      const v = (0.7 + 0.3 * n) * stones;
      return [v, v * 0.95, v * 0.88];
    },
    glow: () => grey(1),
  };

  function wearLayer(x, y, wear, rgb) {
    if (!wear) return rgb;
    const k = wear === 1 ? 0.55 : 1;
    const blot = ss(0.5, 0.82, n2(x, y, 3, 5, 91));
    const drip = ss(0.55, 0.85, fbm2(x, y, 40, 2, 3, 92)) * ss(0.35, 0.7, n2(x, y, 2, 3, 93));
    const scuff = hash(x >> 1, y >> 1, 94) > 0.993 ? 0.25 : 0;
    const grime = c01((blot * 0.34 + drip * 0.4) * k);
    const dirt = [0.42, 0.37, 0.3]; // brown-grey dirt
    const r = rgb.map((v, i) => v * (1 - grime) + v * dirt[i] * grime);
    return r.map((v) => v + scuff * k);
  }

  const cache = new Map();
  /** Returns a 256x256 canvas for (kind, wear), cached. */
  function canvas(kind, wear = 0) {
    const key = kind + ':' + wear;
    if (cache.has(key)) return cache.get(key);
    const recipe = R[kind] || R.plain, c = document.createElement('canvas');
    c.width = c.height = N;
    const ctx = c.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const rgb = wearLayer(x, y, kind === 'glow' ? 0 : wear, recipe(x, y)), o = (y * N + x) * 4;
      d[o] = c01(rgb[0]) * 255; d[o + 1] = c01(rgb[1]) * 255; d[o + 2] = c01(rgb[2]) * 255; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    cache.set(key, c);
    return c;
  }
  /** True when (kind, wear) needs an image at all. */
  const needed = (kind, wear) => !!wear || (kind && kind !== 'plain' && kind !== 'glow');

  // Grid texture for the workshop floor: 1 m lines and faint 25 cm lines.
  function gridCanvas() {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#7d7f80'; g.fillRect(0, 0, 512, 512);
    g.fillStyle = 'rgba(255,255,255,.10)';
    for (let i = 1; i < 4; i++) { g.fillRect(i * 128 - 1, 0, 2, 512); g.fillRect(0, i * 128 - 1, 512, 2); }
    g.fillStyle = 'rgba(255,255,255,.32)'; g.fillRect(0, 0, 3, 512); g.fillRect(0, 0, 512, 3);
    return c;
  }

  PS.Textures = { canvas, needed, gridCanvas, KINDS: Object.keys(R) };
})();
