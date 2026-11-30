'use strict';
/*
 * spatial.js: uniform-grid spatial hash on the XZ plane.
 * Use it for "what is near me?" questions (collision, AI awareness, picking)
 * without checking every object against every other.
 */
(function () {
  const GE = window.GE;

  class SpatialHash {
    constructor(cellSize = 8) {
      this.cell = cellSize;
      this.inv = 1 / cellSize;
      this.cells = new Map();
      this._stamp = 0;
    }
    _key(ix, iz) { return (ix + 32768) * 65536 + (iz + 32768); }
    /** obj needs no special fields; x, z, r describe its footprint circle. */
    insert(obj, x, z, r = 0) {
      const inv = this.inv;
      const x0 = Math.floor((x - r) * inv), x1 = Math.floor((x + r) * inv);
      const z0 = Math.floor((z - r) * inv), z1 = Math.floor((z + r) * inv);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iz = z0; iz <= z1; iz++) {
          const k = this._key(ix, iz);
          let c = this.cells.get(k);
          if (!c) { c = []; this.cells.set(k, c); }
          c.push(obj);
        }
      }
      obj._shStamp = 0;
    }
    clear() { this.cells.clear(); }
    /** Fills `out` with each object whose cells overlap the circle (x, z, r). */
    query(x, z, r, out = []) {
      out.length = 0;
      const stamp = ++this._stamp, inv = this.inv;
      const x0 = Math.floor((x - r) * inv), x1 = Math.floor((x + r) * inv);
      const z0 = Math.floor((z - r) * inv), z1 = Math.floor((z + r) * inv);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iz = z0; iz <= z1; iz++) {
          const c = this.cells.get(this._key(ix, iz));
          if (!c) continue;
          for (let i = 0; i < c.length; i++) {
            const o = c[i];
            if (o._shStamp !== stamp) { o._shStamp = stamp; out.push(o); }
          }
        }
      }
      return out;
    }
  }

  GE.SpatialHash = SpatialHash;
})();
