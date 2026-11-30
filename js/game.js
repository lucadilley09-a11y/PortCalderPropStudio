'use strict';
/*
 * game.js: demo world built on the GE engine.
 * An island with mountains, a forest of thousands of trees, rocks, water,
 * a stone plaza with PBR material spheres, glowing lights and a day/night cycle.
 * Swap this file for your own game; the engine in js/engine/ stays the same.
 */
(function () {
  const errorBox = document.getElementById('error');
  function fail(msg) {
    errorBox.textContent = msg;
    errorBox.style.display = 'block';
  }

  let engine;
  try {
    engine = new GE.Engine(document.getElementById('view'), { stats: true });
  } catch (e) {
    console.error(e);
    fail('Could not start the 3D engine.\n\n' + e.message);
    return;
  }

  const { renderer, scene, camera, input } = engine;
  const { Geometry, Material, MeshNode, Node, PointLight } = GE;
  const rand = GE.rng(20261031);
  const noise = new GE.Noise(1337);
  const R = (a, b) => a + rand() * (b - a);

  // ------------------------------------------------------------------ terrain
  const SIZE = 640, SEG = 320, HALF = SIZE / 2;

  function baseHeight(x, z) {
    let h = noise.fbm(x * 0.0055, z * 0.0055, 5, 2.0, 0.5) * 30;
    const ridge = 1 - Math.abs(noise.noise2(x * 0.0042 + 100, z * 0.0042 - 50));
    h += ridge * ridge * ridge * 34 - 6;
    const d = Math.hypot(x, z) / HALF;
    h -= Math.max(0, d - 0.55) * 95; // sink the edges into the sea: an island
    return h + 6;
  }

  // Find a fairly flat, dry spot near the middle for the plaza.
  const plaza = { x: 0, z: 0, y: 6 };
  search: for (let r = 0; r < 220; r += 6) {
    for (let a = 0; a < 16; a++) {
      const x = Math.cos((a / 16) * Math.PI * 2) * r, z = Math.sin((a / 16) * Math.PI * 2) * r;
      const h = baseHeight(x, z);
      if (h < 4 || h > 16) continue;
      let maxDiff = 0;
      for (let k = 0; k < 8; k++) {
        const kx = x + Math.cos(k * 0.785) * 16, kz = z + Math.sin(k * 0.785) * 16;
        maxDiff = Math.max(maxDiff, Math.abs(baseHeight(kx, kz) - h));
      }
      if (maxDiff < 3) { plaza.x = x; plaza.z = z; plaza.y = h; break search; }
    }
  }
  const PLAZA_R = 14, BLEND = 12;

  function heightAt(x, z) {
    const h = baseHeight(x, z);
    const d = Math.hypot(x - plaza.x, z - plaza.z);
    if (d > PLAZA_R + BLEND) return h;
    return GE.lerp(plaza.y - 0.05, h, GE.smoothstep(PLAZA_R, PLAZA_R + BLEND, d));
  }

  const cSand = GE.color(0xc9b47e), cGrassA = GE.color(0x5c8a2e), cGrassB = GE.color(0x3f6b23);
  const cRock = GE.color(0x6f6a62), cSnow = GE.color(0xf2f4f7), cDirt = GE.color(0x6b5236);
  function terrainColor(x, y, z, ny, out) {
    const n = noise.noise2(x * 0.05, z * 0.05) * 0.5 + 0.5;
    GE.mix3(out, cGrassA, cGrassB, n);
    const dirt = GE.smoothstep(0.35, 0.7, noise.noise2(x * 0.02 + 40, z * 0.02) * 0.5 + 0.5) * 0.5;
    GE.mix3(out, out, cDirt, dirt);
    GE.mix3(out, out, cSand, 1 - GE.smoothstep(1.2, 2.6, y));
    GE.mix3(out, out, cRock, 1 - GE.smoothstep(0.72, 0.86, ny));
    GE.mix3(out, out, cSnow, GE.smoothstep(34, 40, y + n * 4) * GE.smoothstep(0.6, 0.8, ny));
  }

  const terrainGeo = Geometry.terrain(SIZE, SEG, heightAt, terrainColor);
  const terrain = new MeshNode(renderer.createMesh(terrainGeo), new Material({ roughness: 0.92 }), 'terrain');
  scene.add(terrain);

  const water = new MeshNode(
    renderer.createMesh(Geometry.plane(4000, 4000)),
    new Material({ color: 0x1a5a78, roughness: 0.06, metallic: 0.0 }), 'water');
  water.castShadow = false;
  scene.add(water);

  // ------------------------------------------------------------------ meshes
  const mesh = (g) => renderer.createMesh(g);
  const M = {
    trunk: mesh(Geometry.cylinder(0.16, 0.28, 2.4, 7, false)),
    pineHi: mesh(Geometry.cone(1.6, 3.4, 12)),
    pineLo: mesh(Geometry.cone(1.6, 3.4, 5)),
    pineTopHi: mesh(Geometry.cone(1.1, 2.6, 12)),
    pineTopLo: mesh(Geometry.cone(1.1, 2.6, 5)),
    blobHi: mesh(Geometry.flatShade(Geometry.displace(Geometry.sphere(1.7, 10, 7), (x, y, z) => {
      const s = 1 + noise.noise2(x * 1.3 + 7, z * 1.3 + y) * 0.25; return [x * s, y * s * 0.8, z * s];
    }))),
    blobLo: mesh(Geometry.flatShade(Geometry.sphere(1.6, 5, 4))),
    sphere: mesh(Geometry.sphere(1, 40, 28)),
    sphereLo: mesh(Geometry.sphere(1, 12, 8)),
    box: mesh(Geometry.box(1, 1, 1)),
    pillar: mesh(Geometry.cylinder(0.55, 0.65, 1, 20)),
    disc: mesh(Geometry.cylinder(PLAZA_R, PLAZA_R + 0.4, 0.6, 64)),
    pole: mesh(Geometry.cylinder(0.08, 0.1, 4, 8)),
    crystal: mesh(Geometry.flatShade(Geometry.sphere(1, 6, 2))),
  };
  const rockMeshes = [0, 1, 2].map((i) => mesh(Geometry.flatShade(Geometry.displace(Geometry.sphere(1, 9, 6), (x, y, z) => {
    const s = 1 + noise.noise2(x * 1.7 + i * 13, z * 1.7 + y * 1.3) * 0.35;
    return [x * s, y * s * 0.65, z * s];
  }))));

  // ------------------------------------------------------------------ materials
  const mat = {
    bark: new Material({ color: 0x5a3d26, roughness: 0.95 }),
    pine: new Material({ color: 0x2f5a2a, roughness: 0.85 }),
    leaf: new Material({ color: 0x4f8a2f, roughness: 0.8 }),
    rock: new Material({ color: 0x8a857c, roughness: 0.9 }),
    stone: new Material({ color: 0xb8b2a6, roughness: 0.75 }),
    metalDark: new Material({ color: 0x2a2c30, roughness: 0.35, metallic: 1 }),
    lampGlow: new Material({ color: 0xffe2b0, emissive: 0xffc070, emissiveIntensity: 6 }),
    crystal: new Material({ color: 0x66e0ff, roughness: 0.15, emissive: 0x2fb8ff, emissiveIntensity: 2.2 }),
  };

  // Procedural stone-tile texture for the plaza.
  function tileTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d'), tr = GE.rng(7), n = 8, s = 512 / n;
    g.fillStyle = '#6d6a63';
    g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = 150 + Math.floor(tr() * 50);
        g.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
        g.fillRect(x * s + 3, y * s + 3, s - 6, s - 6);
        for (let k = 0; k < 90; k++) {
          const d = Math.floor(tr() * 40) - 20;
          g.fillStyle = `rgba(${v + d},${v + d - 4},${v + d - 12},0.5)`;
          g.fillRect(x * s + 3 + tr() * (s - 8), y * s + 3 + tr() * (s - 8), 3, 3);
        }
      }
    }
    return renderer.createTexture(c);
  }
  mat.tiles = new Material({ color: 0xffffff, roughness: 0.7, map: tileTexture(), mapScale: [5, 5] });

  // ------------------------------------------------------------------ colliders
  const colliders = new GE.SpatialHash(8);
  const addCollider = (x, z, r, top) => { const o = { x, z, r, top }; colliders.insert(o, x, z, r); };

  // ------------------------------------------------------------------ forest
  function slopeAt(x, z) {
    const e = 1.5;
    const dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e);
    return 2 * e / Math.hypot(dx, 2 * e, dz); // normal.y
  }

  let trees = 0;
  for (let i = 0; i < 9000 && trees < 3600; i++) {
    const x = R(-HALF * 0.85, HALF * 0.85), z = R(-HALF * 0.85, HALF * 0.85);
    const h = heightAt(x, z);
    if (h < 2.8 || h > 30) continue;
    if (Math.hypot(x - plaza.x, z - plaza.z) < PLAZA_R + 6) continue;
    if (noise.noise2(x * 0.012 + 300, z * 0.012) < -0.12) continue; // clearings
    if (slopeAt(x, z) < 0.82) continue;
    trees++;
    const s = R(0.75, 1.45);
    const tree = new Node('tree');
    tree.static = true;
    tree.setPosition(x, h - 0.15, z).setRotation(0, R(0, 6.28), 0).setScale(s, s * R(0.9, 1.15), s);
    const trunk = new MeshNode(M.trunk, mat.bark);
    trunk.static = true;
    trunk.setPosition(0, 1.2, 0);
    trunk.maxDistance = 260;
    tree.add(trunk);
    const pine = h > 14 || rand() < 0.55;
    const tint = (n) => { n.tint[0] = R(0.8, 1.15); n.tint[1] = R(0.85, 1.15); n.tint[2] = R(0.8, 1.1); };
    if (pine) {
      const a = new MeshNode(M.pineHi, mat.pine);
      a.lods = [{ mesh: M.pineHi, distance: 70 }, { mesh: M.pineLo, distance: 420 }];
      a.static = true; a.setPosition(0, 3.4, 0); tint(a);
      const b = new MeshNode(M.pineTopHi, mat.pine);
      b.lods = [{ mesh: M.pineTopHi, distance: 70 }, { mesh: M.pineTopLo, distance: 420 }];
      b.static = true; b.setPosition(0, 5.3, 0); b.tint.set(a.tint);
      tree.add(a); tree.add(b);
    } else {
      const a = new MeshNode(M.blobHi, mat.leaf);
      a.lods = [{ mesh: M.blobHi, distance: 80 }, { mesh: M.blobLo, distance: 420 }];
      a.static = true; a.setPosition(0, 3.3, 0); tint(a);
      tree.add(a);
    }
    scene.add(tree);
    addCollider(x, z, 0.3 * s, h + 6 * s);
  }

  // ------------------------------------------------------------------ rocks
  for (let i = 0; i < 1100; i++) {
    const x = R(-HALF * 0.9, HALF * 0.9), z = R(-HALF * 0.9, HALF * 0.9);
    const h = heightAt(x, z);
    if (h < -1 || Math.hypot(x - plaza.x, z - plaza.z) < PLAZA_R + 3) continue;
    const s = rand() < 0.08 ? R(2.5, 5) : R(0.3, 1.4);
    const rock = new MeshNode(rockMeshes[i % 3], mat.rock);
    rock.static = true;
    rock.setPosition(x, h + s * 0.15, z).setRotation(R(-0.3, 0.3), R(0, 6.28), R(-0.3, 0.3)).setScale(s, s * R(0.7, 1.1), s);
    const g = R(0.75, 1.1); rock.tint[0] = g; rock.tint[1] = g * R(0.95, 1.02); rock.tint[2] = g * R(0.9, 1.0);
    rock.maxDistance = s > 2 ? Infinity : 200;
    scene.add(rock);
    if (s > 0.6) addCollider(x, z, s * 0.9, h + s * 0.7);
  }

  // ------------------------------------------------------------------ plaza
  const P = new Node('plaza');
  P.setPosition(plaza.x, plaza.y, plaza.z);
  scene.add(P);

  const floor = new MeshNode(M.disc, mat.tiles);
  floor.setPosition(0, -0.25, 0);
  P.add(floor);

  // Two rows of material spheres: rough -> smooth plastic, rough -> smooth gold.
  const showcase = [];
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 2.6, z = row === 0 ? -3.2 : -6.4;
      const ped = new MeshNode(M.pillar, mat.stone);
      ped.setPosition(x, 0.55, z).setScale(1, 1.1, 1);
      P.add(ped);
      const m = new Material(row === 0
        ? { color: 0xc8202a, roughness: 1 - i / 5, metallic: 0 }
        : { color: 0xffc356, roughness: 1 - i / 5, metallic: 1 });
      const sph = new MeshNode(M.sphere, m);
      sph.lods = [{ mesh: M.sphere, distance: 60 }, { mesh: M.sphereLo, distance: 600 }];
      sph.setPosition(x, 1.85, z).setScale(0.75);
      P.add(sph);
      addCollider(plaza.x + x, plaza.z + z, 0.7, plaza.y + 2.6);
    }
  }

  // Central crystal with orbiting colored lights.
  const crystalBase = new MeshNode(M.pillar, mat.metalDark);
  crystalBase.setPosition(0, 0.4, 4).setScale(2.2, 0.8, 2.2);
  P.add(crystalBase);
  addCollider(plaza.x, plaza.z + 4, 1.6, plaza.y + 1);
  const crystal = new MeshNode(M.crystal, mat.crystal);
  crystal.setPosition(0, 3.2, 4).setScale(0.9, 1.7, 0.9);
  P.add(crystal);
  const crystalLight = new PointLight(0x59d0ff, 9, 16);
  crystalLight.setPosition(0, 3.2, 4);
  P.add(crystalLight);

  const orbitColors = [0xff4040, 0xffa020, 0xfff040, 0x40ff70, 0x4090ff, 0xc050ff];
  const orbiters = orbitColors.map((col, i) => {
    const n = new Node('orbiter');
    const orb = new MeshNode(M.sphereLo, new Material({ color: col, emissive: col, emissiveIntensity: 5 }));
    orb.setScale(0.22);
    orb.castShadow = false;
    n.add(orb);
    n.add(new PointLight(col, 6, 11));
    P.add(n);
    return { node: n, phase: (i / orbitColors.length) * Math.PI * 2 };
  });

  // Floating metallic cubes.
  const cubeMats = [
    new Material({ color: 0xd8dde3, roughness: 0.25, metallic: 1 }),
    new Material({ color: 0xc87533, roughness: 0.35, metallic: 1 }),
    new Material({ color: 0x2b6cff, roughness: 0.4, metallic: 0 }),
  ];
  const cubes = [];
  for (let i = 0; i < 5; i++) {
    const c = new MeshNode(M.box, cubeMats[i % 3]);
    c.setScale(1.1);
    P.add(c);
    cubes.push({ node: c, angle: (i / 5) * Math.PI * 2, speed: R(0.2, 0.45), spin: R(0.5, 1.4) });
  }

  // Lamp posts around the plaza edge.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.26;
    const x = Math.cos(a) * (PLAZA_R - 1.2), z = Math.sin(a) * (PLAZA_R - 1.2);
    const pole = new MeshNode(M.pole, mat.metalDark);
    pole.setPosition(x, 2, z);
    P.add(pole);
    const head = new MeshNode(M.sphereLo, mat.lampGlow);
    head.setPosition(x, 4.15, z).setScale(0.3);
    head.castShadow = false;
    P.add(head);
    const light = new PointLight(0xffb060, 7, 15);
    light.setPosition(x, 4.1, z);
    P.add(light);
    addCollider(plaza.x + x, plaza.z + z, 0.15, plaza.y + 4.4);
  }

  // ------------------------------------------------------------------ player
  const controller = new GE.CameraController(camera, input, {
    mode: 'fly', heightAt, colliders, minGround: -1.2,
  });
  camera.position[0] = plaza.x + 2;
  camera.position[1] = plaza.y + 4.5;
  camera.position[2] = plaza.z + 24;
  camera.lookAt(plaza.x, plaza.y + 1.8, plaza.z - 2);

  // ------------------------------------------------------------------ HUD + controls
  const hudEl = document.getElementById('hud');
  const helpEl = document.getElementById('help');
  const lockEl = document.getElementById('lock');
  let timeOfDay = 16.4, timeRunning = true, scaleIdx = 0, hudTimer = 0;
  const scales = [1, 0.75, 0.5];
  scene.setTimeOfDay(timeOfDay);

  function updateHud() {
    const h = Math.floor(timeOfDay), m = Math.floor((timeOfDay - h) * 60);
    hudEl.textContent =
      `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}${timeRunning ? '' : ' (paused)'}   ·   ` +
      `${controller.mode === 'fly' ? 'Flying' : 'Walking'}   ·   ` +
      `Shadows ${renderer.shadows.enabled ? 'on' : 'off'}   ·   ` +
      `Render scale ${Math.round(renderer.renderScale * 100)}%`;
  }
  updateHud();

  engine.onUpdate = (dt, time) => {
    if (input.wasPressed('KeyF')) controller.toggleMode();
    if (input.wasPressed('KeyG')) renderer.shadows.enabled = !renderer.shadows.enabled;
    if (input.wasPressed('KeyT')) timeRunning = !timeRunning;
    if (input.wasPressed('KeyH')) helpEl.classList.toggle('hidden');
    if (input.wasPressed('KeyP')) engine.toggleStats();
    if (input.wasPressed('KeyR')) { scaleIdx = (scaleIdx + 1) % scales.length; renderer.renderScale = scales[scaleIdx]; }
    if (input.wasPressed('Escape')) input.exitLock();

    let dTime = timeRunning ? dt / 20 : 0; // one in-game hour every 20 seconds
    if (input.isDown('BracketRight')) dTime += dt * 3;
    if (input.isDown('BracketLeft')) dTime -= dt * 3;
    if (dTime !== 0) {
      timeOfDay = (((timeOfDay + dTime) % 24) + 24) % 24;
      scene.setTimeOfDay(timeOfDay);
    }

    controller.update(dt);

    crystal.setRotation(0, time * 0.6, 0);
    crystal.position[1] = 3.2 + Math.sin(time * 1.3) * 0.25;
    for (const o of orbiters) {
      const a = time * 0.7 + o.phase;
      o.node.setPosition(Math.cos(a) * 5, 3 + Math.sin(a * 2) * 0.8, 4 + Math.sin(a) * 5);
    }
    for (const c of cubes) {
      const a = c.angle + time * c.speed;
      c.node.setPosition(Math.cos(a) * 9, 4.5 + Math.sin(time * 0.9 + c.angle) * 0.6, Math.sin(a) * 9);
      c.node.setRotation(time * c.spin, time * c.spin * 0.7, 0);
    }

    lockEl.style.display = input.locked ? 'none' : 'block';
    hudTimer -= dt;
    if (hudTimer <= 0) { updateHud(); hudTimer = 0.25; }
  };

  engine.start();
  // Exposed for tinkering in the browser console.
  window.demo = { engine, scene, camera, renderer, controller, plaza, heightAt };
})();
