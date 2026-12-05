'use strict';
/*
 * editor.js: selection, touch/mouse/Pencil gestures, the on-screen handles,
 * and the building operations (duplicate, mirror, array, group, ...).
 *
 * Gestures (finger, Pencil or mouse):
 *   tap a part ............ select it (taps again inside a group pick one part)
 *   long-press a part ..... add/remove it from the selection
 *   double-tap a part ..... zoom to it
 *   drag a selected part .. slide it over the ground or onto other parts
 *   drag empty space ...... orbit;  two fingers: pinch to zoom, drag to pan
 *   mouse: right/middle drag pans, wheel zooms
 */
(function () {
  const PS = window.PS, { V, Q } = PS;
  const View = () => PS.View, Doc = () => PS.Doc;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], AXCOL = ['#ff6b5b', '#7ed957', '#5ba8ff'];
  const SNAPS = [0, 0.01, 0.05, 0.1, 0.25, 0.5, 1];

  const E = {
    sel: new Set(), tool: 'move', multi: false, snapStep: 0.05, angleStep: 15, listeners: new Set(),
    brush: { mat: 'wood', color: null, wear: 1 },
    on(fn) { this.listeners.add(fn); }, emit(k) { View().wake(); for (const fn of this.listeners) fn(k); },

    /* ---------- selection ---------- */
    parts() { return [...this.sel].map((id) => Doc().part(id)).filter(Boolean); },
    editable() { return this.parts().filter((p) => !p.locked && !p.hidden); },
    select(ids, add) {
      const next = add ? new Set(this.sel) : new Set();
      for (const id of ids) next.add(id);
      this.sel = next; this._changed();
    },
    toggle(ids) {
      const all = ids.every((id) => this.sel.has(id));
      const next = new Set(this.sel); ids.forEach((id) => (all ? next.delete(id) : next.add(id)));
      this.sel = next; this._changed();
    },
    clear() { if (this.sel.size) { this.sel = new Set(); this._changed(); } },
    groupOf(p) { return p.group ? Doc().parts.filter((q) => q.group === p.group).map((q) => q.id) : [p.id]; },
    _changed() {
      const ids = new Set(Doc().parts.map((p) => p.id));
      for (const id of [...this.sel]) if (!ids.has(id)) this.sel.delete(id);
      View().setSelection(this.sel); this.emit('selection');
    },
    setTool(t) { this.tool = t; this.emit('tool'); },
    snap(v) { return this.snapStep ? Math.round(v / this.snapStep) * this.snapStep : v; },
    snapAngle(deg) { return this.angleStep ? Math.round(deg / this.angleStep) * this.angleStep : deg; },
    cycleSnap() { const i = SNAPS.indexOf(this.snapStep); this.snapStep = SNAPS[(i + 1) % SNAPS.length]; this.emit('snap'); },
    snapLabel() { const s = this.snapStep; return !s ? 'Free' : s < 1 ? Math.round(s * 100) + ' cm' : s + ' m'; },

    /* ---------- adding ---------- */
    /** Puts new parts in front of the camera, resting on the ground or on top of whatever is there. */
    place(parts, opts = {}) {
      const b = PS.Parts.bounds(parts), v = View();
      let at;
      if (opts.onSelected && this.sel.size) {
        const sb = PS.Parts.bounds(this.parts());
        at = [sb.center[0], sb.max[1], sb.center[2]];
      } else if (!Doc().parts.length) at = [0, 0, 0];
      else {
        const r = v.canvasRect(), g = v.groundHit(r.left + r.width / 2, r.top + r.height * 0.55) || v.orbit.target.slice();
        at = [this.snap(g[0]), 0, this.snap(g[2])];
        // Stand on top of anything under that spot.
        const hit = v.pickRay([at[0], 500, at[2]], [0, -1, 0]);
        if (hit && hit.normal[1] > 0.5) at[1] = hit.point[1];
      }
      const shift = [at[0] - b.center[0], at[1] - b.min[1], at[2] - b.center[2]];
      parts.forEach((p) => { p.pos = V.add(p.pos, shift); });
      Doc().edit(() => Doc().parts.push(...parts));
      this.select(parts.map((p) => p.id));
      if (opts.frame) v.frame(parts);
    },
    addShape(shape) {
      const p = PS.Parts.makePart({ shape, mat: this.brush.mat, color: this.brush.color || undefined, wear: this.brush.wear, size: this._fitSize(shape) });
      this.place([p], { onSelected: false });
    },
    _fitSize(shape) {
      // Size new shapes to the current view: tiny props get small parts.
      const d = View().orbit.dist, base = PS.Shapes.DEFAULT_SIZE[shape];
      const k = d < 1.5 ? 0.1 : d < 3 ? 0.25 : d < 7 ? 0.5 : 1;
      return base.map((v) => Math.max(0.01, PS.fix(v * k, 3)));
    },
    addLibraryPart(id) { this.place([PS.Templates.partFromLibrary(id)]); },
    addTemplate(id) { const parts = PS.Templates.instantiate(id); this.place(parts, { frame: true }); },

    /* ---------- operations ---------- */
    remove() {
      const ids = new Set(this.editable().map((p) => p.id));
      if (!ids.size) return 0;
      Doc().edit(() => { Doc().prop.parts = Doc().parts.filter((p) => !ids.has(p.id)); });
      this.clear(); return ids.size;
    },
    _copies(src, fn) {
      const gmap = new Map();
      return src.map((p, i) => { const g = p.group ? (gmap.get(p.group) || gmap.set(p.group, PS.uid('g')).get(p.group)) : null; const c = PS.Parts.clonePart(p, { group: g, locked: false }); fn(c, p, i); return c; });
    },
    duplicate() {
      const src = this.editable(); if (!src.length) return;
      const b = PS.Parts.bounds(src), v = View(), right = [Math.cos(v.orbit.yaw), 0, -Math.sin(v.orbit.yaw)];
      const ax = Math.abs(right[0]) >= Math.abs(right[2]) ? 0 : 2, dir = Math.sign(right[ax]) || 1;
      const off = [0, 0, 0]; off[ax] = dir * Math.max(this.snapStep || 0, this.snap(b.size[ax]) || b.size[ax]);
      const copies = this._copies(src, (c) => { c.pos = V.add(c.pos, off); });
      Doc().edit(() => Doc().parts.push(...copies));
      this.select(copies.map((c) => c.id));
    },
    mirror(axis = 0) {
      const src = this.editable(); if (!src.length) return;
      const b = PS.Parts.bounds(src);
      // Mirror across the prop's centre line if the selection is on one side of it, else across the selection's edge.
      const plane = b.min[axis] >= -1e-4 ? 0 : b.max[axis] <= 1e-4 ? 0 : b.max[axis];
      const Rm = [1, 0, 0, 0, 1, 0, 0, 0, 1]; Rm[axis * 4] = -1;
      const copies = this._copies(src, (c, p) => {
        const sym = PS.Shapes.info(p.shape).sym;
        const Lp = sym === 'xz' ? [0, 0, 1, 0, 1, 0, 1, 0, 0] : [-1, 0, 0, 0, 1, 0, 0, 0, 1];
        c.rot = Q.fromMat3(PS.M3.mul(PS.M3.mul(Rm, Q.toMat3(p.rot)), Lp));
        if (sym === 'xz') c.size = [p.size[2], p.size[1], p.size[0]];
        c.pos = p.pos.slice(); c.pos[axis] = 2 * plane - p.pos[axis];
        c.name = p.name.replace(/\b(left|right|Left|Right|LEFT|RIGHT)\b/g, (w) => ({ left: 'right', right: 'left', Left: 'Right', Right: 'Left', LEFT: 'RIGHT', RIGHT: 'LEFT' })[w]);
      });
      Doc().edit(() => Doc().parts.push(...copies));
      this.select(copies.map((c) => c.id));
    },
    /** axis: 0/1/2 for a straight row, 'circle' for a ring around the prop's centre (Y axis). */
    array(count, axis, gap = 0) {
      const src = this.editable(); if (!src.length || count < 2) return;
      const b = PS.Parts.bounds(src), all = [];
      for (let k = 1; k < count; k++) {
        if (axis === 'circle') {
          const q = Q.axisAngle([0, 1, 0], (360 / count) * k);
          all.push(...this._copies(src, (c, p) => { c.pos = Q.rotate(q, p.pos); c.rot = Q.norm(Q.mul(q, p.rot)); }));
        } else {
          const off = [0, 0, 0]; off[axis] = (b.size[axis] + gap) * k;
          all.push(...this._copies(src, (c, p) => { c.pos = V.add(p.pos, off); }));
        }
      }
      Doc().edit(() => Doc().parts.push(...all));
      this.select([...src.map((p) => p.id), ...all.map((c) => c.id)]);
    },
    rotateBy(deg, axis = [0, 1, 0]) {
      const src = this.editable(); if (!src.length) return;
      const c = PS.Parts.bounds(src).center, q = Q.axisAngle(axis, deg);
      Doc().edit(() => src.forEach((p) => { p.pos = V.add(c, Q.rotate(q, V.sub(p.pos, c))); p.rot = Q.norm(Q.mul(q, p.rot)); }));
    },
    group() {
      const src = this.editable(); if (src.length < 2) return;
      const g = PS.uid('g'); Doc().edit(() => src.forEach((p) => { p.group = g; })); this._changed();
    },
    ungroup() { const src = this.editable(); Doc().edit(() => src.forEach((p) => { p.group = null; })); this._changed(); },
    /** Drops the selection straight down onto whatever is below it (or the ground). */
    drop() {
      const src = this.editable(); if (!src.length) return;
      const ids = new Set(src.map((p) => p.id)), b = PS.Parts.bounds(src);
      let top = 0;
      for (const p of Doc().parts) {
        if (ids.has(p.id) || p.hidden) continue;
        const pb = PS.Parts.bounds([p]);
        if (pb.max[0] > b.min[0] && pb.min[0] < b.max[0] && pb.max[2] > b.min[2] && pb.min[2] < b.max[2] && pb.max[1] <= b.min[1] + 0.005) top = Math.max(top, pb.max[1]);
      }
      const dy = top - b.min[1];
      if (Math.abs(dy) > 1e-5) Doc().edit(() => src.forEach((p) => { p.pos[1] += dy; }));
    },
    paint(ids, brush = this.brush) {
      const set = new Set(ids);
      Doc().edit(() => Doc().parts.forEach((p) => {
        if (!set.has(p.id) || p.locked) return;
        p.mat = brush.mat; p.color = brush.color || PS.Materials.preset(brush.mat).color; p.wear = brush.wear;
        delete p.rough; delete p.metal;
      }));
    },
    centreProp() {
      const parts = Doc().parts; if (!parts.length) return;
      const b = PS.Parts.bounds(parts.filter((p) => !p.hidden)), s = [-b.center[0], -b.min[1], -b.center[2]];
      Doc().edit(() => parts.forEach((p) => { p.pos = V.add(p.pos, s); }));
      View().frame(null);
    },

    /* ---------- gestures ---------- */
    attach(canvas, svg) {
      this.canvas = canvas; this.svg = svg;
      const P = new Map(); let g = null, lastTap = null;
      const pt = (e) => ({ x: e.clientX, y: e.clientY });
      const begin2 = () => {
        if (g && g.kind === 'drag') Doc().cancelDrag();
        clearTimeout(g && g.lp);
        const [a, b] = [...P.values()];
        g = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), m: [(a.x + b.x) / 2, (a.y + b.y) / 2] };
      };
      canvas.addEventListener('pointerdown', (e) => {
        if (View().mode !== 'edit') return;
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        P.set(e.pointerId, pt(e));
        if (P.size === 2) { begin2(); return; }
        if (P.size > 2) return;
        if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) { g = { kind: 'pan', x: e.clientX, y: e.clientY }; return; }
        const hit = View().pick(e.clientX, e.clientY);
        g = { kind: 'pending', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, hit, type: e.pointerType, shift: e.shiftKey, t: performance.now() };
        if (e.pointerType !== 'mouse' && hit) g.lp = setTimeout(() => { if (g && g.kind === 'pending') { g.kind = 'done'; if (!hit.part.locked) this.toggle(this.groupOf(hit.part)); this.emit('longpress'); } }, 480);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!P.has(e.pointerId)) return;
        const prev = P.get(e.pointerId), cur = pt(e); P.set(e.pointerId, cur);
        if (!g) return;
        if (g.kind === 'pinch' && P.size >= 2) {
          const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = [(a.x + b.x) / 2, (a.y + b.y) / 2];
          if (g.d > 10 && d > 10) View().zoomBy(g.d / d);
          View().panBy(m[0] - g.m[0], m[1] - g.m[1]);
          g.d = d; g.m = m; return;
        }
        const dx = cur.x - prev.x, dy = cur.y - prev.y;
        if (g.kind === 'pan') { View().panBy(dx, dy); return; }
        if (g.kind === 'orbit') { View().orbitBy(dx, dy); return; }
        if (g.kind === 'paint') { const h = View().pick(cur.x, cur.y); if (h && !g.done.has(h.part.id)) { g.done.add(h.part.id); this.paint([h.part.id]); } return; }
        if (g.kind === 'drag') { this._dragTo(cur.x, cur.y); return; }
        if (g.kind === 'pending' && Math.hypot(cur.x - g.sx, cur.y - g.sy) > 7) {
          clearTimeout(g.lp);
          const h = g.hit;
          if (h && this.tool === 'paint') { g = { kind: 'paint', done: new Set([h.part.id]) }; this.paint([h.part.id]); }
          else if (h && this.sel.has(h.part.id) && !h.part.locked && this.tool !== 'paint') { this._dragStart(h); this._dragTo(cur.x, cur.y); g = { kind: 'drag' }; }
          else if (e.pointerType === 'mouse' && g.shift) g = { kind: 'pan' };
          else { const ox = cur.x - g.sx, oy = cur.y - g.sy; g = { kind: 'orbit' }; View().orbitBy(ox, oy); }
        }
      });
      const up = (e) => {
        if (!P.has(e.pointerId)) return;
        P.delete(e.pointerId);
        if (!g) return;
        clearTimeout(g.lp);
        if (g.kind === 'pinch') { g = P.size === 1 ? { kind: 'orbit' } : null; return; }
        if (P.size) return;
        if (g.kind === 'drag') Doc().endDrag();
        if (g.kind === 'pending' && e.type === 'pointerup') this._tap(g, lastTap, (t) => { lastTap = t; });
        g = null;
      };
      canvas.addEventListener('pointerup', up);
      canvas.addEventListener('pointercancel', up);
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (View().mode !== 'edit') return;
        // Touchpad pinch arrives as ctrl+wheel: zoom. A two-finger touchpad swipe (small pixel
        // deltas, or any sideways delta) turns the view. A real mouse wheel (big notches) zooms.
        const pad = !e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || (Math.abs(e.deltaY) < 50 && e.deltaY % 1 !== 0) || Math.abs(e.deltaY) < 8);
        if (pad) View().orbitBy(-e.deltaX, -e.deltaY);
        else View().zoomBy(Math.pow(1.0018, e.ctrlKey ? e.deltaY * 4 : e.deltaY));
      }, { passive: false });
      // Stop browser page-zoom (ctrl+wheel, touchpad pinch) and long-press menus on the UI.
      window.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
      document.addEventListener('contextmenu', (e) => { if (!e.target.closest || !e.target.closest('input,textarea')) e.preventDefault(); });
      ['gesturestart', 'gesturechange', 'gestureend'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault()));
      this._buildGizmo();
    },
    _tap(g, lastTap, setLast) {
      const h = g.hit, now = performance.now();
      if (h && lastTap && lastTap.id === h.part.id && now - lastTap.t < 420) { View().frame([h.part]); setLast(null); return; }
      setLast(h ? { id: h.part.id, t: now } : null);
      if (this.tool === 'paint' && h) { this.paint([h.part.id]); return; }
      if (!h) { if (!this.multi) this.clear(); return; }
      const p = h.part;
      if (p.locked) { this.emit('locked'); return; }
      const grp = this.groupOf(p);
      if (this.multi || g.shift) { this.toggle(grp); return; }
      const sameGroup = grp.length > 1 && this.sel.size === grp.length && grp.every((id) => this.sel.has(id));
      if (sameGroup) this.select([p.id]); else this.select(grp);
    },
    _dragStart(hit) {
      Doc().beginDrag();
      const src = this.editable(), b = PS.Parts.bounds(src);
      this._drag = { src, ids: new Set(src.map((p) => p.id)), start: new Map(src.map((p) => [p.id, p.pos.slice()])), b, base: [b.center[0], b.min[1], b.center[2]], grab: hit.point, off: V.sub(hit.point, [b.center[0], b.min[1], b.center[2]]) };
    },
    _dragTo(x, y) {
      const d = this._drag, v = View(); if (!d) return;
      const h = v.pick(x, y, { exclude: d.ids });
      let base, snapAxes = [0, 2];
      if (h && h.normal[1] > 0.6) base = [h.point[0] - d.off[0], h.point[1], h.point[2] - d.off[2]];
      else if (h) {
        const n = V.norm([h.normal[0], 0, h.normal[2]]), ext = Math.abs(n[0]) * d.b.size[0] / 2 + Math.abs(n[2]) * d.b.size[2] / 2;
        const along = [h.point[0] - d.off[0], 0, h.point[2] - d.off[2]];
        // keep the sideways offset, push out along the face normal
        const c = [h.point[0], 0, h.point[2]], rel = V.sub(along, c), perp = V.sub(rel, V.mul(n, V.dot(rel, n)));
        base = V.add(V.add(c, perp), V.mul(n, ext + 0.0005));
        base[1] = Math.max(0, h.point[1] - d.off[1]);
        snapAxes = Math.abs(n[0]) > Math.abs(n[2]) ? [2] : [0];
      } else {
        const gh = v.groundHit(x, y, 0); if (!gh) return;
        // Near the horizon the floor point races away: don't let a part fly off.
        if (V.len(V.sub(gh, v.camera.position)) > Math.max(30, v.orbit.dist * 6)) return;
        base = [gh[0] - d.off[0], 0, gh[2] - d.off[2]];
      }
      const delta = V.sub(base, d.base);
      for (const a of snapAxes) delta[a] = this.snap(delta[a]);
      for (const p of d.src) p.pos = V.add(d.start.get(p.id), delta);
      Doc().live();
    },

    /* ---------- handles (SVG overlay) ---------- */
    _buildGizmo() {
      const s = this.svg;
      s.innerHTML = '';
      const el = (tag, attrs, parent = s) => { const n = document.createElementNS(SVGNS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent.appendChild(n); return n; };
      this._el = el;
      this.gOutline = el('path', { class: 'g-outline' });
      this.gFront = el('g', { class: 'g-front' });
      this.gHandles = el('g', { class: 'g-handles' });
      this.gFrontLabel = el('text', { class: 'g-front-label', 'text-anchor': 'middle' }); this.gFrontLabel.textContent = 'FRONT';
      this._handlePool = [];
    },
    _handle(i) {
      let h = this._handlePool[i];
      if (!h) {
        const g = this._el('g', { class: 'g-h' }, this.gHandles);
        const line = this._el('line', { class: 'g-line' }, g), ring = this._el('path', { class: 'g-ring' }, g), hit = this._el('circle', { r: 26, class: 'g-hit' }, g), dot = this._el('circle', { r: 12, class: 'g-dot' }, g);
        h = { g, line, ring, hit, dot, spec: null };
        hit.addEventListener('pointerdown', (e) => this._handleDown(e, h));
        this._handlePool[i] = h;
      }
      return h;
    },
    drawOverlay() {
      const v = View(), show = v.mode === 'edit';
      const parts = show ? this.parts().filter((p) => !p.hidden) : [];
      // outlines
      let d = '';
      const E12 = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
      // One box around a whole group (or a big selection) keeps the view readable.
      const oneGroup = parts.length > 1 && parts.every((p) => p.group && p.group === parts[0].group);
      let boxes = parts;
      if (oneGroup || parts.length > 24) { const b = PS.Parts.bounds(parts); boxes = [{ pos: b.center, rot: [0, 0, 0, 1], size: b.size.map((x) => x + 0.01) }]; }
      for (const p of boxes) {
        const c = PS.Parts.partCorners(p).map((q) => v.project(q));
        if (c.some((q) => !q)) continue;
        for (const [a, b] of E12) d += `M${c[a].x.toFixed(1)} ${c[a].y.toFixed(1)}L${c[b].x.toFixed(1)} ${c[b].y.toFixed(1)}`;
      }
      this.gOutline.setAttribute('d', d);
      const fl = show && v.project([0, 0, (v.frontZ || 0) - 0.95]);
      if (fl) { this.gFrontLabel.setAttribute('x', fl.x.toFixed(1)); this.gFrontLabel.setAttribute('y', (fl.y + 4).toFixed(1)); this.gFrontLabel.style.display = ''; this.gFrontLabel.style.fontSize = PS.clamp(900 / fl.depth, 9, 15) + 'px'; }
      else this.gFrontLabel.style.display = 'none';
      const specs = show && this.tool !== 'paint' && !this._hdrag ? this._specs() : (this._hdrag ? this._hdrag.specs : []);
      let i = 0;
      for (const sp of specs) {
        const h = this._handle(i++); h.spec = sp; h.g.style.display = '';
        h.g.setAttribute('data-kind', sp.kind);
        h.dot.setAttribute('cx', sp.x); h.dot.setAttribute('cy', sp.y); h.hit.setAttribute('cx', sp.x); h.hit.setAttribute('cy', sp.y);
        h.dot.style.fill = sp.color; h.line.style.stroke = sp.color; h.ring.style.stroke = sp.color;
        if (sp.from) { h.line.setAttribute('x1', sp.from.x); h.line.setAttribute('y1', sp.from.y); h.line.setAttribute('x2', sp.x); h.line.setAttribute('y2', sp.y); h.line.style.display = ''; } else h.line.style.display = 'none';
        if (sp.ring) { h.ring.setAttribute('d', sp.ring); h.ring.style.display = ''; } else h.ring.style.display = 'none';
        h.g.classList.toggle('active', !!(this._hdrag && this._hdrag.spec === sp));
      }
      for (; i < this._handlePool.length; i++) this._handlePool[i].g.style.display = 'none';
    },
    _specs() {
      const v = View(), src = this.editable();
      if (!src.length) return [];
      const b = PS.Parts.bounds(src), pivot = src.length === 1 ? src[0].pos : b.center, o = v.project(pivot);
      if (!o) return [];
      const out = [], R = 78;
      const unit = Math.max(0.05, o.depth * 0.08);
      const screenDir = (from, dir) => { const a = v.project(from), c = v.project(V.add(from, V.mul(dir, unit))); if (!a || !c) return null; const dx = c.x - a.x, dy = c.y - a.y, l = Math.hypot(dx, dy); return l < 4 ? null : { dx: dx / l, dy: dy / l, ppu: l / unit }; };
      if (this.tool === 'move') {
        AXES.forEach((ax, i) => { const s = screenDir(pivot, ax); if (!s) return; out.push({ kind: 'move', axis: i, dir: ax, color: AXCOL[i], from: o, x: o.x + s.dx * R, y: o.y + s.dy * R, s }); });
      } else if (this.tool === 'resize') {
        if (src.length === 1) {
          const p = src[0];
          for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) {
            const ax = Q.rotate(p.rot, AXES[a]), fc = V.add(p.pos, V.mul(ax, (sg * p.size[a]) / 2)), q = v.project(fc), s = screenDir(fc, V.mul(ax, sg));
            if (!q || !s) continue;
            out.push({ kind: 'size', axis: a, sign: sg, part: p.id, color: AXCOL[a], from: q, x: q.x + s.dx * 34, y: q.y + s.dy * 34, s });
          }
        } else {
          const q = v.project(b.max); if (q) out.push({ kind: 'scale', color: '#f2c14e', x: q.x + 26, y: q.y - 26, from: q, pivot: [b.center[0], b.min[1], b.center[2]] });
        }
      } else if (this.tool === 'rotate') {
        const toViewer = V.mul(v.camera.forward, -1);
        AXES.forEach((ax, i) => {
          const facing = V.dot(ax, toViewer);
          const u = V.norm(V.cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), w = V.cross(ax, u);
          const rw = (R / Math.max(1, v.project(V.add(pivot, V.mul(u, unit))) ? Math.hypot(v.project(V.add(pivot, V.mul(u, unit))).x - o.x, v.project(V.add(pivot, V.mul(u, unit))).y - o.y) / unit : 1)) * 0.95;
          let ring = '', best = null;
          for (let k = 0; k <= 48; k++) {
            const t = (k / 48) * Math.PI * 2, wp = V.add(pivot, V.add(V.mul(u, Math.cos(t) * rw), V.mul(w, Math.sin(t) * rw))), q = v.project(wp);
            if (!q) continue;
            ring += (ring ? 'L' : 'M') + q.x.toFixed(1) + ' ' + q.y.toFixed(1);
            const score = -q.y * 0.6 + q.x * (i === 1 ? 1 : i === 0 ? -0.3 : 0.4);
            if (!best || score > best.score) best = { score, q };
          }
          if (!best || Math.abs(facing) < 0.12) return;
          out.push({ kind: 'rotate', axis: i, dir: ax, color: AXCOL[i], ring, x: best.q.x, y: best.q.y, o, facing });
        });
      }
      return out;
    },
    _handleDown(e, h) {
      e.preventDefault(); e.stopPropagation();
      const sp = h.spec, src = this.editable(); if (!sp || !src.length) return;
      const target = e.currentTarget;
      try { target.setPointerCapture(e.pointerId); } catch (_) {}
      Doc().beginDrag();
      const st = { spec: sp, specs: this._specs(), x: e.clientX, y: e.clientY, start: new Map(src.map((p) => [p.id, JSON.parse(JSON.stringify(p))])), src, pivot: src.length === 1 ? src[0].pos.slice() : PS.Parts.bounds(src).center };
      const r = View().canvasRect();
      if (sp.kind === 'rotate') st.a0 = Math.atan2(e.clientY - r.top - sp.o.y, e.clientX - r.left - sp.o.x);
      this._hdrag = st;
      const move = (ev) => {
        const dx = ev.clientX - st.x, dy = ev.clientY - st.y;
        if (sp.kind === 'move') {
          const amt = this.snap((dx * sp.s.dx + dy * sp.s.dy) / sp.s.ppu);
          st.src.forEach((p) => { const s0 = st.start.get(p.id); p.pos = s0.pos.slice(); p.pos[sp.axis] += amt; });
        } else if (sp.kind === 'size') {
          const p = st.src.find((q) => q.id === sp.part), s0 = st.start.get(sp.part);
          const s0a = s0.size[sp.axis];
          let ns = s0a + this.snap((dx * sp.s.dx + dy * sp.s.dy) / sp.s.ppu);
          ns = Math.max(Math.min(s0a, this.snapStep || 0.005), 0.002, ns);
          const dsz = ns - s0.size[sp.axis]; p.size = s0.size.slice(); p.size[sp.axis] = ns;
          p.pos = V.add(s0.pos, V.mul(Q.rotate(s0.rot, AXES[sp.axis]), (sp.sign * dsz) / 2));
        } else if (sp.kind === 'scale') {
          const f = Math.max(0.05, 1 + (dx - dy) / 220);
          st.src.forEach((p) => { const s0 = st.start.get(p.id); p.size = s0.size.map((v) => Math.max(0.002, v * f)); p.pos = V.add(sp.pivot, V.mul(V.sub(s0.pos, sp.pivot), f)); });
        } else if (sp.kind === 'rotate') {
          const a = Math.atan2(ev.clientY - r.top - sp.o.y, ev.clientX - r.left - sp.o.x);
          let deg = ((a - st.a0) * 180) / Math.PI; deg = ((deg + 540) % 360) - 180;
          st.acc = (st.acc || 0) + deg; st.a0 = a;
          const ang = this.snapAngle(-st.acc * Math.sign(sp.facing));
          const q = Q.axisAngle(sp.dir, ang);
          st.src.forEach((p) => { const s0 = st.start.get(p.id); p.pos = V.add(st.pivot, Q.rotate(q, V.sub(s0.pos, st.pivot))); p.rot = Q.norm(Q.mul(q, s0.rot)); });
          st.angle = ang;
        }
        Doc().live(); this.emit('handle');
      };
      const end = () => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', end); target.removeEventListener('pointercancel', end); this._hdrag = null; Doc().endDrag(); this.emit('handle-end'); };
      target.addEventListener('pointermove', move); target.addEventListener('pointerup', end); target.addEventListener('pointercancel', end);
    },
  };
  PS.Editor = E;
})();
