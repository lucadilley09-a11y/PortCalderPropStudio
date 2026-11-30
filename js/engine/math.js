'use strict';
/*
 * math.js: allocation-free vector / matrix / quaternion math.
 * Matrices are column-major Float32Array(16), same layout WebGL expects.
 * Every function writes into an `out` argument so hot loops never create garbage.
 */
(function () {
  const GE = window.GE;

  const vec3 = {
    create(x = 0, y = 0, z = 0) { const v = new Float32Array(3); v[0] = x; v[1] = y; v[2] = z; return v; },
    set(o, x, y, z) { o[0] = x; o[1] = y; o[2] = z; return o; },
    copy(o, a) { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; return o; },
    add(o, a, b) { o[0] = a[0] + b[0]; o[1] = a[1] + b[1]; o[2] = a[2] + b[2]; return o; },
    sub(o, a, b) { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; return o; },
    scale(o, a, s) { o[0] = a[0] * s; o[1] = a[1] * s; o[2] = a[2] * s; return o; },
    scaleAndAdd(o, a, b, s) { o[0] = a[0] + b[0] * s; o[1] = a[1] + b[1] * s; o[2] = a[2] + b[2] * s; return o; },
    dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross(o, a, b) {
      const ax = a[0], ay = a[1], az = a[2], bx = b[0], by = b[1], bz = b[2];
      o[0] = ay * bz - az * by; o[1] = az * bx - ax * bz; o[2] = ax * by - ay * bx; return o;
    },
    length(a) { return Math.hypot(a[0], a[1], a[2]); },
    distanceSq(a, b) { const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return x * x + y * y + z * z; },
    normalize(o, a) {
      const l = Math.hypot(a[0], a[1], a[2]);
      if (l > 0) { const i = 1 / l; o[0] = a[0] * i; o[1] = a[1] * i; o[2] = a[2] * i; }
      return o;
    },
    lerp(o, a, b, t) { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; },
    transformMat4(o, a, m) {
      const x = a[0], y = a[1], z = a[2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
      o[0] = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
      o[1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
      o[2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
      return o;
    },
  };

  const quat = {
    create() { const q = new Float32Array(4); q[3] = 1; return q; },
    identity(o) { o[0] = 0; o[1] = 0; o[2] = 0; o[3] = 1; return o; },
    setAxisAngle(o, axis, rad) {
      const s = Math.sin(rad * 0.5);
      o[0] = s * axis[0]; o[1] = s * axis[1]; o[2] = s * axis[2]; o[3] = Math.cos(rad * 0.5); return o;
    },
    multiply(o, a, b) {
      const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
      o[0] = ax * bw + aw * bx + ay * bz - az * by;
      o[1] = ay * bw + aw * by + az * bx - ax * bz;
      o[2] = az * bw + aw * bz + ax * by - ay * bx;
      o[3] = aw * bw - ax * bx - ay * by - az * bz;
      return o;
    },
    /** Euler angles in radians (x = pitch, y = yaw, z = roll). */
    fromEuler(o, x, y, z) {
      const cx = Math.cos(x * 0.5), sx = Math.sin(x * 0.5);
      const cy = Math.cos(y * 0.5), sy = Math.sin(y * 0.5);
      const cz = Math.cos(z * 0.5), sz = Math.sin(z * 0.5);
      o[0] = sx * cy * cz + cx * sy * sz;
      o[1] = cx * sy * cz - sx * cy * sz;
      o[2] = cx * cy * sz - sx * sy * cz;
      o[3] = cx * cy * cz + sx * sy * sz;
      return o;
    },
  };

  const mat4 = {
    create() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    identity(o) { o.fill(0); o[0] = o[5] = o[10] = o[15] = 1; return o; },
    copy(o, a) { o.set(a); return o; },
    multiply(o, a, b) {
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      let b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3];
      o[0] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      o[1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      o[2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      o[3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
      b0 = b[4]; b1 = b[5]; b2 = b[6]; b3 = b[7];
      o[4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      o[5] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      o[6] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      o[7] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
      b0 = b[8]; b1 = b[9]; b2 = b[10]; b3 = b[11];
      o[8] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      o[9] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      o[10] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      o[11] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
      b0 = b[12]; b1 = b[13]; b2 = b[14]; b3 = b[15];
      o[12] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      o[13] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      o[14] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      o[15] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
      return o;
    },
    invert(o, a) {
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10;
      const b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
      const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
      const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
      const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31;
      const b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) return null;
      det = 1 / det;
      o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
      o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
      o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
      o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
      o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
      o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
      o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
      o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
      o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      return o;
    },
    perspective(o, fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      o.fill(0);
      o[0] = f / aspect; o[5] = f; o[10] = (far + near) * nf; o[11] = -1; o[14] = 2 * far * near * nf;
      return o;
    },
    ortho(o, l, r, b, t, n, f) {
      const lr = 1 / (l - r), bt = 1 / (b - t), nf = 1 / (n - f);
      o.fill(0);
      o[0] = -2 * lr; o[5] = -2 * bt; o[10] = 2 * nf;
      o[12] = (l + r) * lr; o[13] = (t + b) * bt; o[14] = (f + n) * nf; o[15] = 1;
      return o;
    },
    lookAt(o, eye, center, up) {
      const ex = eye[0], ey = eye[1], ez = eye[2];
      let z0 = ex - center[0], z1 = ey - center[1], z2 = ez - center[2];
      let len = Math.hypot(z0, z1, z2);
      if (len === 0) return mat4.identity(o);
      z0 /= len; z1 /= len; z2 /= len;
      let ux = up[0], uy = up[1], uz = up[2];
      let x0 = uy * z2 - uz * z1, x1 = uz * z0 - ux * z2, x2 = ux * z1 - uy * z0;
      len = Math.hypot(x0, x1, x2);
      if (len < 1e-6) { // up parallel to view direction: pick another up
        ux = 0; uy = 0; uz = 1;
        x0 = uy * z2 - uz * z1; x1 = uz * z0 - ux * z2; x2 = ux * z1 - uy * z0;
        len = Math.hypot(x0, x1, x2);
      }
      x0 /= len; x1 /= len; x2 /= len;
      const y0 = z1 * x2 - z2 * x1, y1 = z2 * x0 - z0 * x2, y2 = z0 * x1 - z1 * x0;
      o[0] = x0; o[1] = y0; o[2] = z0; o[3] = 0;
      o[4] = x1; o[5] = y1; o[6] = z1; o[7] = 0;
      o[8] = x2; o[9] = y2; o[10] = z2; o[11] = 0;
      o[12] = -(x0 * ex + x1 * ey + x2 * ez);
      o[13] = -(y0 * ex + y1 * ey + y2 * ez);
      o[14] = -(z0 * ex + z1 * ey + z2 * ez);
      o[15] = 1;
      return o;
    },
    /** Compose rotation (quat), translation (vec3), scale (vec3). */
    fromRTS(o, q, v, s) {
      const x = q[0], y = q[1], z = q[2], w = q[3];
      const x2 = x + x, y2 = y + y, z2 = z + z;
      const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
      const wx = w * x2, wy = w * y2, wz = w * z2;
      const sx = s[0], sy = s[1], sz = s[2];
      o[0] = (1 - (yy + zz)) * sx; o[1] = (xy + wz) * sx; o[2] = (xz - wy) * sx; o[3] = 0;
      o[4] = (xy - wz) * sy; o[5] = (1 - (xx + zz)) * sy; o[6] = (yz + wx) * sy; o[7] = 0;
      o[8] = (xz + wy) * sz; o[9] = (yz - wx) * sz; o[10] = (1 - (xx + yy)) * sz; o[11] = 0;
      o[12] = v[0]; o[13] = v[1]; o[14] = v[2]; o[15] = 1;
      return o;
    },
    /** Largest axis scale of a matrix (for bounding-sphere radius). */
    maxScale(m) {
      const sx = m[0] * m[0] + m[1] * m[1] + m[2] * m[2];
      const sy = m[4] * m[4] + m[5] * m[5] + m[6] * m[6];
      const sz = m[8] * m[8] + m[9] * m[9] + m[10] * m[10];
      return Math.sqrt(Math.max(sx, sy, sz));
    },
  };

  /** View frustum as 6 planes, for sphere culling. */
  class Frustum {
    constructor() { this.p = new Float32Array(24); }
    setFromMatrix(m) {
      const p = this.p;
      const set = (i, a, b, c, d) => {
        const l = 1 / Math.hypot(a, b, c);
        p[i] = a * l; p[i + 1] = b * l; p[i + 2] = c * l; p[i + 3] = d * l;
      };
      set(0, m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12]);   // left
      set(4, m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12]);   // right
      set(8, m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13]);   // bottom
      set(12, m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13]);  // top
      set(16, m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14]); // near
      set(20, m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14]); // far
      return this;
    }
    intersectsSphere(x, y, z, r) {
      const p = this.p;
      for (let i = 0; i < 24; i += 4) {
        if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false;
      }
      return true;
    }
  }

  GE.vec3 = vec3;
  GE.quat = quat;
  GE.mat4 = mat4;
  GE.Frustum = Frustum;
})();
