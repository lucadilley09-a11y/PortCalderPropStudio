'use strict';
/*
 * materials.js: material presets tuned for a grimy, lived-in look, the paint
 * palette, and the cache that turns a part's paint into engine materials.
 */
(function () {
  const PS = window.PS;

  // tex = texture recipe in textures.js; color = default sRGB colour.
  const PRESETS = [
    { id: 'plain', label: 'Plain', tex: 'plain', color: '#b9b4aa', rough: 0.7, metal: 0 },
    { id: 'wood', label: 'Old boards', tex: 'wood', color: '#8a6d50', rough: 0.88, metal: 0 },
    { id: 'darkwood', label: 'Dark timber', tex: 'wood', color: '#5b4331', rough: 0.85, metal: 0 },
    { id: 'plywood', label: 'Plywood', tex: 'plywood', color: '#bfa27a', rough: 0.85, metal: 0 },
    { id: 'paintwood', label: 'Painted boards', tex: 'wood', color: '#7a8a6a', rough: 0.8, metal: 0 },
    { id: 'rust', label: 'Rusty steel', tex: 'rusty', color: '#8d7262', rough: 0.75, metal: 0.45 },
    { id: 'steel', label: 'Steel', tex: 'steel', color: '#9da2a6', rough: 0.38, metal: 0.9 },
    { id: 'tin', label: 'Galvanised tin', tex: 'tin', color: '#9c9c96', rough: 0.62, metal: 0.35 },
    { id: 'paintmetal', label: 'Painted metal', tex: 'painted', color: '#4a6650', rough: 0.55, metal: 0.2 },
    { id: 'copper', label: 'Copper', tex: 'steel', color: '#b3714c', rough: 0.4, metal: 1 },
    { id: 'brass', label: 'Brass', tex: 'steel', color: '#b39a52', rough: 0.4, metal: 1 },
    { id: 'concrete', label: 'Concrete', tex: 'concrete', color: '#97948d', rough: 0.92, metal: 0 },
    { id: 'block', label: 'Cinder block', tex: 'block', color: '#9c998f', rough: 0.95, metal: 0 },
    { id: 'brick', label: 'Brick', tex: 'brick', color: '#8c4f3c', rough: 0.9, metal: 0 },
    { id: 'stone', label: 'Field stone', tex: 'concrete', color: '#7f7d76', rough: 0.95, metal: 0 },
    { id: 'rubber', label: 'Rubber', tex: 'rubber', color: '#2b2b2b', rough: 0.9, metal: 0 },
    { id: 'plastic', label: 'Plastic', tex: 'plastic', color: '#d6d0c2', rough: 0.5, metal: 0 },
    { id: 'glass', label: 'Dirty glass', tex: 'glass', color: '#8fa6aa', rough: 0.12, metal: 0.2 },
    { id: 'fabric', label: 'Canvas tarp', tex: 'fabric', color: '#5f6b4c', rough: 0.95, metal: 0 },
    { id: 'rope', label: 'Rope', tex: 'fabric', color: '#a48f66', rough: 0.95, metal: 0 },
    { id: 'soil', label: 'Dirt', tex: 'soil', color: '#5a4836', rough: 1, metal: 0 },
    { id: 'leaves', label: 'Leaves', tex: 'soil', color: '#4f6337', rough: 0.9, metal: 0 },
    { id: 'bark', label: 'Bark', tex: 'wood', color: '#4f4234', rough: 0.95, metal: 0 },
    { id: 'glow', label: 'Glow', tex: 'glow', color: '#ffb766', rough: 0.5, metal: 0, glow: 1 },
  ];
  // Muted, sun-faded colours.
  const PALETTE = ['#e8e2d4', '#cdbf9c', '#c9a23f', '#b8662f', '#8e3b2e', '#6e2f2a', '#7a8a4a', '#4a5a3a',
    '#3f6e6a', '#5d7a8c', '#2e4157', '#6f7376', '#43464a', '#1f2022', '#6b4f38', '#a88a64'];

  const byId = new Map(PRESETS.map((p) => [p.id, p]));
  const preset = (id) => byId.get(id) || PRESETS[0];

  /** Normalised paint of a part: {mat, color, wear, rough, metal, tex, glow}. */
  function paintOf(part) {
    const p = preset(part.mat);
    return {
      mat: p.id, color: part.color || p.color, wear: part.wear | 0, tex: p.tex,
      rough: part.rough != null ? part.rough : p.rough, metal: part.metal != null ? part.metal : p.metal, glow: p.glow || 0,
    };
  }
  const keyOf = (pt) => [pt.mat, pt.color, pt.wear, pt.rough.toFixed(2), pt.metal.toFixed(2)].join('|');

  // Engine materials are per renderer (each WebGL context owns its textures).
  const perRenderer = new WeakMap();
  function engineMaterial(renderer, part) {
    let m = perRenderer.get(renderer);
    if (!m) { m = { mats: new Map(), tex: new Map() }; perRenderer.set(renderer, m); }
    const pt = paintOf(part), key = keyOf(pt);
    let mat = m.mats.get(key);
    if (!mat) {
      let map = null;
      if (PS.Textures.needed(pt.tex, pt.wear)) {
        const tk = pt.tex + ':' + pt.wear;
        map = m.tex.get(tk);
        if (!map) { map = renderer.createTexture(PS.Textures.canvas(pt.tex, pt.wear)); m.tex.set(tk, map); }
      }
      const c = PS.hexToInt(pt.color);
      mat = new window.GE.Material({ color: c, roughness: pt.rough, metallic: pt.metal, map, emissive: pt.glow ? c : 0, emissiveIntensity: pt.glow ? 2.2 : 1 });
      m.mats.set(key, mat);
    }
    return mat;
  }

  PS.Materials = { PRESETS, PALETTE, preset, paintOf, keyOf, engineMaterial };
})();
