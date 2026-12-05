import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:8123';
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, hasTouch: true });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message + '\n' + e.stack));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(BASE + '/index.html');
await page.waitForTimeout(1200);
await page.evaluate(() => document.querySelector('#panelClose').click());
const cdp = await ctx.newCDPSession(page);
const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
const sleep = (ms) => page.waitForTimeout(ms);
async function drag(x0, y0, x1, y1, steps = 12) { await touch('touchStart', [[x0, y0]]); for (let i = 1; i <= steps; i++) { await touch('touchMove', [[x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps]]); await sleep(16); } await touch('touchEnd', []); await sleep(100); }
async function tap(x, y) { await touch('touchStart', [[x, y]]); await sleep(40); await touch('touchEnd', []); await sleep(120); }
const st = () => page.evaluate(() => ({ parts: PS.Doc.parts.length, sel: [...PS.Editor.sel], hist: PS.Doc.history.length, orbit: { ...PS.View.orbit, target: PS.View.orbit.target.map((v) => +v.toFixed(3)) }, pos: PS.Doc.parts.map((p) => p.pos.map((v) => +v.toFixed(3))) }));
const results = [];
const check = (name, ok, info) => { results.push((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' :: ' + info : '')); };

// Start a fresh prop
await page.evaluate(async () => { const p = PS.Parts.newProp('Touch test'); PS.App.openProp(p, true); });
await sleep(300);
// Add a block via sheet with taps
await tap(480, 718); await sleep(300);
const tileBox = await page.locator('.tile').first().boundingBox();
await tap(tileBox.x + 40, tileBox.y + 40); await sleep(800);
let s = await st();
check('add block by tap', s.parts === 1 && s.sel.length === 1, JSON.stringify(s.pos));
await page.evaluate(() => { document.querySelector('#sheetClose').click(); PS.View.frame(null, true); });
await sleep(300);
// project the part centre to screen
const centre = async (i = 0) => page.evaluate((i) => { const p = PS.Doc.parts[i]; const q = PS.View.project(p.pos); const r = PS.View.canvasRect(); return [q.x + r.left, q.y + r.top]; }, i);
let [cx, cy] = await centre();
// tap empty -> deselect
await tap(100, 400); s = await st(); check('tap empty deselects', s.sel.length === 0);
// tap part -> select
await tap(cx, cy); s = await st(); check('tap selects', s.sel.length === 1);
// drag selected part -> moves, one undo step
const before = s.pos[0].slice(), h0 = s.hist;
await drag(cx, cy, cx + 150, cy + 10); s = await st();
check('drag moves part', Math.hypot(s.pos[0][0] - before[0], s.pos[0][2] - before[2]) > 0.3 && Math.abs(s.pos[0][1] - before[1]) < 0.01, JSON.stringify(before) + ' -> ' + JSON.stringify(s.pos[0]));
check('drag = one undo step', s.hist === h0 + 1, h0 + '->' + s.hist);
// drag empty -> orbit (and does NOT move part)
const o0 = s.orbit.yaw, p0 = s.pos[0].slice();
await drag(200, 300, 400, 320); s = await st();
check('drag empty orbits', Math.abs(s.orbit.yaw - o0) > 0.5 && JSON.stringify(s.pos[0]) === JSON.stringify(p0));
// pinch zoom
const d0 = s.orbit.dist;
await touch('touchStart', [[600, 400], [700, 400]]); for (let i = 1; i <= 10; i++) { await touch('touchMove', [[600 - i * 15, 400], [700 + i * 15, 400]]); await sleep(16); } await touch('touchEnd', []); await sleep(100);
s = await st(); check('pinch out zooms in', s.orbit.dist < d0 * 0.8, d0.toFixed(2) + '->' + s.orbit.dist.toFixed(2));
check('pinch did not move part', JSON.stringify(s.pos[0]) === JSON.stringify(p0));
// undo
await page.evaluate(() => PS.Doc.undo()); s = await st();
check('undo restores position', JSON.stringify(s.pos[0]) === JSON.stringify(before));
await page.evaluate(() => PS.Doc.redo());
// Gizmo: move arrow up (green)
await page.evaluate(() => PS.View.frame(null, true)); await sleep(300);
const spec = await page.evaluate(() => { const sp = PS.Editor._specs().find((x) => x.kind === 'move' && x.axis === 1); const r = PS.View.canvasRect(); return sp && [sp.x + r.left, sp.y + r.top]; });
s = await st(); const yb = s.pos[0][1];
if (spec) { await drag(spec[0], spec[1], spec[0], spec[1] - 120); s = await st(); check('green arrow lifts part', s.pos[0][1] > yb + 0.1, yb + '->' + s.pos[0][1]); } else check('green arrow exists', false);
// resize: tool size, pull +X dot
await page.evaluate(() => PS.Editor.setTool('resize')); await sleep(200);
const sz = await page.evaluate(() => { const sp = PS.Editor._specs().find((x) => x.kind === 'size' && x.axis === 0 && x.sign === 1); const r = PS.View.canvasRect(); return sp && [sp.x + r.left, sp.y + r.top, sp.s.dx, sp.s.dy]; });
s = await page.evaluate(() => PS.Doc.parts[0].size.slice()); const w0 = s[0];
if (sz) { await drag(sz[0], sz[1], sz[0] + sz[2] * 100, sz[1] + sz[3] * 100); const s2 = await page.evaluate(() => PS.Doc.parts[0].size.slice()); check('size dot stretches', s2[0] > w0 + 0.1, w0 + '->' + s2[0]); } else check('size dot exists', false);
// rotate
await page.evaluate(() => PS.Editor.setTool('rotate')); await sleep(200);
const rs = await page.evaluate(() => { const sp = PS.Editor._specs().find((x) => x.kind === 'rotate' && x.axis === 1); const r = PS.View.canvasRect(); return sp && [sp.x + r.left, sp.y + r.top, sp.o.x + r.left, sp.o.y + r.top]; });
if (rs) { const [hx, hy, ox, oy] = rs; const a0 = Math.atan2(hy - oy, hx - ox), R = Math.hypot(hx - ox, hy - oy); await touch('touchStart', [[hx, hy]]); for (let i = 1; i <= 12; i++) { const a = a0 + (i / 12) * 1.2; await touch('touchMove', [[ox + Math.cos(a) * R, oy + Math.sin(a) * R]]); await sleep(16); } await touch('touchEnd', []); await sleep(100);
  const e = await page.evaluate(() => PS.Q.toEuler(PS.Doc.parts[0].rot)); check('ring turns part', Math.abs(e[1]) >= 45, JSON.stringify(e)); } else check('rotate ring exists', false);
