'use strict';
/*
 * glb.js: .glb (binary glTF 2.0) export and import, plus a tiny zip writer.
 *
 * Export: 1 unit = 1 metre, +Y up, front = -Z (Godot's forward). Every part
 * becomes a named node with its own mesh (size baked in, no node scale),
 * PBR material (colour, roughness, metalness, emission) and, where the
 * material has detail, an embedded PNG texture. The root node's extras carry
 * the editable build so Prop Studio can open the .glb again.
 */
(function () {
  const PS = window.PS;

  async function canvasPng(c) {
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  }

  /**
   * prop: {name, parts}. opts: { request, cleanup (default true), collision }
   * Returns { glb: ArrayBuffer, stats, report, parts }
   */
  async function exportGLB(prop, opts = {}) {
    let parts = prop.parts.filter((p) => !p.hidden), report = null;
    if (opts.cleanup !== false) { const r = await PS.Cleanup.run(prop, opts.request); parts = r.parts; report = r.report; }

    const json = {
      asset: { version: '2.0', generator: 'Port Calder Prop Studio' },
      scene: 0, scenes: [{ name: 'Scene', nodes: [0] }],
      nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [],
    };
    const chunks = []; let byteLength = 0;
    function view(bytes, target) {
      const pad = (4 - (byteLength % 4)) % 4;
      if (pad) { chunks.push(new Uint8Array(pad)); byteLength += pad; }
      const bv = { buffer: 0, byteOffset: byteLength, byteLength: bytes.byteLength };
      if (target) bv.target = target;
      chunks.push(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)); byteLength += bytes.byteLength;
      json.bufferViews.push(bv); return json.bufferViews.length - 1;
    }
    function accessor(arr, type, target, minmax) {
      const a = { bufferView: view(arr, target), componentType: arr instanceof Float32Array ? 5126 : arr instanceof Uint32Array ? 5125 : 5123, count: arr.length / { SCALAR: 1, VEC2: 2, VEC3: 3 }[type], type };
      if (minmax) {
        const n = 3, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < arr.length; i += n) for (let k = 0; k < n; k++) { mn[k] = Math.min(mn[k], arr[i + k]); mx[k] = Math.max(mx[k], arr[i + k]); }
        a.min = mn; a.max = mx;
      }
      json.accessors.push(a); return json.accessors.length - 1;
    }

    const geoIndex = new Map(), matIndex = new Map(), texIndex = new Map(), meshIndex = new Map();
    let triangles = 0;
    async function texture(kind, wear) {
      const k = kind + ':' + wear;
      if (texIndex.has(k)) return texIndex.get(k);
      if (!json.images) { json.images = []; json.textures = []; json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }]; }
      const png = await canvasPng(PS.Textures.canvas(kind, wear));
      json.images.push({ name: k.replace(':', '_wear'), mimeType: 'image/png', bufferView: view(png) });
      json.textures.push({ sampler: 0, source: json.images.length - 1 });
      texIndex.set(k, json.textures.length - 1); return json.textures.length - 1;
    }
    async function material(part) {
      const pt = PS.Materials.paintOf(part), key = PS.Materials.keyOf(pt);
      if (matIndex.has(key)) return matIndex.get(key);
      const lin = PS.hexToLinear(pt.color), pre = PS.Materials.preset(pt.mat);
      const m = { name: pre.label + ' ' + pt.color + (pt.wear ? ' wear' + pt.wear : ''), pbrMetallicRoughness: { baseColorFactor: [lin[0], lin[1], lin[2], 1], metallicFactor: PS.fix(pt.metal, 3), roughnessFactor: PS.fix(pt.rough, 3) } };
      if (PS.Textures.needed(pt.tex, pt.wear)) m.pbrMetallicRoughness.baseColorTexture = { index: await texture(pt.tex, pt.wear) };
      if (pt.glow) m.emissiveFactor = lin.map((v) => PS.fix(v, 4));
      json.materials.push(m); matIndex.set(key, json.materials.length - 1); return json.materials.length - 1;
    }
    function geometry(part) {
      const g = PS.Shapes.build(part.shape, part.size, part.seed);
      if (geoIndex.has(g.key)) return geoIndex.get(g.key);
      const idx = g.indices instanceof Uint32Array ? g.indices : new Uint16Array(g.indices);
      const r = { POSITION: accessor(g.positions, 'VEC3', 34962, true), NORMAL: accessor(g.normals, 'VEC3', 34962), TEXCOORD_0: accessor(g.uvs, 'VEC2', 34962), indices: accessor(idx, 'SCALAR', 34963), tris: g.indices.length / 3 };
      geoIndex.set(g.key, r); return r;
    }

    const root = { name: prop.name || 'Prop', children: [], extras: { portCalderPropStudio: { format: 'pcps-project', version: 4, prop: { id: prop.id, name: prop.name, parts: prop.parts } } } };
    if (report) root.extras.portCalderPropStudio.cleanup = report;
    json.nodes.push(root);
    const names = new Map();
    for (const p of parts) {
      const g = geometry(p), mi = await material(p), mk = g.indices + ':' + mi;
      let mesh = meshIndex.get(mk);
      if (mesh == null) { json.meshes.push({ name: p.name, primitives: [{ attributes: { POSITION: g.POSITION, NORMAL: g.NORMAL, TEXCOORD_0: g.TEXCOORD_0 }, indices: g.indices, material: mi }] }); mesh = json.meshes.length - 1; meshIndex.set(mk, mesh); }
      triangles += g.tris;
      let name = p.name || 'Part'; const n = (names.get(name) || 0) + 1; names.set(name, n); if (n > 1) name += ' ' + n;
      const node = { name, mesh };
      if (p.pos.some((v) => v)) node.translation = p.pos.map((v) => PS.fix(v, 5));
      if (Math.abs(p.rot[3]) < 0.999999) node.rotation = PS.Q.norm(p.rot);
      json.nodes.push(node); root.children.push(json.nodes.length - 1);
      if (opts.collision) { json.nodes.push(Object.assign({}, node, { name: name + '-convcolonly' })); root.children.push(json.nodes.length - 1); }
    }
    if (!json.meshes.length) { delete json.meshes; }
    if (!json.materials.length) delete json.materials;

    const bin = new Uint8Array(byteLength + ((4 - (byteLength % 4)) % 4));
    let o = 0; for (const c of chunks) { bin.set(c, o); o += c.byteLength; }
    json.buffers.push({ byteLength: bin.byteLength });
    if (!json.bufferViews.length) { delete json.bufferViews; delete json.accessors; json.buffers = []; }
    let js = new TextEncoder().encode(JSON.stringify(json));
    const jpad = (4 - (js.byteLength % 4)) % 4;
    if (jpad) { const t = new Uint8Array(js.byteLength + jpad); t.set(js); t.fill(0x20, js.byteLength); js = t; }
    const hasBin = json.buffers.length > 0;
    const total = 12 + 8 + js.byteLength + (hasBin ? 8 + bin.byteLength : 0);
    const out = new ArrayBuffer(total), dv = new DataView(out), u8 = new Uint8Array(out);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, js.byteLength, true); dv.setUint32(16, 0x4e4f534a, true); u8.set(js, 20);
    if (hasBin) { const b0 = 20 + js.byteLength; dv.setUint32(b0, bin.byteLength, true); dv.setUint32(b0 + 4, 0x004e4942, true); u8.set(bin, b0 + 8); }
    const bb = PS.Parts.bounds(parts);
    return { glb: out, parts, report, stats: { parts: parts.length, triangles, materials: (json.materials || []).length, textures: (json.textures || []).length, size: bb.size.map((v) => PS.fix(v, 3)) } };
  }

  /** Reads the editable build back out of a .glb made by Prop Studio. */
  function readGLB(buffer) {
    const dv = new DataView(buffer);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('Not a .glb file');
    const len = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, len)));
    for (const n of json.nodes || []) { const x = n.extras && n.extras.portCalderPropStudio; if (x && x.prop) return x.prop; }
    throw new Error('This .glb was not made in Prop Studio, so it cannot be edited here');
  }

  /* ---------- zip (stored, no compression; .glb and PNG data barely compress) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  /** files: [{name, data: Uint8Array|ArrayBuffer|string}] -> Blob */
  function zip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0;
    const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : new Uint8Array(f.data), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cSize = central.reduce((s, a) => s + a.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cSize, true); e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
  }

  /** Converts an old Prop Studio (.pcps v3) object list into parts. */
  function fromLegacy(objects) {
    const unit = { box: [1, 1, 1], sphere: [2, 2, 2], cylinder: [1, 1, 1], cone: [1, 1, 1], plane: [1, 0.02, 1], torus: [1.66, 0.36, 1.66] };
    const shape = { box: 'box', sphere: 'sphere', cylinder: 'cylinder', cone: 'cone', plane: 'box', torus: 'torus' };
    let skipped = 0;
    const parts = [];
    for (const o of objects || []) {
      if (!shape[o.type]) { skipped++; continue; }
      const s = o.scale || [1, 1, 1], r = o.rotation || [0, 0, 0];
      const rot = r.length === 4 ? r : PS.Q.fromEuler(...r.map((v) => (v * 180) / Math.PI));
      parts.push(PS.Parts.makePart({ name: o.name, shape: shape[o.type], size: unit[o.type].map((u, i) => Math.abs(u * (s[i] || 1))), pos: o.position, rot, color: o.color, mat: 'plain', hidden: o.visible === false, locked: o.locked, group: o.groupId }));
    }
    return { parts, skipped };
  }

  PS.GLB = { exportGLB, readGLB, zip, crc32, fromLegacy };
})();
