'use strict';
/*
 * util.js: shared helpers for the Prop Studio app layer (namespace PS).
 * Vectors are plain [x, y, z] arrays, quaternions [x, y, z, w].
 * Euler angles use the engine's order (Y, then X, then Z), in degrees.
 */
(function () {
  const PS = (window.PS = window.PS || {});

  PS.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  PS.uid = (p = 'p') => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  PS.round = (v, step) => (step > 0 ? Math.round(v / step) * step : v);
  PS.fix = (v, d = 4) => +(+v).toFixed(d);
  PS.fmt = (v, d = 2) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(d);
  PS.slug = (s) => String(s || 'prop').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'prop';

  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  };
  PS.V = V;

  const Q = {
    ident: () => [0, 0, 0, 1],
    mul(a, b) {
      const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
      return [ax * bw + aw * bx + ay * bz - az * by, ay * bw + aw * by + az * bx - ax * bz,
        az * bw + aw * bz + ax * by - ay * bx, aw * bw - ax * bx - ay * by - az * bz];
    },
    axisAngle(axis, deg) {
      const r = (deg * Math.PI) / 360, s = Math.sin(r), n = V.norm(axis);
      return [n[0] * s, n[1] * s, n[2] * s, Math.cos(r)];
    },
    norm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; },
    conj: (q) => [-q[0], -q[1], -q[2], q[3]],
    rotate(q, v) {
      const [x, y, z, w] = q;
      const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2];
      const iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
      return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
    },
    /** Same convention as GE quat.fromEuler (YXZ), but degrees. */
    fromEuler(xd, yd, zd) {
      const x = (xd * Math.PI) / 180, y = (yd * Math.PI) / 180, z = (zd * Math.PI) / 180;
      const cx = Math.cos(x / 2), sx = Math.sin(x / 2), cy = Math.cos(y / 2), sy = Math.sin(y / 2), cz = Math.cos(z / 2), sz = Math.sin(z / 2);
      return [sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz];
    },
    /** Row-major 3x3 rotation matrix. */
    toMat3(q) {
      const [x, y, z, w] = q;
      return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
        2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
        2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
    },
    fromMat3(m) {
      const [m11, m12, m13, m21, m22, m23, m31, m32, m33] = m, tr = m11 + m22 + m33;
      let q;
      if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q = [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s]; }
      else if (m11 > m22 && m11 > m33) { const s = 2 * Math.sqrt(1 + m11 - m22 - m33); q = [0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s]; }
      else if (m22 > m33) { const s = 2 * Math.sqrt(1 + m22 - m11 - m33); q = [(m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s]; }
      else { const s = 2 * Math.sqrt(1 + m33 - m11 - m22); q = [(m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s]; }
      return Q.norm(q);
    },
    toEuler(q) {
      const m = Q.toMat3(q), m23 = PS.clamp(m[5], -1, 1);
      const x = Math.asin(-m23);
      let y, z;
      if (Math.abs(m23) < 0.99999) { y = Math.atan2(m[2], m[8]); z = Math.atan2(m[3], m[4]); }
      else { y = Math.atan2(-m[6], m[0]); z = 0; }
      const d = (r) => { let v = (r * 180) / Math.PI; v = Math.round(v * 100) / 100; return v === -180 ? 180 : v === 0 ? 0 : v; };
      return [d(x), d(y), d(z)];
    },
  };
  PS.Q = Q;
  PS.M3 = {
    mul(a, b) {
      const o = new Array(9);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
      return o;
    },
  };

  /** sRGB '#rrggbb' -> [r, g, b] 0..1 and linear versions. */
  PS.hexToRgb = (hex) => { const n = parseInt(String(hex || '#999999').slice(1), 16) || 0; return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
  PS.toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  PS.hexToLinear = (hex) => PS.hexToRgb(hex).map(PS.toLinear);
  PS.hexToInt = (hex) => parseInt(String(hex || '#999999').slice(1), 16) || 0;

  /** Möller–Trumbore. Returns distance along the ray or -1. */
  PS.rayTri = (o, d, a, b, c) => {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2], e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) return -1;
    const inv = 1 / det, tx = o[0] - a[0], ty = o[1] - a[1], tz = o[2] - a[2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) return -1;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
    if (v < 0 || u + v > 1) return -1;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return t > 1e-6 ? t : -1;
  };

  /** Ray vs axis-aligned box (min, max). Returns entry distance or -1. */
  PS.rayBox = (o, d, mn, mx) => {
    let t0 = -Infinity, t1 = Infinity;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-12) { if (o[i] < mn[i] || o[i] > mx[i]) return -1; continue; }
      let a = (mn[i] - o[i]) / d[i], b = (mx[i] - o[i]) / d[i];
      if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return -1;
    }
    if (t1 < 0) return -1;
    return t0 > 0 ? t0 : 0;
  };

  PS.download = (blob, name) => {
    const a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
})();
