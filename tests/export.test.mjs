import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:8123';
import fs from 'node:fs';
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message + '\n' + e.stack));
await page.goto(BASE + '/index.html');
await page.waitForTimeout(1500);
await page.click('#panelClose');
// Open shed request
await page.evaluate(async () => { const it = PS.Queue.data.items[0]; await (async () => { document.querySelector('#bTitle').click(); })(); });
await page.waitForTimeout(400);
await page.locator('.q-main').first().click();
await page.waitForTimeout(400);
// add template shed
await page.click('#bAdd'); await page.waitForTimeout(300);
await page.locator('.tab', { hasText: 'Ready-made' }).click(); await page.waitForTimeout(2500);
await page.screenshot({ path: 'tests/out/02-templates.png' });
await page.locator('.tile', { hasText: 'Shed' }).click(); await page.waitForTimeout(1500);
await page.screenshot({ path: 'tests/out/03-shed.png' });
const info = await page.evaluate(() => ({ parts: PS.Doc.parts.length, sel: PS.Editor.sel.size, name: PS.Doc.prop.name, saved: PS.Doc.saved }));
console.log('after template', JSON.stringify(info));
// export glb in page
const r = await page.evaluate(async () => { const r = await PS.GLB.exportGLB(PS.Doc.prop, { request: PS.Queue.itemForProp(PS.Doc.prop.id) }); return { stats: r.stats, report: r.report, b64: (() => { const u = new Uint8Array(r.glb); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); })() }; });
fs.writeFileSync('tests/out/shed.glb', Buffer.from(r.b64, 'base64'));
console.log('export', JSON.stringify(r.stats), JSON.stringify(r.report.fixes));
// all templates export
const all = await page.evaluate(async () => { const out = {}; for (const t of PS.Templates.TEMPLATES) { const parts = PS.Templates.instantiate(t.id); const r = await PS.GLB.exportGLB({ name: t.label, parts }, {}); out[t.id] = { stats: r.stats, fixes: r.report.fixes }; } return out; });
for (const k in all) console.log(k, JSON.stringify(all[k].stats), JSON.stringify(all[k].fixes));
console.log(errs.join('\n') || 'no errors');
await browser.close();
