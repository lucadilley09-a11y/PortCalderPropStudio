import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:8123';
import fs from 'node:fs';
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, hasTouch: false, acceptDownloads: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push('pageerror: ' + e.message + '\n' + e.stack)); page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(BASE + '/index.html'); await page.waitForTimeout(1200);
await page.evaluate(() => document.querySelector('#panelClose').click());
const R = []; const check = (n, ok, i) => R.push((ok ? 'PASS ' : 'FAIL ') + n + (i ? ' :: ' + i : ''));
const sleep = (ms) => page.waitForTimeout(ms);
// stacking: two blocks, drag second onto first's top
const res = await page.evaluate(async () => {
  const p = PS.Parts.newProp('Ops'); PS.App.openProp(p, true);
  const a = PS.Parts.makePart({ shape: 'box', size: [1, 1, 1], pos: [0, 0.5, 0] }); const b = PS.Parts.makePart({ shape: 'box', size: [0.4, 0.4, 0.4], pos: [2, 0.2, 0] });
  PS.Doc.edit(() => PS.Doc.parts.push(a, b)); PS.View.frame(null, true); return [a.id, b.id];
});
await sleep(500);
const scr = (pt) => page.evaluate((pt) => { const q = PS.View.project(pt); const r = PS.View.canvasRect(); return [q.x + r.left, q.y + r.top]; }, pt);
let [bx, by] = await scr([2, 0.2, 0]); await page.mouse.click(bx, by); await sleep(100);
let [tx, ty] = await scr([0, 1, 0]);
await page.mouse.move(bx, by); await page.mouse.down(); for (let i = 1; i <= 15; i++) { await page.mouse.move(bx + (tx - bx) * i / 15, by + (ty - by) * i / 15); await sleep(16); } await page.mouse.up(); await sleep(100);
let pos = await page.evaluate(() => PS.Doc.parts[1].pos);
check('drag onto top of another part stacks it', Math.abs(pos[1] - 1.2) < 0.01, JSON.stringify(pos));
// side placement: drag toward side face of big block
[bx, by] = await scr(pos); let [sx, sy] = await scr([0.5, 0.5, -0.2]);
await page.evaluate(() => { PS.View.orbit.yaw = Math.PI / 2 + 0.3; PS.View.applyOrbit(); PS.View.updateCamera(); });
await sleep(200);
[bx, by] = await scr(pos); [sx, sy] = await scr([0.5, 0.45, 0.1]);
await page.mouse.move(bx, by); await page.mouse.down(); for (let i = 1; i <= 15; i++) { await page.mouse.move(bx + (sx - bx) * i / 15, by + (sy - by) * i / 15); await sleep(16); } await page.mouse.up(); await sleep(100);
pos = await page.evaluate(() => PS.Doc.parts[1].pos);
check('drag against a side sits flush beside it', Math.abs(pos[0] - 0.7) < 0.01, JSON.stringify(pos));
// mirror
const m = await page.evaluate(() => { PS.Editor.select([PS.Doc.parts[1].id]); PS.Editor.mirror(0); const c = PS.Doc.parts[2]; return { pos: c.pos, n: PS.Doc.parts.length }; });
check('mirror makes copy on the other side', m.n === 3 && Math.abs(m.pos[0] + 0.7) < 0.01, JSON.stringify(m));
// mirror a rotated wedge: corners should reflect exactly
const mw = await page.evaluate(() => {
  const w = PS.Parts.makePart({ shape: 'wedge', size: [0.6, 0.4, 1], pos: [1.5, 0.2, 0.3], rot: PS.Q.fromEuler(10, 35, 5) });
  PS.Doc.edit(() => PS.Doc.parts.push(w)); PS.Editor.select([w.id]); PS.Editor.mirror(0);
  const c = PS.Doc.parts[PS.Doc.parts.length - 1];
  const g = (p) => { const geo = PS.Shapes.build(p.shape, p.size, p.seed); const out = []; for (let i = 0; i < geo.positions.length; i += 3) { const v = PS.V.add(p.pos, PS.Q.rotate(p.rot, [geo.positions[i], geo.positions[i + 1], geo.positions[i + 2]])); out.push(v.map((x) => x.toFixed(3)).join(',')); } return new Set(out); };
  const A = g(w), B = g(c); let miss = 0; for (const s of A) { const v = s.split(',').map(Number); v[0] = -v[0]; if (!B.has(v.map((x) => (x === 0 ? 0 : x).toFixed(3)).join(','))) miss++; } return miss;
});
check('mirrored wedge is an exact reflection', mw === 0, 'missing verts ' + mw);
// array
const ar = await page.evaluate(() => { const n0 = PS.Doc.parts.length; PS.Editor.select([PS.Doc.parts[0].id]); PS.Editor.array(4, 0, 0.1); return PS.Doc.parts.length - n0; });
check('row of 4 adds 3 copies', ar === 3);
const circ = await page.evaluate(() => { const p = PS.Parts.makePart({ shape: 'box', size: [0.1, 0.1, 0.1], pos: [1, 0, 0] }); PS.Doc.edit(() => PS.Doc.parts.push(p)); PS.Editor.select([p.id]); const n0 = PS.Doc.parts.length; PS.Editor.array(6, 'circle'); return PS.Doc.parts.slice(n0).map((q) => Math.hypot(q.pos[0], q.pos[2]).toFixed(3)); });
check('circle array keeps radius', circ.length === 5 && circ.every((r) => r === '1.000'), circ.join(','));
// group + tap selects group, second tap selects one
await page.evaluate(() => { PS.Doc.edit(() => PS.Doc.parts.slice(2).forEach((p) => { p.hidden = true; })); PS.Editor.select(PS.Doc.parts.slice(0, 2).map((p) => p.id)); PS.Editor.group(); PS.Editor.clear(); PS.View.frame(PS.Doc.parts.slice(0,2), true); });
await sleep(400);
const [gx, gy] = await scr(await page.evaluate(() => PS.Doc.parts[0].pos));
await page.mouse.click(gx, gy); await sleep(80);
let sel = await page.evaluate(() => PS.Editor.sel.size); const dbg = await page.evaluate(([x,y]) => { const h = PS.View.pick(x,y); return h && [h.part.name, h.part.group, PS.Doc.parts.indexOf(h.part)]; }, [gx,gy]); check('tap grouped part selects group', sel === 2, sel + ' hit ' + JSON.stringify(dbg));
await sleep(500); await page.mouse.click(gx, gy); await sleep(80);
sel = await page.evaluate(() => PS.Editor.sel.size); check('second tap picks one part', sel === 1, sel);
// mouse orbit/pan/zoom
const o0 = await page.evaluate(() => ({ ...PS.View.orbit }));
await page.mouse.move(200, 600); await page.mouse.down({ button: 'right' }); await page.mouse.move(300, 560, { steps: 8 }); await page.mouse.up({ button: 'right' });
const o1 = await page.evaluate(() => ({ ...PS.View.orbit }));
check('right-drag pans', Math.abs(o1.target[0] - o0.target[0]) + Math.abs(o1.target[2] - o0.target[2]) > 0.05 && o1.yaw === o0.yaw);
await page.mouse.move(683, 384); await page.mouse.wheel(0, 300); await sleep(100);
const o2 = await page.evaluate(() => PS.View.orbit.dist); check('wheel zooms out', o2 > o1.dist);
// keyboard: ctrl+z, delete, ctrl+d
await page.evaluate(() => { PS.Doc.edit(() => PS.Doc.parts.forEach((p) => { p.hidden = false; })); PS.Editor.select([PS.Doc.parts[2].id]); });
let n = await page.evaluate(() => PS.Doc.parts.length);
await page.keyboard.press('Control+d'); let n2 = await page.evaluate(() => PS.Doc.parts.length); check('Ctrl+D duplicates', n2 === n + 1);
await page.keyboard.press('Delete'); n2 = await page.evaluate(() => PS.Doc.parts.length); check('Delete removes', n2 === n);
await page.keyboard.press('Control+z'); n2 = await page.evaluate(() => PS.Doc.parts.length); check('Ctrl+Z brings it back', n2 === n + 1);
// idle: no rendering after a while
await sleep(1500);
const dc = await page.evaluate(async () => { const r = PS.View.renderer; let calls = 0; const o = r.render.bind(r); r.render = (...a) => { calls++; return o(...a); }; await new Promise((res) => setTimeout(res, 1000)); r.render = o; return calls; });
check('idle editor stops redrawing', dc === 0, dc + ' frames in 1 s');
// bundle export: mark the shed request done with a template, export finished
const bundle = await page.evaluate(async () => {
  const it = PS.Queue.data.items.find((i) => i.id === 'ff-crank');
  const prop = PS.Parts.newProp(it.name, 'req-' + it.id); prop.parts = PS.Templates.instantiate('crank'); it.propId = prop.id; it.status = 'done';
  await PS.Store.put('props', prop.id, prop); await PS.Queue.save();
  const it2 = PS.Queue.data.items.find((i) => i.id === 'ff-drum');
  const p2 = PS.Parts.newProp(it2.name, 'req-' + it2.id); p2.parts = PS.Templates.instantiate('drum').map((p) => Object.assign(p, { pos: [p.pos[0] * 10, p.pos[1] * 10, p.pos[2] * 10], size: p.size.map((v) => v * 10) })); it2.propId = p2.id; it2.status = 'done';
  await PS.Store.put('props', p2.id, p2); await PS.Queue.save();
  window.__saved = null; const orig = PS.download; window.showSaveFilePicker = undefined;
  PS.download = (blob, name) => { window.__saved = { blob, name }; };
  await PS.App.exportFinished(); PS.download = orig;
  const s = window.__saved; const u = new Uint8Array(await s.blob.arrayBuffer()); let str = ''; for (let i = 0; i < u.length; i += 8192) str += String.fromCharCode(...u.subarray(i, i + 8192));
  return { name: s.name, b64: btoa(str) };
});
fs.writeFileSync('tests/out/bundle.zip', Buffer.from(bundle.b64, 'base64'));
check('bundle exported', /fission-factory-props-.*\.zip/.test(bundle.name), bundle.name);
console.log(R.join('\n')); console.log(errs.join('\n') || 'no page errors');
await browser.close();