await page.evaluate(() => PS.Editor.setTool('move'));
// duplicate + long press multi select
await page.evaluate(() => PS.Editor.duplicate()); await sleep(200);
await page.evaluate(() => PS.View.frame(null, true)); await sleep(300);
s = await st(); check('duplicate', s.parts === 2 && s.sel.length === 1);
[cx, cy] = await centre(0);
await touch('touchStart', [[cx, cy]]); await sleep(650); await touch('touchEnd', []); await sleep(150);
s = await st(); check('long-press adds to selection', s.sel.length === 2, JSON.stringify(s.sel));
// double tap frames
await tap(100, 400); const t0 = (await st()).orbit.dist;
[cx, cy] = await centre(1); const tt=Date.now(); await touch('touchStart', [[cx, cy]]); await touch('touchEnd', []); await sleep(80); await touch('touchStart', [[cx, cy]]); await touch('touchEnd', []); console.log('dbl ms', Date.now()-tt); await sleep(900);
s = await st(); check('double-tap zooms to part', s.orbit.dist < t0, t0.toFixed(2) + '->' + s.orbit.dist.toFixed(2));
// paint tool tap
await page.evaluate(() => { PS.Editor.setTool('paint'); PS.Editor.brush = { mat: 'rust', color: null, wear: 2 }; }); await sleep(300);
await page.evaluate(() => document.querySelector('#sheetClose').click()); await page.evaluate(() => PS.Editor.setTool('paint'));
await sleep(200); await page.evaluate(() => { document.querySelector('#sheet').hidden = true; });
[cx, cy] = await centre(1); await tap(cx, cy); await sleep(100);
const m = await page.evaluate(() => PS.Doc.parts[1].mat); check('paint tool paints on tap', m === 'rust', m);
await page.screenshot({ path: 'tests/out/04-touch.png' });
// walk mode
await page.evaluate(() => { PS.Editor.setTool('move'); PS.App.startWalk(); }); await sleep(400);
const stick = await page.locator('#stick').boundingBox();
const wp0 = await page.evaluate(() => PS.View.walk.pos.slice());
await touch('touchStart', [[stick.x + 75, stick.y + 75]]); for (let i = 1; i <= 5; i++) { await touch('touchMove', [[stick.x + 75, stick.y + 75 - i * 12]]); await sleep(16); } await sleep(700); await touch('touchEnd', []);
const wp1 = await page.evaluate(() => PS.View.walk.pos.slice());
check('walk stick moves player', Math.hypot(wp1[0] - wp0[0], wp1[2] - wp0[2]) > 1, JSON.stringify(wp0) + '->' + JSON.stringify(wp1));
await page.evaluate(() => document.querySelector('#wCam').click()); await sleep(300);
await page.screenshot({ path: 'tests/out/05-walk3rd.png' });
await page.evaluate(() => document.querySelector('#wExit').click());
// persistence: reload, prop restored
await page.evaluate(() => PS.Doc.save()); await sleep(200);
const id = await page.evaluate(() => PS.Doc.prop.id);
await page.reload(); await sleep(1500);
const after = await page.evaluate(() => ({ id: PS.Doc.prop.id, parts: PS.Doc.parts.length }));
check('reload restores the open prop', after.id === id && after.parts === 2, JSON.stringify(after));
console.log(results.join('\n'));
console.log(errs.join('\n') || 'no page errors');
await browser.close();
