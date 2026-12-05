'use strict';
/*
 * shapes.js: every part shape, generated at its real size in metres.
 * A part's bounding box is exactly its size [w, h, d], centred on its origin.
 * UVs are in metres (1 texture tile = 1 m), so materials keep the same
 * density whatever the part's size, in the editor and in exported .glb files.
 */
(function () {
  const PS = window.PS, { V } = PS;

  function boxUV(x, y, z, nx, ny, nz) {
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    if (ax >= ay && ax >= az) return [nx > 0 ? -z : z, -y];
    if (ay >= az) return [x, ny > 0 ? z : -z];
    return [nz > 0 ? x : -x, -y];
  }

  class Builder {
    constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
    vert(p, n, uv) {
      this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]);
      const t = uv || boxUV(p[0], p[1], p[2], n[0], n[1], n[2]);
      this.u.push(t[0], t[1]);
      return this.p.length / 3 - 1;
    }
    tri(a, b, c) { this.i.push(a, b, c); }
    /** Flat convex polygon. `inside` is any point inside the solid (sets the facing). */
    face(pts, inside) {
      if (pts.length < 3) return;
      const c = pts.reduce((s, p) => V.add(s, p), [0, 0, 0]).map((v) => v / pts.length);
      let n = [0, 0, 0];
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k], b = pts[(k + 1) % pts.length];
        n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
      }
      n = V.norm(n);
      if (V.dot(n, V.sub(c, inside)) < 0) { n = V.mul(n, -1); pts = pts.slice().reverse(); }
      const base = this.p.length / 3;
      pts.forEach((p) => this.vert(p, n));
      for (let k = 1; k < pts.length - 1; k++) this.tri(base, base + k, base + k + 1);
    }
    /** Smooth surface over a (nu+1) x (nv+1) grid; fn(i, j) -> {p, n, uv}. */
    grid(nu, nv, fn) {
      const base = this.p.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const s = fn(i, j); this.vert(s.p, s.n, s.uv); }
      const row = nu + 1;
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = base + j * row + i, b = a + 1, c = a + row + 1, d = a + row;
        this.tri(a, b, c); this.tri(a, c, d);
      }
    }
    /** Ring/disc cap between two closed loops (outer, inner may be a single centre point). */
    done() {
      const P = this.p, N = this.n, I = this.i;
      // Make every triangle face the way its vertex normals point.
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
        const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
        const g = V.cross(e1, e2);
        const vn = [N[a] + N[b] + N[c], N[a + 1] + N[b + 1] + N[c + 1], N[a + 2] + N[b + 2] + N[c + 2]];
        if (V.dot(g, vn) < 0) { const tmp = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = tmp; }
      }
      const geo = {
        positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(this.u),
        indices: P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), colors: null,
      };
      return window.GE.Geometry.computeBounds(geo);
    }
  }

  const segsFor = (r, min = 12, max = 40) => Math.round(PS.clamp(min + r * 40, min, max) / 4) * 4;
  const rng = (seed) => { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  function sortRing(pts) {
    const c = pts.reduce((s, p) => V.add(s, p), [0, 0, 0]).map((v) => v / pts.length);
    let n = V.norm(c); if (V.len(c) < 1e-9) n = [0, 1, 0];
    const t = Math.abs(n[1]) < 0.9 ? V.norm(V.cross(n, [0, 1, 0])) : V.norm(V.cross(n, [1, 0, 0])), b = V.cross(n, t);
    return pts.map((p) => ({ p, a: Math.atan2(V.dot(V.sub(p, c), b), V.dot(V.sub(p, c), t)) })).sort((x, y) => x.a - y.a).map((o) => o.p);
  }

  const G = {};
  G.box = (w, h, d) => {
    const B = new Builder(), x = w / 2, y = h / 2, z = d / 2, O = [0, 0, 0];
    B.face([[x, -y, -z], [x, y, -z], [x, y, z], [x, -y, z]], O); B.face([[-x, -y, -z], [-x, y, -z], [-x, y, z], [-x, -y, z]], O);
    B.face([[-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z]], O); B.face([[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]], O);
    B.face([[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], O); B.face([[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z]], O);
    return B.done();
  };
  G.bevel = (w, h, d) => {
    const hx = w / 2, hy = h / 2, hz = d / 2, b = Math.min(0.025, Math.min(hx, hy, hz) * 0.35);
    if (b < 0.002) return G.box(w, h, d);
    const B = new Builder(), H = [hx, hy, hz], O = [0, 0, 0];
    const pt = (s, axis) => [0, 1, 2].map((k) => s[k] * (k === axis ? H[k] : H[k] - b));
    const signs = []; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) signs.push([sx, sy, sz]);
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) B.face(sortRing(signs.filter((c) => c[a] === s).map((c) => pt(c, a))), O);
    for (let a = 0; a < 3; a++) {
      const o = [0, 1, 2].filter((k) => k !== a);
      for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
        const cs = signs.filter((c) => c[o[0]] === s1 && c[o[1]] === s2);
        B.face(sortRing([pt(cs[0], o[0]), pt(cs[0], o[1]), pt(cs[1], o[0]), pt(cs[1], o[1])]), O);
      }
    }
    for (const c of signs) B.face([pt(c, 0), pt(c, 1), pt(c, 2)], O);
    return B.done();
  };
  G.wedge = (w, h, d) => {
    const B = new Builder(), x = w / 2, y = h / 2, z = d / 2, I = [0, -y / 3, -z / 3];
    const b = [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]], t = [[-x, y, -z], [x, y, -z]];
    B.face(b, I); B.face([b[0], b[1], t[1], t[0]], I); B.face([t[0], t[1], b[2], b[3]], I);
    B.face([b[0], t[0], b[3]], I); B.face([b[1], t[1], b[2]], I);
    return B.done();
  };
  G.corner = (w, h, d) => {
    const B = new Builder(), x = w / 2, y = h / 2, z = d / 2, A = [-x, y, -z], I = [-x / 3, -y / 2, -z / 3];
    const b = [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]];
    B.face(b, I); for (let k = 0; k < 4; k++) B.face([A, b[k], b[(k + 1) % 4]], I);
    return B.done();
  };
  G.pyramid = (w, h, d) => {
    const B = new Builder(), x = w / 2, y = h / 2, z = d / 2, A = [0, y, 0], I = [0, -y / 2, 0];
    const b = [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]];
    B.face(b, I); for (let k = 0; k < 4; k++) B.face([A, b[k], b[(k + 1) % 4]], I);
    return B.done();
  };
  G.hex = (w, h, d) => {
    const B = new Builder(), x = w / 2, y = h / 2, z = d / 2, O = [0, 0, 0], s = Math.sin(Math.PI / 3);
    const ring = (yy) => [0, 1, 2, 3, 4, 5].map((k) => [Math.cos((k * Math.PI) / 3) * x, yy, (Math.sin((k * Math.PI) / 3) / s) * z]);
    const top = ring(y), bot = ring(-y);
    B.face(top, O); B.face(bot, O);
    for (let k = 0; k < 6; k++) B.face([bot[k], bot[(k + 1) % 6], top[(k + 1) % 6], top[k]], O);
    return B.done();
  };
  function lathe(B, x, z, y0, y1, r0, r1, seg, inward) {
    // Elliptical side between heights y0 (radius factor r0) and y1 (r1).
    const slope = (r0 - r1) * Math.max(x, z) / Math.max(1e-6, y1 - y0);
    const circ = Math.PI * (x + z);
    B.grid(seg, 1, (i, j) => {
      const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), r = j ? r1 : r0;
      let n = V.norm([c / Math.max(x, 1e-6) * Math.max(x, z), slope, s / Math.max(z, 1e-6) * Math.max(x, z)]);
      if (inward) n = V.mul(n, -1);
      return { p: [c * x * r, j ? y1 : y0, s * z * r], n, uv: [(i / seg) * circ, -(j ? y1 : y0)] };
    });
  }
  function disc(B, x, z, y, seg, up, inner = 0) {
    const n = [0, up ? 1 : -1, 0];
    if (!inner) {
      const c = B.vert([0, y, 0], n);
      const first = B.p.length / 3;
      for (let i = 0; i <= seg; i++) { const t = (i / seg) * Math.PI * 2; B.vert([Math.cos(t) * x, y, Math.sin(t) * z], n); }
      for (let i = 0; i < seg; i++) B.tri(c, first + i, first + i + 1);
    } else {
      B.grid(seg, 1, (i, j) => { const t = (i / seg) * Math.PI * 2, r = j ? inner : 1; return { p: [Math.cos(t) * x * r, y, Math.sin(t) * z * r], n }; });
    }
  }
  G.cylinder = (w, h, d) => {
    const B = new Builder(), x = w / 2, y = h / 2, z = d / 2, seg = segsFor(Math.max(x, z), 16, 40);
    lathe(B, x, z, -y, y, 1, 1, seg); disc(B, x, z, y, seg, true); disc(B, x, z, -y, seg, false);
    return B.done();
  };
  G.cone = (w, h, d) => {
    const B = new Builder(), x = w / 2, y = h / 2, z = d / 2, seg = segsFor(Math.max(x, z), 16, 40);
    lathe(B, x, z, -y, y, 1, 0.0001, seg); disc(B, x, z, -y, seg, false);
    return B.done();
  };
  G.pipe = (w, h, d) => {
    const B = new Builder(), x = w / 2, y = h / 2, z = d / 2, seg = segsFor(Math.max(x, z), 16, 40);
    const k = 1 - PS.clamp(Math.min(0.04, Math.min(x, z) * 0.22) / Math.min(x, z), 0.08, 0.6);
    lathe(B, x, z, -y, y, 1, 1, seg); lathe(B, x * k, z * k, -y, y, 1, 1, seg, true);
    disc(B, x, z, y, seg, true, k); disc(B, x, z, -y, seg, false, k);
    return B.done();
  };
  G.halfcyl = (w, h, d) => {
    // Arch: flat bottom, rounded top; the curve runs across Z, length along X.
    const B = new Builder(), x = w / 2, y = h / 2, z = d / 2, seg = segsFor(Math.max(y, z), 12, 32), I = [0, -y / 2, 0];
    const prof = []; for (let i = 0; i <= seg; i++) { const t = (i / seg) * Math.PI; prof.push([Math.cos(t) * z, -y + Math.sin(t) * 2 * y]); }
    const arc = Math.PI * (y + z) / 2;
    B.grid(seg, 1, (i, j) => { const t = (i / seg) * Math.PI, [pz, py] = prof[i]; return { p: [j ? x : -x, py, pz], n: V.norm([0, Math.sin(t) / (2 * y), Math.cos(t) / z]), uv: [j ? x : -x, (i / seg) * arc] }; });
    B.face(prof.map(([pz, py]) => [x, py, pz]), I); B.face(prof.map(([pz, py]) => [-x, py, pz]), I);
    B.face([[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]], I);
    return B.done();
  };
  function ellipsoid(B, x, y, z, half) {
    const seg = segsFor(Math.max(x, z), 16, 36), rings = half ? seg / 4 : seg / 2;
    B.grid(seg, rings, (i, j) => {
      const u = (i / seg) * Math.PI * 2, v = half ? (j / rings) * Math.PI / 2 : (j / rings) * Math.PI;
      const sv = Math.sin(v), cv = Math.cos(v), c = Math.cos(u), s = Math.sin(u);
      const yy = half ? -y + cv * 2 * y : cv * y, ry = half ? 2 * y : y;
      return { p: [c * sv * x, yy, s * sv * z], n: V.norm([(c * sv) / x, cv / ry, (s * sv) / z]), uv: [(i / seg) * Math.PI * (x + z), (j / rings) * Math.PI * (half ? ry / 2 : ry)] };
    });
    return seg;
  }
  G.sphere = (w, h, d) => { const B = new Builder(); ellipsoid(B, w / 2, h / 2, d / 2, false); return B.done(); };
  G.dome = (w, h, d) => { const B = new Builder(), seg = ellipsoid(B, w / 2, h / 2, d / 2, true); disc(B, w / 2, d / 2, -h / 2, seg, false); return B.done(); };
  G.torus = (w, h, d) => {
    const B = new Builder(), x = w / 2, z = d / 2, r = Math.min(h / 2, x * 0.95), R = Math.max(x - r, 0.0005), sz = z / x;
    const seg = segsFor(x, 20, 48), tube = 12;
    B.grid(seg, tube, (i, j) => {
      const u = (i / seg) * Math.PI * 2, v = (j / tube) * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v);
      return { p: [(R + r * cv) * cu, r * sv, (R + r * cv) * su * sz], n: V.norm([cv * cu, sv, (cv * su) / sz]), uv: [(i / seg) * Math.PI * 2 * x, (j / tube) * Math.PI * 2 * r] };
    });
    return B.done();
  };
  G.corrugated = (w, h, d) => {
    // Corrugated sheet lying flat; ridges run along Z, 76 mm pitch.
    const B = new Builder(), x = w / 2, y = h / 2, z = d / 2, t = Math.min(0.004, y * 0.4), amp = Math.max(0, y - t / 2);
    const waves = Math.max(1, Math.round(w / 0.076)), seg = waves * 8;
    const fy = (u) => amp * Math.sin((u * waves) * Math.PI * 2);
    const slope = (u) => (amp * Math.cos(u * waves * Math.PI * 2) * waves * Math.PI * 2) / w;
    for (const top of [1, 0]) B.grid(seg, 1, (i, j) => {
      const u = i / seg, px = -x + u * w, py = fy(u) + (top ? t / 2 : -t / 2), n = V.norm([-slope(u), 1, 0]);
      return { p: [px, py, j ? z : -z], n: top ? n : V.mul(n, -1), uv: [px, j ? z : -z] };
    });
    for (const s of [-1, 1]) B.grid(seg, 1, (i, j) => { const u = i / seg, px = -x + u * w; return { p: [px, fy(u) + (j ? t / 2 : -t / 2), s * z], n: [0, 0, s] }; });
    for (const s of [-1, 1]) B.grid(1, 1, (i, j) => ({ p: [s * x, fy(s > 0 ? 1 : 0) + (j ? t / 2 : -t / 2), i ? z : -z], n: [s, 0, 0] }));
    return B.done();
  };
  function icosphere(div) {
    const t = (1 + Math.sqrt(5)) / 2;
    let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(V.norm);
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let k = 0; k < div; k++) {
      const cache = new Map(), mid = (a, b) => { const key = a < b ? a + '_' + b : b + '_' + a; if (!cache.has(key)) { v.push(V.norm(V.mul(V.add(v[a], v[b]), 0.5))); cache.set(key, v.length - 1); } return cache.get(key); };
      const nf = []; for (const [a, b, c] of f) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
      f = nf;
    }
    return { v, f };
  }
  function lumpy(w, h, d, seed, div, amount, flat) {
    const { v, f } = icosphere(div), r = rng(seed * 9301 + 49297), bumps = [];
    for (let k = 0; k < 7; k++) bumps.push({ dir: V.norm([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]), a: (r() - 0.5) * amount * 2, s: 2 + r() * 3 });
    let pts = v.map((p) => { let k = 1; for (const b of bumps) k += b.a * Math.pow(Math.max(0, V.dot(p, b.dir)), b.s); if (flat) k += (r() - 0.5) * amount * 0.5; return V.mul(p, k); });
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    pts.forEach((p) => { for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p[i]); mx[i] = Math.max(mx[i], p[i]); } });
    const S = [w, h, d];
    pts = pts.map((p) => p.map((c, i) => ((c - (mn[i] + mx[i]) / 2) / (mx[i] - mn[i])) * S[i]));
    const B = new Builder(), C = [0, 0, 0];
    if (flat) { for (const tri of f) B.face(tri.map((k) => pts[k]), C); return B.done(); }
    const nor = pts.map(() => [0, 0, 0]);
    for (const [a, b, c] of f) { const n = V.cross(V.sub(pts[b], pts[a]), V.sub(pts[c], pts[a])); [a, b, c].forEach((k) => { nor[k] = V.add(nor[k], n); }); }
    pts.forEach((p, k) => { let n = V.norm(nor[k]); if (V.dot(n, p) < 0) n = V.mul(n, -1); B.vert(p, n); });
    for (const [a, b, c] of f) B.tri(a, b, c);
    return B.done();
  }
  G.rock = (w, h, d, seed) => lumpy(w, h, d, seed, 1, 0.35, true);
  G.blob = (w, h, d, seed) => lumpy(w, h, d, seed, 2, 0.45, false);

  /*
   * sym: the shape's own mirror plane, used by the Mirror tool.
   * 'x' = symmetric across its local X; 'xz' = across the X=Z diagonal.
   */
  const LIST = [
    { id: 'box', label: 'Block', sym: 'x' }, { id: 'bevel', label: 'Soft block', sym: 'x' },
    { id: 'wedge', label: 'Wedge', sym: 'x' }, { id: 'corner', label: 'Corner', sym: 'xz' },
    { id: 'cylinder', label: 'Cylinder', sym: 'x' }, { id: 'pipe', label: 'Tube', sym: 'x' },
    { id: 'halfcyl', label: 'Arch', sym: 'x' }, { id: 'cone', label: 'Cone', sym: 'x' },
    { id: 'sphere', label: 'Ball', sym: 'x' }, { id: 'dome', label: 'Dome', sym: 'x' },
    { id: 'torus', label: 'Ring', sym: 'x' }, { id: 'hex', label: 'Hex', sym: 'x' },
    { id: 'pyramid', label: 'Pyramid', sym: 'x' }, { id: 'corrugated', label: 'Tin sheet', sym: 'x' },
    { id: 'rock', label: 'Rock', sym: 'x' }, { id: 'blob', label: 'Lump', sym: 'x' },
  ];
  const DEFAULT_SIZE = { box: [1, 1, 1], bevel: [1, 1, 1], wedge: [1, 1, 1], corner: [1, 1, 1], cylinder: [1, 1, 1], pipe: [0.5, 1, 0.5], halfcyl: [1, 0.5, 1], cone: [1, 1, 1], sphere: [1, 1, 1], dome: [1, 0.5, 1], torus: [1, 0.25, 1], hex: [1, 0.4, 1], pyramid: [1, 1, 1], corrugated: [0.9, 0.03, 1.8], rock: [1, 0.7, 0.9], blob: [1.4, 1.1, 1.3] };

  const cache = new Map();
  function build(shape, size, seed = 1) {
    const s = size.map((v) => Math.max(0.001, Math.round(v * 2000) / 2000));
    const key = shape + '|' + s.join(',') + (shape === 'rock' || shape === 'blob' ? '|' + seed : '');
    let g = cache.get(key);
    if (!g) {
      g = (G[shape] || G.box)(s[0], s[1], s[2], seed);
      g.key = key;
      cache.set(key, g);
      if (cache.size > 600) cache.delete(cache.keys().next().value);
    }
    return g;
  }

  PS.Shapes = { LIST, DEFAULT_SIZE, build, ids: LIST.map((s) => s.id), info: (id) => LIST.find((s) => s.id === id) || LIST[0] };
})();
