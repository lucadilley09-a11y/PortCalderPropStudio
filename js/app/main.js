'use strict';
/*
 * main.js: screen layout and wiring. Panels are built on demand so the
 * workspace stays clear: one bottom sheet (Add, Paint, Menu) or one side
 * panel (Details, Requests) at a time.
 */
(function () {
  const PS = window.PS, { Doc, Editor: Ed, View, Queue, Store } = PS;
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const h = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const k in attrs) {
      const v = attrs[k];
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'html') n.innerHTML = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v === true) n.setAttribute(k, ''); else if (v != null && v !== false) n.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(c));
    return n;
  };
  const icon = (id) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + id); s.append(u); return s; };
  function toast(msg, ms = 1900) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); }
  PS.toast = toast;
  const fmtSize = (s) => s.map((v) => (v < 1 ? PS.fmt(v, 2) : PS.fmt(v, 2))).join(' × ') + ' m';

  /* ---------- boot ---------- */
  async function boot() {
    try { View.init($('#view')); }
    catch (e) { const f = $('#fatal'); f.hidden = false; f.textContent = 'Prop Studio needs WebGL2, which this browser could not start. ' + (e.message || ''); return; }
    Ed.attach($('#view'), $('#gizmo'));
    View.onFrame = () => Ed.drawOverlay();
    wireBars(); wireKeys(); wireWalk(); wireFiles();
    Doc.on(onDoc); Ed.on(onEditor);
    await Queue.load();
    await migrateOld();
    const last = await Store.get('meta', 'lastProp');
    let prop = last ? await Store.get('props', last) : null;
    const first = !(await Store.get('meta', 'seenIntro'));
    if (!prop) prop = PS.Parts.newProp('My first prop');
    openProp(prop, true);
    if (first) { Store.put('meta', 'seenIntro', 1); setTimeout(() => showQueue(), 400); hint('Tap Add to place parts. Drag empty space to look around, pinch to zoom.', 6000); }
    const q = new URLSearchParams(location.search).get('queue');
    if (q) loadQueueUrl(q);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
    window.addEventListener('beforeunload', () => { if (!Doc.saved) Doc.save(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && !Doc.saved) Doc.save(); });
  }

  async function migrateOld() {
    // The previous version kept one autosave in 'projects'/'autosave'. Bring it over once.
    if (await Store.get('meta', 'migrated')) return;
    await Store.put('meta', 'migrated', 1);
    try {
      const old = await Store.get('projects', 'autosave');
      if (Array.isArray(old) && old.length) {
        const { parts } = PS.GLB.fromLegacy(old);
        if (parts.length) { const p = PS.Parts.newProp('Old build (recovered)'); p.parts = parts; await Store.put('props', p.id, p); }
      }
    } catch (_) {}
  }

  function openProp(prop, instant) {
    if (Doc.prop && !Doc.saved) Doc.save();
    Doc.load(prop); Ed.clear(); View.frame(null, instant);
    Store.put('meta', 'lastProp', prop.id);
    updateTitle(); updateBrief();
  }

  /* ---------- reacting to changes ---------- */
  function onDoc(kind) {
    if (kind === 'parts' || kind === 'load' || kind === 'meta' || kind === 'saved' || kind === 'savefail') updateTitle();
    if (kind === 'savefail') toast('Could not save on this device. Use Menu > Save project file.');
    if (kind === 'parts') { Ed._changed(); refreshDetails(); markStarted(); }
  }
  function onEditor(kind) {
    if (kind === 'selection') { updateCtx(); refreshDetails(); }
    if (kind === 'tool') { $$('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === Ed.tool)); toolHint(); if (Ed.tool === 'paint') openPaint(); else if (sheetKind === 'paint') closeSheet(); }
    if (kind === 'snap') $('#snapLabel').textContent = Ed.snapLabel();
    if (kind === 'locked') toast('That part is locked. Unlock it in Details.');
    if (kind === 'longpress') { updateCtx(); toast(Ed.sel.size + ' selected'); }
    if (kind === 'handle') liveHandleHint();
    if (kind === 'handle-end') { hint(''); refreshDetails(); }
  }
  function updateTitle() {
    if (!Doc.prop) return;
    $('#propName').textContent = Doc.prop.name;
    const vis = Doc.parts.filter((p) => !p.hidden), b = PS.Parts.bounds(vis);
    const sub = $('#propSub'); sub.textContent = '';
    sub.append(vis.length ? fmtSize(b.size) + ' · ' + vis.length + (vis.length === 1 ? ' part' : ' parts') : 'Empty: tap Add');
    if (!Doc.saved) sub.append(h('span', { class: 'dirty', text: ' ·' }));
    $('#bUndo').disabled = !Doc.history.length; $('#bRedo').disabled = !Doc.future.length;
  }
  function updateBrief() {
    const it = Doc.prop && Queue.itemForProp(Doc.prop.id), el = $('#brief');
    if (!it || briefClosed.has(it.id)) { el.hidden = true; return; }
    el.innerHTML = '';
    el.append(h('button', { class: 'x', text: '×', 'aria-label': 'Hide', onclick: () => { briefClosed.add(it.id); el.hidden = true; } }), h('b', { text: it.name + ': ' }), it.desc + ' ', h('br'), h('span', { class: 'muted', text: [it.size, it.notes].filter(Boolean).join('. ') }));
    el.hidden = false;
  }
  const briefClosed = new Set();
  function markStarted() {
    const it = Doc.prop && Queue.itemForProp(Doc.prop.id);
    if (it && it.status === 'todo' && Doc.parts.length) { it.status = 'doing'; Queue.save(); }
  }
  function updateCtx() {
    const n = Ed.sel.size, c = $('#ctx');
    c.hidden = !n || View.mode !== 'edit';
    if (!n) return;
    const parts = Ed.parts(), grouped = parts.length > 1 && parts.every((p) => p.group && p.group === parts[0].group);
    const gb = c.querySelector('[data-op="group"]');
    gb.querySelector('use').setAttribute('href', grouped ? '#i-ungroup' : '#i-group');
    gb.querySelector('span').textContent = grouped ? 'Ungroup' : 'Group';
    gb.disabled = !grouped && n < 2;
  }
  function toolHint() {
    const t = { move: 'Drag a selected part to slide it, or pull the coloured arrows.', resize: 'Pull a dot to stretch that side. Several parts: pull the yellow dot.', rotate: 'Drag a dot around its ring to turn.', paint: 'Pick a finish, then tap or brush over parts to paint them.' }[Ed.tool];
    hint(t, 3200);
  }
  function hint(text, ms) {
    const el = $('#hint'); clearTimeout(hint.t);
    if (!text) { el.hidden = true; return; }
    el.textContent = text; el.hidden = false;
    if (ms) hint.t = setTimeout(() => { el.hidden = true; }, ms);
  }
  function liveHandleHint() {
    const ps = Ed.parts();
    if (Ed._hdrag && Ed._hdrag.spec.kind === 'rotate') { hint(Math.round(Ed._hdrag.angle || 0) + '°'); return; }
    if (ps.length === 1) { const p = ps[0]; hint(Ed.tool === 'resize' ? fmtSize(p.size) : p.pos.map((v) => PS.fmt(v)).join(', ')); }
    else hint(fmtSize(PS.Parts.bounds(ps).size));
  }

  /* ---------- top and bottom bars ---------- */
  function wireBars() {
    $('#bUndo').onclick = () => { if (Doc.undo()) toast('Undone', 900); };
    $('#bRedo').onclick = () => { if (Doc.redo()) toast('Redone', 900); };
    $('#bFrame').onclick = () => View.frame(Ed.sel.size ? Ed.parts() : null);
    $('#bWalk').onclick = () => startWalk();
    $('#bMenu').onclick = () => (sheetKind === 'menu' ? closeSheet() : openMenu());
    $('#bTitle').onclick = () => (panelKind === 'queue' ? closePanel() : showQueue());
    $('#bAdd').onclick = () => (sheetKind === 'add' ? closeSheet() : openAdd());
    $$('[data-tool]').forEach((b) => (b.onclick = () => { Ed.setTool(Ed.tool === b.dataset.tool && b.dataset.tool === 'paint' ? 'move' : b.dataset.tool); }));
    $('#bSnap').onclick = () => { Ed.cycleSnap(); toast('Snap: ' + Ed.snapLabel(), 900); };
    $('#bMulti').onclick = () => { Ed.multi = !Ed.multi; $('#bMulti').classList.toggle('on', Ed.multi); toast(Ed.multi ? 'Multi-select on: tap parts to add or remove them' : 'Multi-select off', 1500); };
    $$('#ctx [data-op]').forEach((b) => (b.onclick = (e) => op(b.dataset.op, b, e)));
    $('#sheetClose').onclick = closeSheet; $('#panelClose').onclick = closePanel;
    Ed.setTool('move'); $('#snapLabel').textContent = Ed.snapLabel();
    document.addEventListener('pointerdown', (e) => { const p = $('#pop'); if (!p.hidden && !p.contains(e.target) && !e.target.closest('[data-op]')) p.hidden = true; }, true);
  }
  function op(name, btn) {
    switch (name) {
      case 'duplicate': Ed.duplicate(); toast('Copied', 900); break;
      case 'mirror': popMirror(btn); break;
      case 'array': popArray(btn); break;
      case 'rot90': Ed.rotateBy(90); break;
      case 'drop': Ed.drop(); break;
      case 'group': { const ps = Ed.parts(); const grouped = ps.length > 1 && ps.every((p) => p.group && p.group === ps[0].group); if (grouped) { Ed.ungroup(); toast('Ungrouped', 900); } else { Ed.group(); toast('Grouped: tap any part to pick the whole group', 1800); } updateCtx(); break; }
      case 'details': panelKind === 'details' ? closePanel() : showDetails(); break;
      case 'delete': { const n = Ed.remove(); if (n) toast(n === 1 ? 'Deleted (Undo brings it back)' : n + ' parts deleted (Undo brings them back)', 1600); break; }
    }
  }
  function placePop(btn, el) {
    const p = $('#pop'); p.innerHTML = ''; p.append(el); p.hidden = false;
    const r = btn.getBoundingClientRect(), w = p.offsetWidth, hh = p.offsetHeight;
    p.style.left = PS.clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
    p.style.top = Math.max(8, r.top - hh - 10) + 'px';
  }
  function popMirror(btn) {
    const go = (a, label) => () => { Ed.mirror(a); $('#pop').hidden = true; toast('Mirrored ' + label, 900); };
    placePop(btn, h('div', {}, h('div', { class: 'label', text: 'Mirror a copy across' }),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: go(0, 'left/right'), text: 'Left ↔ Right' }), h('button', { class: 'btn', onclick: go(2, 'front/back'), text: 'Front ↔ Back' }), h('button', { class: 'btn', onclick: go(1, 'up/down'), text: 'Up ↕ Down' }))));
  }
  const arr = { count: 3, axis: 0, gap: 0 };
  function popArray(btn) {
    const out = h('output', { text: arr.count }), gapOut = h('output', { text: Math.round(arr.gap * 100) + ' cm' });
    const seg = h('div', { class: 'seg' }, ...[[0, 'Sideways'], [2, 'Back'], [1, 'Up'], ['circle', 'Circle']].map(([a, l]) => h('button', { class: arr.axis === a ? 'sel' : '', text: l, onclick: (e) => { arr.axis = a; [...seg.children].forEach((c) => c.classList.toggle('sel', c === e.currentTarget)); } })));
    const step = (k, d, o, f) => h('div', { class: 'stepper' }, h('button', { text: '−', onclick: () => { arr[k] = Math.max(k === 'count' ? 2 : 0, PS.fix(arr[k] - d, 3)); o.textContent = f(arr[k]); } }), o, h('button', { text: '+', onclick: () => { arr[k] = Math.min(k === 'count' ? 64 : 5, PS.fix(arr[k] + d, 3)); o.textContent = f(arr[k]); } }));
    placePop(btn, h('div', {}, h('div', { class: 'label', text: 'How many in total' }), step('count', 1, out, (v) => v),
      h('div', { class: 'label', text: 'Direction' }), seg,
      h('div', { class: 'label', text: 'Gap between' }), step('gap', 0.05, gapOut, (v) => Math.round(v * 100) + ' cm'),
      h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn primary wide', text: 'Make row', onclick: () => { Ed.array(arr.count, arr.axis, arr.gap); $('#pop').hidden = true; } }))));
  }

  /* ---------- bottom sheet ---------- */
  let sheetKind = null;
  function openSheet(kind, tabs, render) {
    closePanel();
    $('#sheet').classList.remove('compact');
    sheetKind = kind; const s = $('#sheet'); s.hidden = false; $('#pop').hidden = true;
    const tabsEl = $('#sheetTabs'); tabsEl.innerHTML = '';
    if (typeof tabs === 'string') tabsEl.append(h('div', { class: 'sheet-title', text: tabs }));
    else tabs.forEach((t, i) => tabsEl.append(h('button', { class: 'tab' + (i === 0 ? ' active' : ''), text: t.label, onclick: (e) => { [...tabsEl.children].forEach((c) => c.classList.toggle('active', c === e.currentTarget)); render(t.id); } })));
    render(typeof tabs === 'string' ? null : (tabs.find((t) => t.active) || tabs[0]).id);
    if (typeof tabs !== 'string') { const a = tabs.findIndex((t) => t.active); if (a > 0) [...tabsEl.children].forEach((c, i) => c.classList.toggle('active', i === a)); }
  }
  function closeSheet() { $('#sheet').hidden = true; if (sheetKind === 'paint' && Ed.tool === 'paint') Ed.setTool('move'); sheetKind = null; }
  function body() { const b = $('#sheetBody'); b.innerHTML = ''; b.scrollTop = 0; return b; }
  function tile(label, thumbKey, partsFn, onclick, sel) {
    const img = h('div', { class: 'ph' }), t = h('button', { class: 'tile' + (sel ? ' sel' : ''), onclick }, img, h('span', { text: label }));
    PS.Thumbs.get(thumbKey, partsFn, (url) => { if (url) { const i = h('img', { src: url, alt: '' }); img.replaceWith(i); } });
    return t;
  }
  let addTab = 'shapes';
  function openAdd() {
    openSheet('add', [{ id: 'shapes', label: 'Shapes', active: addTab === 'shapes' }, { id: 'parts', label: 'Parts', active: addTab === 'parts' }, { id: 'templates', label: 'Ready-made', active: addTab === 'templates' }], (tab) => {
      addTab = tab; const b = body(), g = h('div', { class: 'grid' });
      if (tab === 'shapes') {
        PS.Shapes.LIST.forEach((s) => g.append(tile(s.label, 'shape:' + s.id, () => [PS.Parts.makePart({ shape: s.id, mat: 'plain', color: '#c9c3b6', seed: 5 })], () => { Ed.addShape(s.id); afterAdd(); })));
        b.append(h('div', { class: 'muted', style: 'margin:2px 2px 10px', text: 'New parts use the last finish you painted with. Grid squares are 1 m.' }), g);
      } else if (tab === 'parts') {
        PS.Templates.PARTS.forEach((e) => g.append(tile(e.label, 'part:' + e.id, () => [PS.Templates.partFromLibrary(e.id)], () => { Ed.addLibraryPart(e.id); afterAdd(); })));
        b.append(g);
      } else {
        PS.Templates.TEMPLATES.forEach((t) => g.append(tile(t.label, 'tpl:' + t.id, () => PS.Templates.instantiate(t.id), () => { Ed.addTemplate(t.id); closeSheet(); toast(t.label + ' added as a group. Tap a part twice to pick just that part.', 2600); })));
        b.append(h('div', { class: 'muted', style: 'margin:2px 2px 10px', text: 'Starting points. They drop in as one group you can change.' }), g);
      }
    });
  }
  function afterAdd() { if (innerWidth < 720 || innerHeight < 600) closeSheet(); }

  function openPaint() {
    openSheet('paint', 'Paint', () => {
      $('#sheet').classList.add('compact');
      const b = body(), g = h('div', { class: 'hrow' });
      const sync = () => { if (Ed.sel.size && Ed.tool !== 'paint') Ed.paint([...Ed.sel]); };
      const apply = () => { if (Ed.sel.size) Ed.paint([...Ed.sel]); };
      PS.Materials.PRESETS.forEach((p) => g.append(tile(p.label, 'mat:' + p.id, () => [PS.Parts.makePart({ shape: 'bevel', size: [1, 1, 1], mat: p.id, wear: 1 })], (e) => {
        Ed.brush.mat = p.id; Ed.brush.color = null; [...g.children].forEach((c) => c.classList.toggle('sel', c === e.currentTarget)); paintSw();
        apply();
      }, Ed.brush.mat === p.id)));
      const sws = h('div', { class: 'swatches hrow' });
      const paintSw = () => {
        sws.innerHTML = '';
        const cur = Ed.brush.color || PS.Materials.preset(Ed.brush.mat).color;
        const def = PS.Materials.preset(Ed.brush.mat).color;
        [def, ...PS.Materials.PALETTE.filter((c) => c !== def)].forEach((c, i) => sws.append(h('button', { class: 'sw' + (c === cur ? ' sel' : ''), style: 'background:' + c, title: i === 0 ? 'Natural colour' : c, onclick: () => { Ed.brush.color = i === 0 ? null : c; paintSw(); apply(); } })));
        const inp = h('input', { type: 'color', value: cur, oninput: (e) => { Ed.brush.color = e.target.value; apply(); }, onchange: paintSw });
        sws.append(h('label', { class: 'sw custom', title: 'Any colour' }, inp));
      };
      paintSw();
      const wear = h('div', { class: 'seg' }, ...['Clean', 'Worn', 'Grimy'].map((l, i) => h('button', { class: Ed.brush.wear === i ? 'sel' : '', text: l, onclick: (e) => { Ed.brush.wear = i; [...wear.children].forEach((c) => c.classList.toggle('sel', c === e.currentTarget)); apply(); } })));
      b.append(h('div', { class: 'muted intro', style: 'margin:2px 2px 6px', text: Ed.sel.size ? 'Changes apply to the selected parts. With the Paint tool you can also tap or brush over parts.' : 'Pick a finish, then tap or brush over parts.' }),
        h('div', { class: 'label', text: 'Wear' }), wear, h('div', { class: 'label', text: 'Colour' }), sws, h('div', { class: 'label', text: 'Finish' }), g);
      void sync;
    });
  }

  function openMenu() {
    openSheet('menu', 'Menu', () => {
      const b = body(), L = h('div', { class: 'menu-list' });
      const mi = (ic, title, sub, fn, kbd) => L.append(h('button', { class: 'mi', onclick: () => { closeSheet(); fn(); } }, icon(ic), h('div', {}, title, sub ? h('small', { text: sub }) : null), kbd ? h('span', { class: 'kbd', text: kbd }) : null));
      mi('down', 'Export this prop (.glb)', 'For Godot: metres, materials and textures included', () => exportOne(), 'Ctrl+E');
      mi('list', 'Requests and props', 'Pick what to build, tick off finished ones, export them all', showQueue);
      mi('plus', 'New empty prop', null, () => newProp());
      mi('sliders', 'Rename this prop', null, () => { Ed.clear(); showDetails(); setTimeout(() => { const i = $('#panelBody input'); if (i) { i.focus(); i.select(); } }, 50); });
      mi('file', 'Open a file', '.pcps project, a .glb made here, or a request list (.json)', () => $('#fileOpen').click(), 'Ctrl+O');
      mi('file', 'Save project file (.pcps)', 'A backup you can open again later', saveProject, 'Ctrl+S');
      mi('target', 'Stand it on the centre', 'Moves the whole prop so it stands on the cross', () => Ed.centreProp());
      mi('person', (View.showFigure ? 'Hide' : 'Show') + ' the 1.8 m person', 'For checking scale', () => { View.showFigure = !View.showFigure; View._placeFigure(); });
      mi('sun', 'Lighting: ' + { day: 'Sunny', overcast: 'Overcast', dusk: 'Dusk' }[View.light], 'Tap to switch: sunny, overcast, dusk', () => { const n = { day: 'overcast', overcast: 'dusk', dusk: 'day' }[View.light]; View.setLight(n); toast({ day: 'Sunny', overcast: 'Overcast', dusk: 'Dusk' }[n] + ' light', 900); });
      mi('help', 'How it works', 'Gestures and shortcuts', showHelp);
      b.append(L);
    });
  }
  function showHelp() {
    openSheet('help', 'How it works', () => {
      const b = body();
      const rows = [
        ['Look around', 'Drag empty space. Two fingers: pinch to zoom, drag to slide the view. Mouse: right-drag slides, wheel zooms. Touchpad: two-finger swipe turns, pinch zooms.'],
        ['Select', 'Tap a part. Long-press (or Shift+click, or Multi) to pick several. Tap empty space to let go. Double-tap to zoom to a part.'],
        ['Move', 'Drag a selected part: it slides over the floor and sits on top of, or against, other parts. The coloured arrows move it along one direction (green is up).'],
        ['Size and turn', 'Size: pull a dot to stretch that side. Turn: drag a dot round its ring. The magnet button sets the snap step.'],
        ['Groups', 'Ready-made props come grouped. Tap once for the group, tap again for one part.'],
        ['Requests', 'Tap the prop name (top left) to see what to build. Tick a request when it is done, then Export finished to get one file with all of them.'],
        ['Keyboard', '1-4 tools · Ctrl+Z / Ctrl+Y undo, redo · Ctrl+D copy · Del delete · R turn 90° · M mirror · G group · F zoom to fit · arrow keys nudge (PgUp/PgDn up and down) · Esc let go'],
      ];
      rows.forEach(([t, d]) => b.append(h('div', { class: 'field' }, h('b', { text: t }), h('div', { class: 'muted', text: d }))));
    });
  }

  /* ---------- side panel ---------- */
  let panelKind = null;
  function openPanel(kind, title, side) {
    if (sheetKind) closeSheet();
    panelKind = kind; const p = $('#panel'); p.hidden = false; p.className = 'panel ' + side;
    $('#panelTitle').textContent = title; $('#panelBody').innerHTML = ''; $('#panelFoot').innerHTML = '';
    return { body: $('#panelBody'), foot: $('#panelFoot') };
  }
  function closePanel() { $('#panel').hidden = true; panelKind = null; }

  function numField(label, value, onSet, opts = {}) {
    const show = (v) => String(+(+v).toFixed(opts.dp != null ? opts.dp : 3));
    const inp = h('input', { type: 'text', inputmode: 'decimal', value: show(value), 'aria-label': label, enterkeyhint: 'done' });
    const commit = () => { const v = parseFloat(String(inp.value).replace(',', '.')); if (Number.isFinite(v)) onSet(v); else inp.value = show(value); };
    inp.addEventListener('change', commit);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    inp.addEventListener('focus', () => inp.select());
    const st = opts.step || 0.01;
    return h('div', { class: 'num' }, h('i', { text: label, style: 'color:' + (opts.color || 'inherit') }), h('button', { text: '−', 'aria-label': 'less', onclick: () => onSet(value - st) }), inp, h('button', { text: '+', 'aria-label': 'more', onclick: () => onSet(value + st) }));
  }
  function showDetails() { renderDetails(); }
  let detailsT = 0;
  function refreshDetails() {
    if (panelKind !== 'details' || detailsT) return;
    detailsT = requestAnimationFrame(() => { detailsT = 0; if (panelKind === 'details' && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#panel input, #panel select'))) renderDetails(); });
  }
  function renderDetails() {
    const parts = Ed.parts();
    const { body: B, foot: F } = openPanel('details', parts.length === 1 ? 'Part' : parts.length ? parts.length + ' parts' : 'Prop', 'right');
    const C = ['#ff6b5b', '#7ed957', '#5ba8ff'];
    const step = Ed.snapStep || 0.01;
    if (!parts.length) {
      const vis = Doc.parts.filter((p) => !p.hidden), bb = PS.Parts.bounds(vis);
      B.append(h('div', { class: 'field' }, h('label', { text: 'Prop name' }), h('input', { class: 'text', value: Doc.prop.name, onchange: (e) => Doc.rename(e.target.value) })),
        h('div', { class: 'muted', text: vis.length ? 'Size ' + fmtSize(bb.size) + ', ' + vis.length + ' parts.' : 'No parts yet.' }),
        h('div', { class: 'muted', style: 'margin-top:8px', text: 'Select a part to see its size, place and turn here.' }));
      const lockedN = Doc.parts.filter((p) => p.locked).length;
      if (lockedN) F.append(h('button', { class: 'btn wide', text: 'Unlock ' + lockedN + ' locked part' + (lockedN > 1 ? 's' : ''), onclick: () => Doc.edit(() => Doc.parts.forEach((p) => { p.locked = false; })) }));
      const hidden = Doc.parts.filter((p) => p.hidden).length;
      if (hidden) F.append(h('button', { class: 'btn wide', text: 'Show ' + hidden + ' hidden part' + (hidden > 1 ? 's' : ''), onclick: () => Doc.edit(() => Doc.parts.forEach((p) => { p.hidden = false; })) }));
      F.append(h('button', { class: 'btn wide', text: 'Stand it on the centre', onclick: () => Ed.centreProp() }));
      return;
    }
    const set = (fn) => Doc.edit(() => parts.forEach(fn));
    if (parts.length === 1) {
      const p = parts[0];
      B.append(h('div', { class: 'field' }, h('label', { text: 'Name (the game sees this)' }), h('input', { class: 'text', value: p.name, onchange: (e) => set((q) => { q.name = e.target.value.trim() || PS.Shapes.info(q.shape).label; }) })));
      const sel = h('select', { class: 'text', onchange: (e) => set((q) => { q.shape = e.target.value; }) }, ...PS.Shapes.LIST.map((s) => h('option', { value: s.id, selected: s.id === p.shape, text: s.label })));
      B.append(h('div', { class: 'field' }, h('label', { text: 'Shape' }), sel));
      B.append(h('div', { class: 'field' }, h('label', { text: 'Size (m): width, height, depth' }), h('div', { class: 'trip' }, ...[0, 1, 2].map((a) => numField('WHD'[a], p.size[a], (v) => set((q) => { q.size[a] = Math.max(0.002, PS.fix(v, 4)); }), { step, color: C[a] })))));
      B.append(h('div', { class: 'field' }, h('label', { text: 'Place (m): across, up, back' }), h('div', { class: 'trip' }, ...[0, 1, 2].map((a) => numField('XYZ'[a], p.pos[a], (v) => set((q) => { q.pos[a] = PS.fix(v, 4); }), { step, color: C[a] })))));
      const eu = PS.Q.toEuler(p.rot);
      B.append(h('div', { class: 'field' }, h('label', { text: 'Turn (degrees)' }), h('div', { class: 'trip' }, ...[0, 1, 2].map((a) => numField('XYZ'[a], eu[a], (v) => set((q) => { const e = PS.Q.toEuler(q.rot); e[a] = v; q.rot = PS.Q.fromEuler(e[0], e[1], e[2]); }), { step: Ed.angleStep || 5, dp: 1, color: C[a] })))));
      if (p.shape === 'rock' || p.shape === 'blob') B.append(h('button', { class: 'btn wide', text: 'Reshape (new random lumps)', onclick: () => set((q) => { q.seed = 1 + Math.floor(Math.random() * 9999); }) }));
    } else {
      const bb = PS.Parts.bounds(parts);
      B.append(h('div', { class: 'muted', text: parts.length + ' parts, ' + fmtSize(bb.size) + ' together.' }));
      B.append(h('div', { class: 'field' }, h('label', { text: 'Rename all' }), h('input', { class: 'text', placeholder: 'Name', onchange: (e) => { const v = e.target.value.trim(); if (v) set((q) => { q.name = v; }); } })));
    }
    const pt = PS.Materials.paintOf(parts[0]);
    B.append(h('div', { class: 'field' }, h('label', { text: 'Finish' }), h('button', { class: 'paintchip', onclick: () => { Ed.brush = { mat: pt.mat, color: parts[0].color === PS.Materials.preset(pt.mat).color ? null : parts[0].color, wear: pt.wear }; openPaint(); } }, h('span', { class: 'c', style: 'background:' + pt.color }), h('span', { text: PS.Materials.preset(pt.mat).label + ' · ' + ['clean', 'worn', 'grimy'][pt.wear] }))));
    const locked = parts.every((p) => p.locked), hidden = parts.every((p) => p.hidden);
    F.append(h('div', { class: 'row' },
      h('button', { class: 'btn', style: 'flex:1', onclick: () => { set((q) => { q.locked = !locked; }); if (!locked) { Ed.clear(); toast('Locked: it can no longer be picked by accident'); } } }, icon('lock'), locked ? 'Unlock' : 'Lock'),
      h('button', { class: 'btn', style: 'flex:1', onclick: () => { set((q) => { q.hidden = !hidden; }); if (!hidden) { Ed.clear(); toast('Hidden. Details with nothing selected can show it again.'); } } }, icon('eye'), hidden ? 'Show' : 'Hide')));
  }

  /* ---------- requests (queue) ---------- */
  async function showQueue() {
    const { body: B, foot: F } = openPanel('queue', Queue.data.title || 'Requests', 'left');
    const items = Queue.data.items, done = items.filter((i) => i.status === 'done').length;
    B.append(h('div', { class: 'muted', text: done + ' of ' + items.length + ' done' }), h('div', { class: 'q-progress' }, h('i', { style: 'width:' + (items.length ? (done / items.length) * 100 : 0) + '%' })));
    for (const it of items) {
      const cur = Doc.prop && it.propId === Doc.prop.id;
      const check = h('button', { class: 'q-check ' + (it.status === 'done' ? 'done' : it.status === 'doing' ? 'started' : ''), title: it.status === 'done' ? 'Mark as not finished' : 'Mark as finished', onclick: async (e) => { e.stopPropagation(); it.status = it.status === 'done' ? (it.propId ? 'doing' : 'todo') : 'done'; if (it.status === 'done' && !it.propId) { toast('Build it first: tap the request to open it'); it.status = 'todo'; } await Queue.save(); showQueue(); } }, icon('check'));
      const row = h('div', { class: 'q-item' + (cur ? ' current' : '') + (it.status === 'done' ? ' q-done' : '') }, check,
        h('button', { class: 'q-main', onclick: () => openRequest(it) }, h('b', { text: it.name }), h('span', { text: it.desc }), it.size ? h('span', { text: it.size }) : null));
      B.append(row);
    }
    const own = (await PS.Parts.listProps()).filter((p) => !items.some((i) => i.propId === p.id));
    B.append(h('div', { class: 'label', text: 'Your own props' }));
    for (const p of own) {
      B.append(h('div', { class: 'q-item' + (Doc.prop && Doc.prop.id === p.id ? ' current' : '') }, h('span', { class: 'q-check', style: 'border-style:dashed' }),
        h('button', { class: 'q-main', onclick: async () => { const full = await Store.get('props', p.id); if (full) { openProp(full); closePanel(); } } }, h('b', { text: p.name }), h('span', { text: p.parts + ' parts' }))));
    }
    B.append(h('button', { class: 'btn wide', style: 'margin-top:8px', onclick: () => newProp() }, icon('plus'), 'New prop'));
    F.append(h('button', { class: 'btn primary wide', disabled: !done, onclick: exportFinished }, icon('down'), done ? 'Export finished (' + done + ')' : 'Export finished'));
    F.append(h('button', { class: 'btn wide', onclick: () => $('#fileOpen').click() }, icon('file'), 'Load a request list'));
  }
  async function openRequest(it) {
    let prop = it.propId ? await Store.get('props', it.propId) : null;
    if (!prop) { prop = PS.Parts.newProp(it.name, 'req-' + it.id); it.propId = prop.id; await Store.put('props', prop.id, prop); await Queue.save(); }
    briefClosed.delete(it.id);
    openProp(prop);
    closePanel();
  }
  async function newProp() {
    await Doc.save();
    const p = PS.Parts.newProp('New prop ' + new Date().toLocaleDateString());
    await Store.put('props', p.id, p); openProp(p); if (panelKind === 'queue') showQueue();
    toast('New prop. Rename it from Details with nothing selected.', 2200);
  }

  /* ---------- files ---------- */
  async function saveFile(blob, name, types) {
    if (window.showSaveFilePicker) {
      try {
        const fh = await window.showSaveFilePicker({ suggestedName: name, types });
        const w = await fh.createWritable(); await w.write(blob); await w.close(); return true;
      } catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    PS.download(blob, name); return true;
  }
  async function exportOne() {
    if (!Doc.parts.filter((p) => !p.hidden).length) { toast('Nothing to export yet'); return; }
    await Doc.save();
    const it = Queue.itemForProp(Doc.prop.id);
    try {
      const r = await PS.GLB.exportGLB(Doc.prop, { request: it });
      const ok = await saveFile(new Blob([r.glb], { type: 'model/gltf-binary' }), PS.slug(Doc.prop.name) + '.glb', [{ description: 'glTF binary', accept: { 'model/gltf-binary': ['.glb'] } }]);
      if (ok) toast('Exported ' + Doc.prop.name + ' (' + r.stats.parts + ' parts, ' + fmtSize(r.stats.size) + ')', 2600);
    } catch (e) { console.error(e); toast('Export failed: ' + e.message, 4000); }
  }
  async function exportFinished() {
    await Doc.save();
    const items = Queue.data.items.filter((i) => i.status === 'done' && i.propId);
    if (!items.length) return;
    toast('Packing ' + items.length + ' props…', 1500);
    try {
      const files = [], manifest = { format: 'pcps-bundle', version: 1, app: 'Port Calder Prop Studio', exportedAt: new Date().toISOString(), title: Queue.data.title, units: 'metres', up: '+Y', front: '-Z', props: [] };
      for (const it of items) {
        const prop = await Store.get('props', it.propId); if (!prop || !prop.parts.length) continue;
        const r = await PS.GLB.exportGLB(prop, { request: it });
        const file = 'props/' + PS.slug(it.name) + '.glb';
        files.push({ name: file, data: r.glb });
        manifest.props.push({ id: it.id, name: it.name, file, desc: it.desc, size: it.size, notes: it.notes, intent: it.intent, target: it.target, category: it.category, built: r.stats, cleanup: r.report, build: { name: prop.name, parts: prop.parts } });
      }
      files.unshift({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) });
      const blob = PS.GLB.zip(files), name = 'fission-factory-props-' + new Date().toISOString().slice(0, 10) + '.zip';
      const ok = await saveFile(blob, name, [{ description: 'Zip archive', accept: { 'application/zip': ['.zip'] } }]);
      if (ok) toast('Exported ' + manifest.props.length + ' props into ' + name + '. Send that file to Claude.', 4200);
    } catch (e) { console.error(e); toast('Export failed: ' + e.message, 4000); }
  }
  async function saveProject() {
    await Doc.save();
    const data = { format: 'pcps-project', version: 4, prop: Doc.prop };
    await saveFile(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), PS.slug(Doc.prop.name) + '.pcps', [{ description: 'Prop Studio project', accept: { 'application/json': ['.pcps'] } }]);
  }
  function wireFiles() {
    const inp = $('#fileOpen');
    inp.onchange = async () => { const f = inp.files[0]; inp.value = ''; if (f) openFile(f); };
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) openFile(f); });
  }
  async function openFile(f) {
    try {
      if (/\.glb$/i.test(f.name)) {
        const prop = PS.GLB.readGLB(await f.arrayBuffer());
        await importProp(prop, f.name); return;
      }
      const data = JSON.parse(await f.text());
      if (data.format === 'pcps-queue' || (Array.isArray(data.items) && !data.objects)) {
        const n = Queue.merge(data); await Queue.save(); showQueue(); toast(n ? n + ' new request' + (n > 1 ? 's' : '') + ' added' : 'Request list updated'); return;
      }
      if (data.format === 'pcps-project' && data.prop) { await importProp(data.prop, f.name); return; }
      if (data.format === 'pcps-project' && Array.isArray(data.objects)) {
        const { parts, skipped } = PS.GLB.fromLegacy(data.objects);
        const p = PS.Parts.newProp(data.name && data.name !== 'Untitled Prop Project' ? data.name : f.name.replace(/\.pcps$/i, '')); p.parts = parts;
        await Store.put('props', p.id, p); openProp(p);
        toast('Opened an older project' + (skipped ? ' (' + skipped + ' old ready-made props could not be converted)' : ''), 3200); return;
      }
      throw new Error('not recognised');
    } catch (e) { toast('Could not open ' + f.name + ': ' + (e.message || 'unknown file'), 3500); }
  }
  async function importProp(prop, fname) {
    const existing = prop.id && (await Store.get('props', prop.id));
    const p = { id: existing ? PS.uid('prop') : prop.id || PS.uid('prop'), name: prop.name || fname, parts: (prop.parts || []).map((x) => PS.Parts.makePart(x)), created: Date.now(), updated: Date.now() };
    if (existing) p.name += ' (copy)';
    await Store.put('props', p.id, p); openProp(p); toast('Opened ' + p.name);
  }
  async function loadQueueUrl(url) {
    try { const r = await fetch(url, { cache: 'no-store' }); const n = Queue.merge(await r.json()); await Queue.save(); toast(n ? n + ' new requests added' : 'Request list is up to date'); if (panelKind === 'queue') showQueue(); }
    catch (_) { toast('Could not load the request list from the link'); }
  }

  /* ---------- keyboard ---------- */
  function wireKeys() {
    window.addEventListener('keydown', (e) => {
      if (View.mode === 'walk') { if (e.key === 'Escape') stopWalk(); return; }
      const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (mod && k === 's') { e.preventDefault(); saveProject(); return; }
      if (mod && k === 'e') { e.preventDefault(); exportOne(); return; }
      if (mod && k === 'o') { e.preventDefault(); $('#fileOpen').click(); return; }
      if (typing) return;
      if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? Doc.redo() : Doc.undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); Doc.redo(); return; }
      if (mod && k === 'd') { e.preventDefault(); Ed.duplicate(); return; }
      if (mod && k === 'a') { e.preventDefault(); Ed.select(Doc.parts.filter((p) => !p.locked && !p.hidden).map((p) => p.id)); return; }
      if (mod) return;
      const tools = { 1: 'move', 2: 'resize', 3: 'rotate', 4: 'paint' };
      if (tools[e.key]) { Ed.setTool(tools[e.key]); return; }
      if (k === 'delete' || k === 'backspace') { e.preventDefault(); op('delete'); return; }
      if (k === 'escape') { if (!$('#pop').hidden) $('#pop').hidden = true; else if (sheetKind) closeSheet(); else if (panelKind) closePanel(); else Ed.clear(); return; }
      if (k === 'f') { $('#bFrame').click(); return; }
      if (k === 'r') { Ed.rotateBy(e.shiftKey ? -90 : 90); return; }
      if (k === 'm') { Ed.mirror(0); return; }
      if (k === 'g') { e.shiftKey ? Ed.ungroup() : Ed.group(); updateCtx(); return; }
      if (k === 'a') { openAdd(); return; }
      if (k === 'p') { Ed.setTool('paint'); return; }
      if (k === 's') { Ed.cycleSnap(); toast('Snap: ' + Ed.snapLabel(), 900); return; }
      const nudge = { arrowleft: [0, -1], arrowright: [0, 1], arrowup: [2, -1], arrowdown: [2, 1], pageup: [1, 1], pagedown: [1, -1] }[k];
      if (nudge && Ed.sel.size) {
        e.preventDefault();
        // Arrow keys move relative to the view: work out which world axis is "right" and "forward" on screen.
        let [axis, dir] = nudge;
        if (axis !== 1) {
          const yaw = View.orbit.yaw, right = [Math.cos(yaw), -Math.sin(yaw)], fwd = [-Math.sin(yaw), -Math.cos(yaw)];
          const v = axis === 0 ? right.map((x) => x * dir) : fwd.map((x) => -x * dir);
          axis = Math.abs(v[0]) >= Math.abs(v[1]) ? 0 : 2; dir = Math.sign(axis === 0 ? v[0] : v[1]);
        }
        const st = (e.shiftKey ? 10 : 1) * (Ed.snapStep || 0.01);
        Doc.edit(() => Ed.editable().forEach((p) => { p.pos[axis] = PS.fix(p.pos[axis] + dir * st, 4); }));
      }
    });
  }

  /* ---------- walk preview ---------- */
  function startWalk() {
    closeSheet(); closePanel(); $('#pop').hidden = true;
    View.startWalk(false); document.body.classList.add('walking'); $('#walkUI').hidden = false;
    $('#wCam').querySelector('span').textContent = 'Third person';
  }
  function stopWalk() { View.stopWalk(); document.body.classList.remove('walking'); $('#walkUI').hidden = true; updateCtx(); }
  function wireWalk() {
    $('#wExit').onclick = stopWalk;
    $('#wJump').onclick = () => { if (View.walk) View.walk.jump = true; };
    $('#wCam').onclick = () => { const w = View.walk; if (!w) return; w.third = !w.third; View.avatar.visible = w.third; $('#wCam').querySelector('span').textContent = w.third ? 'First person' : 'Third person'; };
    const stick = $('#stick'), knob = $('#knob'); let sid = null;
    const setStick = (e) => { const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = e.clientX - cx, dy = e.clientY - cy; const l = Math.hypot(dx, dy), m = r.width / 2 - 20; if (l > m) { dx *= m / l; dy *= m / l; } knob.style.transform = `translate(${dx}px,${dy}px)`; if (View.walk) View.walk.move = [dx / m, -dy / m]; };
    stick.addEventListener('pointerdown', (e) => { sid = e.pointerId; stick.setPointerCapture(sid); setStick(e); e.stopPropagation(); });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) setStick(e); });
    const rel = (e) => { if (e.pointerId !== sid) return; sid = null; knob.style.transform = ''; if (View.walk) View.walk.move = [0, 0]; };
    stick.addEventListener('pointerup', rel); stick.addEventListener('pointercancel', rel);
    // Look: drag anywhere on the 3D view.
    const cv = $('#view'), looks = new Map();
    cv.addEventListener('pointerdown', (e) => { if (View.mode !== 'walk') return; looks.set(e.pointerId, [e.clientX, e.clientY]); try { cv.setPointerCapture(e.pointerId); } catch (_) {} });
    cv.addEventListener('pointermove', (e) => { if (View.mode !== 'walk' || !looks.has(e.pointerId)) return; const [x, y] = looks.get(e.pointerId); View.lookBy(e.clientX - x, e.clientY - y); looks.set(e.pointerId, [e.clientX, e.clientY]); });
    const end = (e) => looks.delete(e.pointerId);
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    window.addEventListener('keydown', (e) => { if (View.walk && !e.repeat) { View.walk.keys.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); } });
    window.addEventListener('keyup', (e) => { if (View.walk) View.walk.keys.delete(e.code); });
    window.addEventListener('blur', () => { if (View.walk) View.walk.keys.clear(); });
  }

  window.addEventListener('DOMContentLoaded', boot);
  PS.App = { openProp, showQueue, exportFinished, exportOne, openFile, openAdd, openPaint, openMenu, showDetails, startWalk, stopWalk };
})();
