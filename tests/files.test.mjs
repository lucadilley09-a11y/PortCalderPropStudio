import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:8123';
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(BASE + '/index.html'); await page.waitForTimeout(1200);
const R = []; const check = (n, ok, i) => R.push((ok ? 'PASS ' : 'FAIL ') + n + (i ? ' :: ' + i : ''));
await page.setInputFiles('#fileOpen', 'tests/out/shed.glb'); await page.waitForTimeout(800);
let s = await page.evaluate(() => ({ name: PS.Doc.prop.name, n: PS.Doc.parts.length }));
check('open .glb made here', s.n === 25, JSON.stringify(s));
await page.setInputFiles('#fileOpen', 'tests/legacy.pcps'); await page.waitForTimeout(800);
s = await page.evaluate(() => ({ name: PS.Doc.prop.name, n: PS.Doc.parts.length, rot: PS.Q.toEuler(PS.Doc.parts[0].rot) }));
check('open old .pcps project', s.n === 1 && Math.abs(s.rot[1] - 28.65) < 0.1, JSON.stringify(s));
await page.setInputFiles('#fileOpen', 'tests/newq.json'); await page.waitForTimeout(800);
s = await page.evaluate(() => ({ n: PS.Queue.data.items.length, shed: PS.Queue.item('ff-shed').desc, ui: document.querySelector('#panelBody').textContent.includes('secret') }));
check('load request list merges', s.n === 12 && s.shed === 'changed desc' && !s.ui, JSON.stringify(s));
// hidden intent never in DOM
const leak = await page.evaluate(() => { const items = PS.Queue.data.items.filter(i=>i.intent); return items.some((i) => document.body.innerText.includes(i.intent.slice(0, 30))); });
check('hidden descriptions never shown', !leak);
// offline: service worker can't register on http (localhost is allowed though)
console.log(R.join('\n')); console.log(errs.join('\n') || 'no page errors'); await browser.close();
