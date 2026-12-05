'use strict';
/*
 * doc.js: the prop being edited, undo/redo, local storage and the request queue.
 *
 * Part: { id, name, shape, size:[w,h,d] metres, pos:[x,y,z], rot:[x,y,z,w],
 *         mat, color, wear, seed, group, hidden, locked }
 * Prop: { id, name, parts:[...], created, updated }
 */
(function () {
  const PS = window.PS;

  /* ---------- storage: IndexedDB with a localStorage fallback ---------- */
  const Store = {
    db: null,
    async open() {
      if (this.db || this._failed) return;
      try {
        this.db = await new Promise((res, rej) => {
          const r = indexedDB.open('PortCalderPropStudio', 2);
          r.onupgradeneeded = () => {
            const db = r.result;
            if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects');
            if (!db.objectStoreNames.contains('props')) db.createObjectStore('props');
            if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
          };
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
          r.onblocked = () => rej(new Error('blocked'));
        });
      } catch (_) { this._failed = true; this.db = null; }
    },
    _req(store, mode, fn) {
      return new Promise((res, rej) => {
        const tx = this.db.transaction(store, mode), r = fn(tx.objectStore(store));
        tx.oncomplete = () => res(r && r.result);
        tx.onerror = tx.onabort = () => rej(tx.error);
      });
    },
    async get(store, key) {
      await this.open();
      if (!this.db) { try { return JSON.parse(localStorage.getItem('pcps:' + store + ':' + key)); } catch (_) { return null; } }
      return this._req(store, 'readonly', (s) => s.get(key));
    },
    async put(store, key, value) {
      await this.open();
      if (!this.db) { try { localStorage.setItem('pcps:' + store + ':' + key, JSON.stringify(value)); } catch (_) {} return; }
      return this._req(store, 'readwrite', (s) => s.put(value, key));
    },
    async del(store, key) {
      await this.open();
      if (!this.db) { localStorage.removeItem('pcps:' + store + ':' + key); return; }
      return this._req(store, 'readwrite', (s) => s.delete(key));
    },
    async keys(store) {
      await this.open();
      if (!this.db) { const p = 'pcps:' + store + ':'; return Object.keys(localStorage).filter((k) => k.startsWith(p)).map((k) => k.slice(p.length)); }
      return this._req(store, 'readonly', (s) => s.getAllKeys());
    },
  };
  PS.Store = Store;

  /* ---------- parts ---------- */
  function makePart(o = {}) {
    const shape = PS.Shapes.ids.includes(o.shape) ? o.shape : 'box';
    const pre = PS.Materials.preset(o.mat || 'plain');
    return {
      id: o.id || PS.uid('p'), name: o.name || PS.Shapes.info(shape).label, shape,
      size: (o.size || PS.Shapes.DEFAULT_SIZE[shape]).map((v) => Math.max(0.005, +v || 1)),
      pos: (o.pos || [0, 0, 0]).map((v) => +v || 0), rot: o.rot && o.rot.length === 4 ? PS.Q.norm(o.rot.map(Number)) : PS.Q.ident(),
      mat: pre.id, color: o.color || pre.color, wear: PS.clamp(o.wear | 0, 0, 2), seed: o.seed || (1 + Math.floor(Math.random() * 9999)),
      group: o.group || null, hidden: !!o.hidden, locked: !!o.locked,
    };
  }
  const clonePart = (p, over = {}) => Object.assign(JSON.parse(JSON.stringify(p)), { id: PS.uid('p') }, over);

  /** World-space corners and axis-aligned bounds of a part's oriented box. */
  function partCorners(p) {
    const h = p.size.map((v) => v / 2), out = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) out.push(PS.V.add(p.pos, PS.Q.rotate(p.rot, [sx * h[0], sy * h[1], sz * h[2]])));
    return out;
  }
  function bounds(parts) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of parts) for (const c of partCorners(p)) for (let i = 0; i < 3; i++) { if (c[i] < mn[i]) mn[i] = c[i]; if (c[i] > mx[i]) mx[i] = c[i]; }
    if (!parts.length) return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0] };
    return { min: mn, max: mx, size: mx.map((v, i) => v - mn[i]), center: mx.map((v, i) => (v + mn[i]) / 2) };
  }

  /* ---------- the open document ---------- */
  const Doc = {
    prop: null, history: [], future: [], listeners: new Set(), _dragSnap: null, _saveTimer: 0, saved: true,
    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    emit(kind) { for (const fn of this.listeners) fn(kind); },
    get parts() { return this.prop ? this.prop.parts : []; },
    part(id) { return this.parts.find((p) => p.id === id); },
    load(prop) { this.prop = prop; this.history = []; this.future = []; this.saved = true; this.emit('load'); },
    _snap() { return JSON.stringify(this.prop.parts); },
    /** Run fn as one undoable step. */
    edit(fn) {
      const before = this._snap();
      const r = fn();
      if (this._snap() !== before) { this.history.push(before); if (this.history.length > 100) this.history.shift(); this.future = []; this.changed(); }
      return r;
    },
    beginDrag() { if (!this._dragSnap) this._dragSnap = this._snap(); },
    endDrag() {
      const s = this._dragSnap; this._dragSnap = null;
      if (s && s !== this._snap()) { this.history.push(s); this.future = []; this.changed(); }
    },
    cancelDrag() { if (this._dragSnap) { this.prop.parts = JSON.parse(this._dragSnap); this._dragSnap = null; this.emit('parts'); } },
    live() { this.emit('parts'); },
    undo() { if (!this.history.length) return false; this.future.push(this._snap()); this.prop.parts = JSON.parse(this.history.pop()); this.changed(); return true; },
    redo() { if (!this.future.length) return false; this.history.push(this._snap()); this.prop.parts = JSON.parse(this.future.pop()); this.changed(); return true; },
    changed() { this.saved = false; this.emit('parts'); this.scheduleSave(); },
    rename(name) { this.prop.name = String(name || 'Untitled prop').slice(0, 60); this.saved = false; this.emit('meta'); this.scheduleSave(); },
    scheduleSave() { clearTimeout(this._saveTimer); this._saveTimer = setTimeout(() => this.save(), 500); },
    async save() {
      clearTimeout(this._saveTimer);
      if (!this.prop) return;
      this.prop.updated = Date.now();
      try { await Store.put('props', this.prop.id, this.prop); await Store.put('meta', 'lastProp', this.prop.id); this.saved = true; this.emit('saved'); }
      catch (_) { this.emit('savefail'); }
    },
  };

  function newProp(name, id) { return { id: id || PS.uid('prop'), name: name || 'Untitled prop', parts: [], created: Date.now(), updated: Date.now() }; }
  async function listProps() {
    const keys = await Store.keys('props'), out = [];
    for (const k of keys) { const p = await Store.get('props', k); if (p) out.push({ id: p.id, name: p.name, parts: p.parts.length, updated: p.updated || 0 }); }
    return out.sort((a, b) => b.updated - a.updated);
  }

  /* ---------- request queue ---------- */
  const Queue = {
    data: null,
    async load() {
      this.data = (await Store.get('meta', 'queue')) || null;
      if (!this.data) { this.data = { title: '', items: [] }; this.merge(PS.SEED_QUEUE || { items: [] }); await this.save(); }
      return this.data;
    },
    save() { return Store.put('meta', 'queue', this.data); },
    /** Add new requests from a queue file; keeps progress on items already here. */
    merge(file) {
      if (!file || !Array.isArray(file.items)) throw new Error('Not a request list');
      if (file.title) this.data.title = String(file.title);
      let added = 0;
      for (const raw of file.items) {
        if (!raw || !raw.name) continue;
        const id = String(raw.id || PS.slug(raw.name));
        const keep = this.data.items.find((i) => i.id === id);
        const item = {
          id, name: String(raw.name), desc: String(raw.desc || ''), size: String(raw.size || ''), notes: String(raw.notes || ''),
          intent: String(raw.intent || ''), target: Array.isArray(raw.target) ? raw.target.map(Number) : null,
          category: String(raw.category || ''), wear: raw.wear != null ? raw.wear | 0 : null,
          status: keep ? keep.status : 'todo', propId: keep ? keep.propId : null,
        };
        if (keep) {
          // Only update what the new list actually says; keep progress and anything it leaves out.
          for (const k of ['name', 'desc', 'size', 'notes', 'intent', 'target', 'category', 'wear']) if (raw[k] != null) keep[k] = item[k];
        } else { this.data.items.push(item); added++; }
      }
      return added;
    },
    item(id) { return this.data && this.data.items.find((i) => i.id === id); },
    itemForProp(propId) { return this.data && this.data.items.find((i) => i.propId === propId); },
  };

  PS.Doc = Doc; PS.Queue = Queue;
  PS.Parts = { makePart, clonePart, partCorners, bounds, newProp, listProps };
})();
