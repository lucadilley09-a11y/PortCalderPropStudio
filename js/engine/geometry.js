'use strict';
/*
 * geometry.js: procedural mesh data on the CPU.
 * A geometry is { positions, normals, uvs, colors?, indices, center, radius }.
 * Turn it into a GPU mesh with renderer.createMesh(geometry).
 */
(function () {
  const GE = window.GE;

  function finish(positions, normals, uvs, indices, colors) {
    const vertCount = positions.length / 3;
    const idx = vertCount > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    const geo = {
      positions: positions instanceof Float32Array ? positions : new Float32Array(positions),
      normals: normals instanceof Float32Array ? normals : new Float32Array(normals),
      uvs: uvs ? (uvs instanceof Float32Array ? uvs : new Float32Array(uvs)) : null,
      colors: colors ? (colors instanceof Float32Array ? colors : new Float32Array(colors)) : null,
      indices: idx,
    };
    computeBounds(geo);
    return geo;
  }

  /** Bounding sphere around the axis-aligned box of the vertices. */
  function computeBounds(geo) {
    const p = geo.positions;
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
    let r2 = 0;
    for (let i = 0; i < p.length; i += 3) {
      const dx = p[i] - cx, dy = p[i + 1] - cy, dz = p[i + 2] - cz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d > r2) r2 = d;
    }
    geo.center = new Float32Array([cx, cy, cz]);
    geo.radius = Math.sqrt(r2);
    geo.min = [minX, minY, minZ];
    geo.max = [maxX, maxY, maxZ];
    return geo;
  }

  const Geometry = {
    computeBounds,

    box(w = 1, h = 1, d = 1) {
      const hx = w / 2, hy = h / 2, hz = d / 2;
      const faces = [
        [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
        [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
        [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
        [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
        [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
      ];
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const pos = [], nor = [], uv = [], ind = [];
      for (const [n, u, v] of faces) {
        const base = pos.length / 3;
        for (const [su, sv] of corners) {
          pos.push((n[0] + u[0] * su + v[0] * sv) * hx, (n[1] + u[1] * su + v[1] * sv) * hy, (n[2] + u[2] * su + v[2] * sv) * hz);
          nor.push(n[0], n[1], n[2]);
          uv.push((su + 1) / 2, (sv + 1) / 2);
        }
        ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      return finish(pos, nor, uv, ind);
    },

    sphere(radius = 1, widthSeg = 24, heightSeg = 16) {
      const pos = [], nor = [], uv = [], ind = [];
      for (let iy = 0; iy <= heightSeg; iy++) {
        const v = iy / heightSeg;
        for (let ix = 0; ix <= widthSeg; ix++) {
          const u = ix / widthSeg;
          const nx = -Math.cos(u * Math.PI * 2) * Math.sin(v * Math.PI);
          const ny = Math.cos(v * Math.PI);
          const nz = Math.sin(u * Math.PI * 2) * Math.sin(v * Math.PI);
          pos.push(nx * radius, ny * radius, nz * radius);
          nor.push(nx, ny, nz);
          uv.push(u, 1 - v);
        }
      }
      const row = widthSeg + 1;
      for (let iy = 0; iy < heightSeg; iy++) {
        for (let ix = 0; ix < widthSeg; ix++) {
          const a = iy * row + ix + 1, b = iy * row + ix, c = (iy + 1) * row + ix, d = (iy + 1) * row + ix + 1;
          if (iy !== 0) ind.push(a, b, d);
          if (iy !== heightSeg - 1) ind.push(b, c, d);
        }
      }
      return finish(pos, nor, uv, ind);
    },

    /** Low-poly torus centered on the origin, with its hole along Y. */
    torus(majorRadius = 0.65, tubeRadius = 0.18, radialSegments = 24, tubularSegments = 10) {
      const pos = [], nor = [], uv = [], ind = [];
      const radial = Math.max(8, Math.floor(radialSegments));
      const tubular = Math.max(6, Math.floor(tubularSegments));
      for (let i = 0; i <= radial; i++) {
        const u = i / radial, phi = u * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        for (let j = 0; j <= tubular; j++) {
          const v = j / tubular, theta = v * Math.PI * 2;
          const ct = Math.cos(theta), st = Math.sin(theta);
          const ring = majorRadius + tubeRadius * ct;
          pos.push(ring * cp, tubeRadius * st, ring * sp);
          nor.push(ct * cp, st, ct * sp);
          uv.push(u, v);
        }
      }
      const row = tubular + 1;
      for (let i = 0; i < radial; i++) {
        for (let j = 0; j < tubular; j++) {
          const a = i * row + j, b = (i + 1) * row + j;
          const c = b + 1, d = a + 1;
          ind.push(a, d, b, b, d, c);
        }
      }
      return finish(pos, nor, uv, ind);
    },

    /** Flat plane on the XZ axes, facing +Y. */
    plane(width = 1, depth = 1, segX = 1, segZ = 1) {
      const pos = [], nor = [], uv = [], ind = [];
      for (let iz = 0; iz <= segZ; iz++) {
        for (let ix = 0; ix <= segX; ix++) {
          pos.push(-width / 2 + (ix / segX) * width, 0, -depth / 2 + (iz / segZ) * depth);
          nor.push(0, 1, 0);
          uv.push(ix / segX, iz / segZ);
        }
      }
      const row = segX + 1;
      for (let iz = 0; iz < segZ; iz++) {
        for (let ix = 0; ix < segX; ix++) {
          const i0 = iz * row + ix, i1 = i0 + 1, i2 = i0 + row, i3 = i2 + 1;
          ind.push(i0, i2, i1, i1, i2, i3);
        }
      }
      return finish(pos, nor, uv, ind);
    },

    /** Cylinder along Y, centered at the origin. rTop = 0 makes a cone. */
    cylinder(rTop = 0.5, rBottom = 0.5, height = 1, seg = 16, capped = true) {
      const pos = [], nor = [], uv = [], ind = [];
      const hh = height / 2, slope = (rBottom - rTop) / height;
      for (let j = 0; j <= 1; j++) {
        const r = j === 0 ? rBottom : rTop;
        for (let i = 0; i <= seg; i++) {
          const t = (i / seg) * Math.PI * 2, s = Math.sin(t), c = Math.cos(t);
          pos.push(s * r, j === 0 ? -hh : hh, c * r);
          const l = Math.hypot(s, slope, c);
          nor.push(s / l, slope / l, c / l);
          uv.push(i / seg, j);
        }
      }
      const row = seg + 1;
      for (let i = 0; i < seg; i++) {
        const a = i, d = i + 1, b = row + i, c = row + i + 1;
        if (rBottom > 0) ind.push(a, d, b); // skip triangles that collapse to a point
        if (rTop > 0) ind.push(b, d, c);
      }
      if (capped) {
        const cap = (y, r, ny) => {
          if (r <= 0) return;
          const center = pos.length / 3;
          pos.push(0, y, 0); nor.push(0, ny, 0); uv.push(0.5, 0.5);
          for (let i = 0; i <= seg; i++) {
            const t = (i / seg) * Math.PI * 2, s = Math.sin(t), c = Math.cos(t);
            pos.push(s * r, y, c * r); nor.push(0, ny, 0); uv.push(s * 0.5 + 0.5, c * 0.5 + 0.5);
          }
          for (let i = 0; i < seg; i++) {
            const a = center + 1 + i, b = center + 2 + i;
            if (ny > 0) ind.push(center, a, b); else ind.push(center, b, a);
          }
        };
        cap(hh, rTop, 1);
        cap(-hh, rBottom, -1);
      }
      return finish(pos, nor, uv, ind);
    },

    cone(radius = 0.5, height = 1, seg = 16, capped = true) {
      return Geometry.cylinder(0, radius, height, seg, capped);
    },

    /**
     * Heightmap terrain on XZ. heightFn(x, z) -> y.
     * colorFn(x, y, z, normalY, out3) optionally fills a linear vertex color.
     */
    terrain(size, seg, heightFn, colorFn) {
      const n = seg + 1, step = size / seg, half = size / 2;
      const heights = new Float32Array(n * n);
      for (let iz = 0; iz < n; iz++)
        for (let ix = 0; ix < n; ix++)
          heights[iz * n + ix] = heightFn(-half + ix * step, -half + iz * step);
      const pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3);
      const uv = new Float32Array(n * n * 2), col = colorFn ? new Float32Array(n * n * 3) : null;
      const H = (ix, iz) => heights[GE.clamp(iz, 0, seg) * n + GE.clamp(ix, 0, seg)];
      const tmp = new Float32Array(3);
      for (let iz = 0; iz < n; iz++) {
        for (let ix = 0; ix < n; ix++) {
          const i = iz * n + ix, x = -half + ix * step, z = -half + iz * step, y = heights[i];
          pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
          let nx = H(ix - 1, iz) - H(ix + 1, iz), ny = 2 * step, nz = H(ix, iz - 1) - H(ix, iz + 1);
          const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
          nor[i * 3] = nx; nor[i * 3 + 1] = ny; nor[i * 3 + 2] = nz;
          uv[i * 2] = ix / seg; uv[i * 2 + 1] = iz / seg;
          if (col) { colorFn(x, y, z, ny, tmp); col[i * 3] = tmp[0]; col[i * 3 + 1] = tmp[1]; col[i * 3 + 2] = tmp[2]; }
        }
      }
      const ind = new Uint32Array(seg * seg * 6);
      let k = 0;
      for (let iz = 0; iz < seg; iz++) {
        for (let ix = 0; ix < seg; ix++) {
          const i0 = iz * n + ix, i1 = i0 + 1, i2 = i0 + n, i3 = i2 + 1;
          ind[k++] = i0; ind[k++] = i2; ind[k++] = i1; ind[k++] = i1; ind[k++] = i2; ind[k++] = i3;
        }
      }
      const geo = { positions: pos, normals: nor, uvs: uv, colors: col, indices: ind };
      computeBounds(geo);
      geo.heights = heights;
      return geo;
    },

    /** Move every vertex with fn(x, y, z) -> [x, y, z]; normals are rebuilt. */
    displace(geo, fn) {
      const p = geo.positions;
      for (let i = 0; i < p.length; i += 3) {
        const r = fn(p[i], p[i + 1], p[i + 2]);
        p[i] = r[0]; p[i + 1] = r[1]; p[i + 2] = r[2];
      }
      Geometry.computeNormals(geo);
      computeBounds(geo);
      return geo;
    },

    /** Smooth normals from triangles (welds by position so seams stay smooth). */
    computeNormals(geo) {
      const p = geo.positions, ind = geo.indices, nor = new Float32Array(p.length);
      const key = (i) => `${p[i * 3].toFixed(4)},${p[i * 3 + 1].toFixed(4)},${p[i * 3 + 2].toFixed(4)}`;
      const weld = new Map(), rep = new Uint32Array(p.length / 3);
      for (let i = 0; i < rep.length; i++) {
        const k = key(i);
        if (!weld.has(k)) weld.set(k, i);
        rep[i] = weld.get(k);
      }
      for (let t = 0; t < ind.length; t += 3) {
        const a = ind[t], b = ind[t + 1], c = ind[t + 2];
        const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
        const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const v of [rep[a], rep[b], rep[c]]) { nor[v * 3] += nx; nor[v * 3 + 1] += ny; nor[v * 3 + 2] += nz; }
      }
      for (let i = 0; i < rep.length; i++) {
        const r = rep[i];
        const l = Math.hypot(nor[r * 3], nor[r * 3 + 1], nor[r * 3 + 2]) || 1;
        nor[i * 3] = nor[r * 3] / l; nor[i * 3 + 1] = nor[r * 3 + 1] / l; nor[i * 3 + 2] = nor[r * 3 + 2] / l;
      }
      geo.normals = nor;
      return geo;
    },

    /** Unweld into separate triangles with face normals (crisp low-poly look). */
    flatShade(geo) {
      const p = geo.positions, ind = geo.indices, uvs = geo.uvs;
      const pos = new Float32Array(ind.length * 3), nor = new Float32Array(ind.length * 3);
      const uv = uvs ? new Float32Array(ind.length * 2) : null;
      for (let t = 0; t < ind.length; t += 3) {
        const a = ind[t], b = ind[t + 1], c = ind[t + 2];
        const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
        const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        [a, b, c].forEach((v, k) => {
          const o = (t + k) * 3;
          pos[o] = p[v * 3]; pos[o + 1] = p[v * 3 + 1]; pos[o + 2] = p[v * 3 + 2];
          nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
          if (uv) { uv[(t + k) * 2] = uvs[v * 2]; uv[(t + k) * 2 + 1] = uvs[v * 2 + 1]; }
        });
      }
      const indices = [];
      for (let i = 0; i < ind.length; i++) indices.push(i);
      return finish(pos, nor, uv, indices);
    },
  };

  GE.Geometry = Geometry;
})();
