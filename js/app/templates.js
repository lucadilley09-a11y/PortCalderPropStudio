'use strict';
/*
 * templates.js: ready-made props and pre-sized parts (all sizes in metres).
 * Templates are starting points: they drop in as one group the user can
 * ungroup and change.
 */
(function () {
  const PS = window.PS;
  // P(name, shape, size, pos, mat, extra) ; extra: { rot: [x,y,z] degrees, color, wear }
  const P = (name, shape, size, pos, mat, x = {}) => ({ name, shape, size, pos, mat, color: x.color, wear: x.wear != null ? x.wear : 1, rot: x.rot, seed: x.seed });

  const T = {};
  T.crate = () => {
    const out = [P('Crate body', 'box', [0.74, 0.74, 0.74], [0, 0.4, 0], 'darkwood')], w = 'wood';
    for (const y of [0.035, 0.765]) for (const z of [-0.365, 0.365]) out.push(P('Batten', 'box', [0.8, 0.07, 0.07], [0, y, z], w));
    for (const y of [0.035, 0.765]) for (const x of [-0.365, 0.365]) out.push(P('Batten', 'box', [0.07, 0.07, 0.66], [x, y, 0], w));
    for (const x of [-0.365, 0.365]) for (const z of [-0.365, 0.365]) out.push(P('Corner post', 'box', [0.07, 0.66, 0.07], [x, 0.4, z], w));
    for (const z of [-0.382, 0.382]) out.push(P('Brace', 'box', [0.07, 0.9, 0.025], [0, 0.4, z], w, { rot: [0, 0, 45] }));
    return out;
  };
  T.drum = () => [
    P('Drum', 'cylinder', [0.58, 0.86, 0.58], [0, 0.44, 0], 'paintmetal', { color: '#2e4157', wear: 2 }),
    P('Rib', 'torus', [0.6, 0.025, 0.6], [0, 0.3, 0], 'rust', { wear: 2 }),
    P('Rib', 'torus', [0.6, 0.025, 0.6], [0, 0.58, 0], 'rust', { wear: 2 }),
    P('Top rim', 'torus', [0.59, 0.03, 0.59], [0, 0.865, 0], 'rust', { wear: 2 }),
    P('Bottom rim', 'torus', [0.59, 0.03, 0.59], [0, 0.015, 0], 'rust', { wear: 2 }),
    P('Bung', 'cylinder', [0.06, 0.02, 0.06], [0.17, 0.88, 0.05], 'steel', { wear: 2 }),
  ];
  T.fence = () => {
    const out = [];
    for (const x of [-1.15, 1.15]) { out.push(P('Post', 'box', [0.1, 1.25, 0.1], [x, 0.625, 0], 'darkwood', { wear: 2 })); out.push(P('Post cap', 'pyramid', [0.1, 0.06, 0.1], [x, 1.28, 0], 'darkwood', { wear: 2 })); }
    for (const [y, r] of [[0.35, 0.6], [0.75, -0.4], [1.12, 0.3]]) out.push(P('Rail', 'box', [2.4, 0.11, 0.03], [0, y, 0.065], 'wood', { rot: [0, 0, r], wear: 2 }));
    return out;
  };
  T.pallet = () => {
    const out = [];
    for (let i = 0; i < 5; i++) out.push(P('Top board', 'box', [0.1, 0.022, 1.2], [-0.45 + i * 0.225, 0.133, 0], 'wood'));
    for (const x of [-0.45, 0, 0.45]) out.push(P('Stringer', 'box', [0.1, 0.1, 1.2], [x, 0.072, 0], 'darkwood'));
    for (const z of [-0.55, 0, 0.55]) out.push(P('Bottom board', 'box', [1.0, 0.022, 0.1], [0, 0.011, z], 'wood'));
    return out;
  };
  T.shed = () => {
    // Mono-pitch roof: high at the front (-Z, door side), low at the back.
    const out = [], y0 = 0.05, wood = 'wood', dw = 'darkwood', W = { wear: 2 };
    out.push(P('Floor', 'box', [3, 0.05, 2.4], [0, 0.025, 0], 'plywood', W));
    out.push(P('Back wall', 'box', [3, 2.1, 0.05], [0, y0 + 1.05, 1.175], wood, W));
    for (const x of [-1.475, 1.475]) {
      out.push(P('Side wall', 'box', [0.05, 2.12, 2.3], [x, y0 + 1.06, 0], wood, W));
      out.push(P('Gable', 'wedge', [0.05, 0.3, 2.3], [x, 2.32, 0], wood, W));
    }
    out.push(P('Front wall left', 'box', [1.2, 2.2, 0.05], [-0.9, y0 + 1.1, -1.175], wood, W));
    out.push(P('Front wall right', 'box', [0.9, 2.2, 0.05], [1.05, y0 + 1.1, -1.175], wood, W));
    out.push(P('Lintel', 'box', [0.9, 0.2, 0.05], [0.15, y0 + 2.1, -1.175], wood, W));
    for (const x of [-1.45, 1.45]) {
      out.push(P('Corner post', 'box', [0.1, 2.42, 0.1], [x, 1.21, -1.15], dw, W));
      out.push(P('Corner post', 'box', [0.1, 2.12, 0.1], [x, 1.06, 1.15], dw, W));
    }
    for (const x of [-0.3, 0.6]) out.push(P('Door frame', 'box', [0.07, 2.0, 0.08], [x, y0 + 1.0, -1.19], dw, W));
    out.push(P('Window glass', 'box', [0.02, 0.5, 0.7], [1.505, 1.45, 0.2], 'glass', W));
    for (const y of [1.19, 1.71]) out.push(P('Window frame', 'box', [0.04, 0.04, 0.8], [1.515, y, 0.2], dw, W));
    for (const z of [-0.18, 0.58]) out.push(P('Window frame', 'box', [0.04, 0.56, 0.04], [1.515, 1.45, z], dw, W));
    out.push(P('Roof beam front', 'box', [3.2, 0.22, 0.08], [0, 2.36, -1.15], dw, W));
    out.push(P('Roof beam back', 'box', [3.2, 0.1, 0.08], [0, 2.14, 1.15], dw, W));
    for (const x of [-1.05, 0, 1.05]) out.push(P('Roof sheet', 'corrugated', [1.15, 0.03, 2.9], [x, 2.345, 0], 'tin', { rot: [7, 0, 0], wear: 2 }));
    return out;
  };
  T.well = () => [
    P('Well wall', 'pipe', [1.4, 0.8, 1.4], [0, 0.4, 0], 'stone', { wear: 2 }),
    P('Well rim', 'torus', [1.46, 0.1, 1.46], [0, 0.8, 0], 'concrete', { wear: 2 }),
    P('Post', 'box', [0.12, 2.0, 0.12], [-0.78, 1.0, 0], 'darkwood', { wear: 2 }),
    P('Post', 'box', [0.12, 2.0, 0.12], [0.78, 1.0, 0], 'darkwood', { wear: 2 }),
    P('Ridge beam', 'box', [1.9, 0.1, 0.1], [0, 2.05, 0], 'darkwood', { wear: 2 }),
    P('Roof', 'box', [1.9, 0.04, 0.75], [0, 2.2, -0.31], 'wood', { rot: [-35, 0, 0], wear: 2 }),
    P('Roof', 'box', [1.9, 0.04, 0.75], [0, 2.2, 0.31], 'wood', { rot: [35, 0, 0], wear: 2 }),
    P('Winch axle', 'cylinder', [0.07, 1.7, 0.07], [0, 1.55, 0], 'darkwood', { rot: [0, 0, 90], wear: 2 }),
    P('Crank arm', 'box', [0.04, 0.25, 0.04], [0.89, 1.45, 0], 'rust', { wear: 2 }),
    P('Crank knob', 'cylinder', [0.04, 0.14, 0.04], [0.96, 1.35, 0], 'darkwood', { rot: [0, 0, 90] }),
    P('Rope', 'cylinder', [0.02, 0.4, 0.02], [0, 1.33, 0], 'rope'),
    P('Bucket', 'cylinder', [0.26, 0.26, 0.26], [0, 1.0, 0], 'tin', { wear: 2 }),
  ];
  T.crank = () => [
    P('Base board', 'box', [0.5, 0.04, 0.32], [0, 0.02, 0], 'darkwood', { wear: 2 }),
    P('Mount', 'box', [0.24, 0.07, 0.16], [-0.02, 0.075, 0], 'rust', { wear: 2 }),
    P('Dynamo', 'cylinder', [0.16, 0.24, 0.16], [-0.02, 0.19, 0], 'paintmetal', { rot: [0, 0, 90], color: '#4a5a3a', wear: 2 }),
    P('End cap', 'cylinder', [0.17, 0.03, 0.17], [-0.15, 0.19, 0], 'steel', { rot: [0, 0, 90], wear: 2 }),
    P('End cap', 'cylinder', [0.17, 0.03, 0.17], [0.11, 0.19, 0], 'steel', { rot: [0, 0, 90], wear: 2 }),
    P('Shaft', 'cylinder', [0.025, 0.08, 0.025], [0.16, 0.19, 0], 'steel', { rot: [0, 0, 90], wear: 2 }),
    P('Crank', 'box', [0.025, 0.16, 0.03], [0.205, 0.13, 0], 'rust', { wear: 2 }),
    P('Crank knob', 'cylinder', [0.035, 0.08, 0.035], [0.245, 0.07, 0], 'darkwood', { rot: [0, 0, 90], wear: 2 }),
    P('Gauge', 'cylinder', [0.08, 0.03, 0.08], [-0.02, 0.285, 0], 'brass', { wear: 2 }),
    P('Gauge face', 'cylinder', [0.064, 0.005, 0.064], [-0.02, 0.302, 0], 'plastic', { color: '#e8e2d4', wear: 1 }),
    P('Cable', 'cylinder', [0.012, 0.22, 0.012], [-0.2, 0.05, -0.08], 'rubber', { rot: [90, 30, 0], wear: 1 }),
    P('Phone plug', 'box', [0.02, 0.012, 0.035], [-0.255, 0.045, -0.18], 'plastic', { color: '#43464a', wear: 1, rot: [0, 30, 0] }),
    P('Bolt', 'hex', [0.025, 0.012, 0.025], [-0.12, 0.046, 0.06], 'steel', { wear: 2 }),
    P('Bolt', 'hex', [0.025, 0.012, 0.025], [0.08, 0.046, -0.06], 'steel', { wear: 2 }),
  ];
  T.battery = () => [
    P('Case', 'bevel', [0.3, 0.17, 0.18], [0, 0.085, 0], 'plastic', { color: '#1f2022', wear: 1 }),
    P('Lid', 'box', [0.29, 0.02, 0.17], [0, 0.18, 0], 'plastic', { color: '#2b2b2b', wear: 1 }),
    P('Terminal +', 'cylinder', [0.022, 0.025, 0.022], [0.1, 0.2, -0.05], 'brass', { wear: 1 }),
    P('Terminal -', 'cylinder', [0.022, 0.025, 0.022], [-0.1, 0.2, -0.05], 'brass', { wear: 1 }),
    P('Cap +', 'box', [0.03, 0.008, 0.03], [0.1, 0.194, -0.05], 'plastic', { color: '#8e3b2e', wear: 0 }),
    P('Cap -', 'box', [0.03, 0.008, 0.03], [-0.1, 0.194, -0.05], 'plastic', { color: '#1f2022', wear: 0 }),
    P('Handle', 'torus', [0.14, 0.012, 0.03], [0, 0.205, 0.03], 'plastic', { color: '#1f2022', rot: [90, 0, 0] }),
  ];
  T.workbench = () => {
    const out = [P('Bench top', 'box', [1.8, 0.05, 0.7], [0, 0.875, 0], 'darkwood', { wear: 2 })];
    for (const x of [-0.82, 0.82]) for (const z of [-0.28, 0.28]) out.push(P('Leg', 'box', [0.08, 0.85, 0.08], [x, 0.425, z], 'darkwood', { wear: 2 }));
    out.push(P('Shelf', 'box', [1.7, 0.03, 0.62], [0, 0.18, 0], 'plywood', { wear: 2 }));
    out.push(P('Vice', 'box', [0.16, 0.1, 0.12], [0.7, 0.95, -0.3], 'paintmetal', { color: '#3f6e6a', wear: 2 }));
    out.push(P('Tin can', 'cylinder', [0.1, 0.12, 0.1], [-0.5, 0.96, 0.1], 'tin', { wear: 2 }));
    return out;
  };
  T.tree = () => [
    P('Trunk', 'cylinder', [0.5, 3.2, 0.5], [0, 1.6, 0], 'bark', { wear: 1 }),
    P('Root flare', 'cone', [0.9, 0.5, 0.9], [0, 0.25, 0], 'bark', { wear: 1 }),
    P('Branch', 'cylinder', [0.22, 1.6, 0.22], [0.5, 3.4, 0], 'bark', { rot: [0, 0, -35], wear: 1 }),
    P('Branch', 'cylinder', [0.2, 1.4, 0.2], [-0.4, 3.5, 0.2], 'bark', { rot: [20, 0, 30], wear: 1 }),
    P('Leaves', 'blob', [3.2, 2.4, 3], [0, 5.0, 0], 'leaves', { seed: 11, wear: 1 }),
    P('Leaves', 'blob', [2.2, 1.8, 2.2], [1.3, 4.3, 0.4], 'leaves', { seed: 23, wear: 1 }),
    P('Leaves', 'blob', [2.0, 1.6, 2.1], [-1.2, 4.4, -0.3], 'leaves', { seed: 37, wear: 1 }),
  ];

  const TEMPLATES = [
    { id: 'shed', label: 'Shed', build: T.shed }, { id: 'well', label: 'Well', build: T.well },
    { id: 'fence', label: 'Fence panel', build: T.fence }, { id: 'crank', label: 'Hand crank', build: T.crank },
    { id: 'battery', label: 'Car battery', build: T.battery }, { id: 'crate', label: 'Crate', build: T.crate },
    { id: 'drum', label: 'Oil drum', build: T.drum }, { id: 'pallet', label: 'Pallet', build: T.pallet },
    { id: 'workbench', label: 'Workbench', build: T.workbench }, { id: 'tree', label: 'Tree', build: T.tree },
  ];

  // Pre-sized parts: one tap places a sensibly sized, sensibly painted piece.
  const PARTS = [
    { id: 'plank', label: 'Plank', part: P('Plank', 'box', [2.4, 0.15, 0.025], [0, 0, 0], 'wood') },
    { id: 'beam', label: 'Beam', part: P('Beam', 'box', [2.4, 0.1, 0.1], [0, 0, 0], 'darkwood') },
    { id: 'post', label: 'Post', part: P('Post', 'box', [0.1, 2, 0.1], [0, 0, 0], 'darkwood') },
    { id: 'ply', label: 'Ply sheet', part: P('Plywood sheet', 'box', [1.2, 2.4, 0.012], [0, 0, 0], 'plywood') },
    { id: 'tinsheet', label: 'Tin sheet', part: P('Tin sheet', 'corrugated', [0.8, 0.03, 1.8], [0, 0, 0], 'tin', { wear: 2 }) },
    { id: 'plate', label: 'Steel plate', part: P('Steel plate', 'box', [0.6, 0.006, 0.4], [0, 0, 0], 'rust') },
    { id: 'pipe', label: 'Pipe', part: P('Pipe', 'pipe', [0.06, 2, 0.06], [0, 0, 0], 'steel') },
    { id: 'rod', label: 'Rod', part: P('Rod', 'cylinder', [0.02, 0.6, 0.02], [0, 0, 0], 'steel') },
    { id: 'cinder', label: 'Cinder block', part: P('Cinder block', 'box', [0.4, 0.2, 0.2], [0, 0, 0], 'block') },
    { id: 'brick', label: 'Brick', part: P('Brick', 'box', [0.215, 0.065, 0.1], [0, 0, 0], 'brick') },
    { id: 'tyre', label: 'Tyre', part: P('Tyre', 'torus', [0.65, 0.2, 0.65], [0, 0, 0], 'rubber', { rot: [0, 0, 90] }) },
    { id: 'wheel', label: 'Bike wheel', part: P('Wheel', 'torus', [0.66, 0.04, 0.66], [0, 0, 0], 'rubber', { rot: [0, 0, 90] }) },
    { id: 'bolt', label: 'Bolt head', part: P('Bolt', 'hex', [0.03, 0.015, 0.03], [0, 0, 0], 'steel') },
    { id: 'knob', label: 'Knob', part: P('Knob', 'cylinder', [0.05, 0.04, 0.05], [0, 0, 0], 'plastic', { color: '#1f2022' }) },
    { id: 'cable', label: 'Cable', part: P('Cable', 'cylinder', [0.012, 1, 0.012], [0, 0, 0], 'rubber') },
    { id: 'bulb', label: 'Bulb', part: P('Bulb', 'sphere', [0.07, 0.1, 0.07], [0, 0, 0], 'glow', { wear: 0 }) },
    { id: 'pane', label: 'Window pane', part: P('Window pane', 'box', [0.6, 0.5, 0.01], [0, 0, 0], 'glass') },
    { id: 'tarp', label: 'Tarp', part: P('Tarp', 'box', [2, 0.01, 1.5], [0, 0, 0], 'fabric') },
    { id: 'rock', label: 'Rock', part: P('Rock', 'rock', [0.6, 0.4, 0.5], [0, 0, 0], 'stone') },
    { id: 'bush', label: 'Bush', part: P('Bush', 'blob', [1, 0.8, 1], [0, 0, 0], 'leaves') },
  ];

  /** Template parts as fresh parts, all in one new group. */
  function instantiate(id) {
    const t = TEMPLATES.find((x) => x.id === id);
    if (!t) return [];
    const group = PS.uid('g');
    return t.build().map((d) => PS.Parts.makePart(Object.assign({}, d, { rot: d.rot ? PS.Q.fromEuler(...d.rot) : null, group })));
  }
  function partFromLibrary(id) {
    const e = PARTS.find((x) => x.id === id);
    const d = e.part;
    return PS.Parts.makePart(Object.assign({}, d, { rot: d.rot ? PS.Q.fromEuler(...d.rot) : null }));
  }

  PS.Templates = { TEMPLATES, PARTS, instantiate, partFromLibrary };
})();
