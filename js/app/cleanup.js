'use strict';
/*
 * cleanup.js: quiet clean-up that runs on a COPY of a prop when it is exported.
 * It never touches the editable build and shows nothing in the editor; what it
 * did is written into the export (glb extras and the bundle manifest) so the
 * game developer can review it.
 *
 * Deterministic rules, offline, no network:
 *  - drops hidden, degenerate and exactly duplicated parts
 *  - z-fighting: flat faces of two parts that lie in the same plane facing the
 *    same way -> the smaller part is pushed 1 mm proud of the larger one
 *  - small gaps (a few mm, scaled to the prop) between flat faces that face
 *    each other -> the smaller part is stretched to close the gap
 *  - parts hovering a few mm above the ground are set down on it
 *  - origin: the prop is moved so it stands on y = 0 and is centred in X/Z
 *  - scale sanity against the request's target size (only fixes obvious unit
 *    mistakes, more than 4x off)
 *  - tidy numbers (0.1 mm), and a little wear on spotless parts when the
 *    request asks for a worn look
 *
 * Hook for a future AI reviewer: set PS.Cleanup.reviewHook = async (parts, request) => parts
 * (for example a call to an AI model with the request's hidden intent). It is
 * not used unless something sets it.
 */
(function () {
  const PS = window.PS, { V, Q } = PS;
  const BOXY = new Set(['box', 'bevel']);
  const Y_FLAT = { cylinder: [1, -1], pipe: [1, -1], hex: [1, -1], cone: [-1], dome: [-1], pyramid: [-1], wedge: [-1], corner: [-1], halfcyl: [-1], corrugated: [] };

  function axes(p) { return [Q.rotate(p.rot, [1, 0, 0]), Q.rotate(p.rot, [0, 1, 0]), Q.rotate(p.rot, [0, 0, 1])]; }
  /** Flat rectangular faces of a part in world space. */
  function faces(p) {
    const ax = axes(p), h = p.size.map((v) => v / 2), out = [];
    const add = (a, s, shrink) => {
      const o = [0, 1, 2].filter((k) => k !== a);
      out.push({ part: p, axis: a, sign: s, n: V.mul(ax[a], s), c: V.add(p.pos, V.mul(ax[a], s * h[a])), u: ax[o[0]], v: ax[o[1]], hu: h[o[0]] * shrink, hv: h[o[1]] * shrink });
    };
    if (BOXY.has(p.shape)) { for (let a = 0; a < 3; a++) for (const s of [-1, 1]) add(a, s, p.shape === 'bevel' ? 0.85 : 1); }
    else for (const s of Y_FLAT[p.shape] || []) add(1, s, p.shape === 'hex' || p.shape === 'wedge' || p.shape === 'corner' || p.shape === 'pyramid' ? 0.9 : 0.7);
    return out;
  }
  /** Overlap area of two faces' rectangles projected into face A's plane (approximate, AABB in A's basis). */
  function overlap(A, B) {
    const pts = [];
    for (const su of [-1, 1]) for (const sv of [-1, 1]) pts.push(V.add(B.c, V.add(V.mul(B.u, su * B.hu), V.mul(B.v, sv * B.hv))));
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of pts) { const d = V.sub(p, A.c), u = V.dot(d, A.u), v = V.dot(d, A.v); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const w = Math.min(u1, A.hu) - Math.max(u0, -A.hu), h = Math.min(v1, A.hv) - Math.max(v0, -A.hv);
    return w > 0 && h > 0 ? w * h : 0;
  }
  const volume = (p) => p.size[0] * p.size[1] * p.size[2];
  function stretch(p, axis, sign, amount) {
    p.size[axis] = Math.max(0.001, p.size[axis] + amount);
    p.pos = V.add(p.pos, V.mul(axes(p)[axis], (sign * amount) / 2));
  }

  async function run(prop, request) {
    const report = { version: 1, fixes: [], notes: [] };
    const log = (kind, detail) => report.fixes.push(Object.assign({ kind }, detail));
    let parts = JSON.parse(JSON.stringify(prop.parts)).filter((p) => !p.hidden);
    const before = parts.length;
    parts = parts.filter((p) => Math.min(...p.size) >= 0.0008);
    if (parts.length < before) log('removed-degenerate', { count: before - parts.length });
    const seen = new Set(), unique = [];
    for (const p of parts) {
      const key = [p.shape, p.mat, p.color, ...p.size.map((v) => v.toFixed(4)), ...p.pos.map((v) => v.toFixed(4)), ...p.rot.map((v) => (v * Math.sign(p.rot[3] || 1)).toFixed(3))].join('|');
      if (seen.has(key)) { log('removed-duplicate', { part: p.name }); continue; }
      seen.add(key); unique.push(p);
    }
    parts = unique;
    if (!parts.length) return { parts, report };

    let b = PS.Parts.bounds(parts);
    const maxDim = Math.max(...b.size);

    // Scale sanity (only obvious unit mistakes).
    if (request && Array.isArray(request.target) && request.target.length === 3) {
      const want = Math.max(...request.target), ratio = maxDim / Math.max(want, 1e-6);
      report.notes.push({ kind: 'size-check', built: b.size.map((v) => PS.fix(v, 3)), target: request.target, ratio: PS.fix(ratio, 2) });
      if (ratio > 4 || ratio < 0.25) {
        const k = want / maxDim;
        for (const p of parts) { p.size = p.size.map((v) => v * k); p.pos = V.mul(p.pos, k); }
        log('rescaled', { factor: PS.fix(k, 4) });
        b = PS.Parts.bounds(parts);
      }
    }
    const scale = Math.max(...b.size);
    const gapTol = PS.clamp(scale * 0.004, 0.0015, 0.012);

    // Face fixes: z-fighting and small gaps.
    let zf = 0, gaps = 0;
    const touched = new Set();
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const P = parts[i], R = parts[j];
      const FA = faces(P), FB = faces(R);
      if (!FA.length || !FB.length) continue;
      for (const A of FA) for (const B of FB) {
        const d = V.dot(A.n, B.n);
        if (Math.abs(d) < 0.9995) continue;
        const dist = V.dot(V.sub(B.c, A.c), A.n);
        const small = volume(A.part) <= volume(B.part) ? A : B, big = small === A ? B : A;
        if (touched.has(small.part.id + ':' + small.axis + ':' + small.sign)) continue;
        if (d > 0 && Math.abs(dist) < 0.0006 && overlap(A, B) > 1e-6) {
          stretch(small.part, small.axis, small.sign, 0.001); zf++;
          touched.add(small.part.id + ':' + small.axis + ':' + small.sign);
        } else if (d < 0 && dist > 0.00005 && dist < gapTol && overlap(A, B) > 1e-6) {
          // A faces B across a thin gap: B lies in front of A, and B faces back toward A.
          if (V.dot(V.sub(A.c, B.c), B.n) <= 0) continue;
          stretch(small.part, small.axis, small.sign, dist); gaps++;
          touched.add(small.part.id + ':' + small.axis + ':' + small.sign);
          void big;
        }
      }
    }
    if (zf) log('z-fighting', { faces: zf });
    if (gaps) log('closed-gaps', { count: gaps, toleranceMm: PS.fix(gapTol * 1000, 1) });

    // Parts hovering just above the ground.
    let landed = 0;
    for (const p of parts) {
      const pb = PS.Parts.bounds([p]);
      if (pb.min[1] > 0.00005 && pb.min[1] < gapTol * 1.5) { p.pos[1] -= pb.min[1]; landed++; }
    }
    if (landed) log('set-on-ground', { count: landed });

    // Origin: stand on y = 0, centred in X and Z.
    b = PS.Parts.bounds(parts);
    const shift = [-b.center[0], -b.min[1], -b.center[2]];
    if (V.len(shift) > 0.0005) { for (const p of parts) p.pos = V.add(p.pos, shift); log('origin', { moved: shift.map((v) => PS.fix(v, 4)) }); }

    // A little wear when the request wants a lived-in look and the build is spotless.
    if (request && request.wear > 0) {
      const eligible = parts.filter((p) => !['glass', 'glow'].includes(p.mat));
      const clean = eligible.filter((p) => !p.wear);
      if (eligible.length && clean.length / eligible.length >= 0.8) { clean.forEach((p) => { p.wear = 1; }); log('added-wear', { parts: clean.length }); }
    }

    // Tidy numbers.
    for (const p of parts) { p.pos = p.pos.map((v) => PS.fix(v, 4)); p.size = p.size.map((v) => PS.fix(v, 4)); p.rot = Q.norm(p.rot).map((v) => PS.fix(v, 6)); }

    if (typeof PS.Cleanup.reviewHook === 'function') {
      try { const r = await PS.Cleanup.reviewHook(parts, request || null); if (Array.isArray(r) && r.length) { parts = r; log('ai-review', {}); } }
      catch (e) { report.notes.push({ kind: 'ai-review-failed', message: String(e && e.message || e) }); }
    }
    report.notes.push({ kind: 'not-handled', items: ['hidden faces between touching parts are kept', 'curved surfaces are not checked for gaps', 'parts are not merged into one mesh'] });
    return { parts, report };
  }

  PS.Cleanup = { run, reviewHook: null, _faces: faces };
})();
