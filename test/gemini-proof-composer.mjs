// Real math-student proof (test/proof-lines.txt) on a routed gemini.google.com page, WebKit only.
// Run: PLAYWRIGHT_DIR=<dir>/node_modules/ node test/gemini-proof-<name>.mjs
import { createRequire } from 'module'; import fs from 'fs';
const require = createRequire(process.env.PLAYWRIGHT_DIR || (process.cwd() + '/'));
const { webkit } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const lines = fs.readFileSync(new URL('proof-lines.txt', import.meta.url).pathname, 'utf8').trim().split('\n');
const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
let state = { enabled: true, sites: {} }; const listeners = [];
const b = await webkit.launch(); const page = await b.newPage();
await page.setViewportSize({ width: 1400, height: 900 });
const __html = `<!doctype html><html><head><meta charset="utf-8"><style>.ql-editor{text-align:left}</style></head><body style="font:16px sans-serif"><main>
<user-query><div class="query-text">${lines.map((l,i)=>`<p class="query-text-line" id="q${i}">${esc(l)}</p>`).join('')}</div></user-query></main>
<input-area-v2><rich-textarea><div class="ql-editor" contenteditable="true"><p>placeholder</p></div></rich-textarea></input-area-v2></body></html>`;
await page.route("https://gemini.google.com/**", r => r.fulfill({ contentType: "text/html; charset=utf-8", body: __html }));
await page.goto("https://gemini.google.com/app");
await page.addStyleTag({ path: ROOT + 'rtl.css' });
await page.addScriptTag({ content: `window.__st={enabled:true,sites:{}};window.__ls=[];window.chrome={runtime:{id:'x',lastError:null},storage:{local:{get:(d,cb)=>cb(window.__st)},onChanged:{addListener(f){window.__ls.push(f)}}}};window.__toggle=v=>{window.__st={enabled:v,sites:{}};window.__ls.forEach(f=>f({enabled:{newValue:v}},'local'))};` });
await page.addScriptTag({ path: ROOT + 'sites.js' }); await page.addScriptTag({ path: ROOT + 'rtl.js' });
await page.waitForTimeout(150);
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const textBefore = await page.$eval('user-query', e => e.textContent);
// type the proof into the composer (paste-like: replace children, fire input)
await page.evaluate((ls) => { const ed = document.querySelector('.ql-editor'); ed.innerHTML = ls.map(l => `<p>${l.replace(/&/g,'&amp;').replace(/</g,'&lt;')}</p>`).join(''); ed.dispatchEvent(new InputEvent('input', { bubbles: true })); }, lines);
await page.waitForTimeout(100);
const comp = await page.$$eval('.ql-editor > p', ps => ps.map(p => getComputedStyle(p).direction + '/' + getComputedStyle(p).textAlign));
const want = lines.map(l => /^\$\$/.test(l) ? 'any' : 'rtl');
let cbad = 0; comp.forEach((c, i) => { if (want[i] !== 'any' && !c.startsWith('rtl')) { cbad++; console.log('     composer line ' + i + ' -> ' + c + '  ' + lines[i].slice(0, 40)); } });
ok(cbad === 0, `composer: all ${want.filter(w => w === 'rtl').length} Hebrew lines rtl (incl. lines opening with a formula)`);
ok(comp[19].endsWith('start') || comp[19].endsWith('right'), 'composer line 19 right-aligned: ' + comp[19]);
// raw formula order in sent message (lines 10,19,20,25)
const order = await page.evaluate(() => [10, 19, 20, 25].map(i => {
  const spans = [...document.querySelectorAll('#q' + i + ' [data-ghrf-math]')];
  const xs = spans.map(s => { const r = s.getClientRects()[0]; return { x: r.left + r.width / 2, top: r.top }; });
  for (let j = 1; j < xs.length; j++) if (Math.abs(xs[j].top - xs[j-1].top) < 4 && xs[j].x > xs[j-1].x) return [i, false, spans.length];
  return [i, true, spans.length];
}));
for (const [i, good, n] of order) ok(good && n > 1, `sent message line ${i}: ${n} formulas, right-to-left order`);
ok(await page.$eval('user-query', e => e.textContent) === textBefore, 'sent message text content unchanged (copy/paste safe)');
// toggle off -> everything reverts
await page.evaluate(() => window.__toggle(false)); await page.waitForTimeout(100);
ok(await page.$$eval('[data-ghrf-math]', x => x.length) === 0, 'off: formula spans unwrapped');
ok(await page.$eval('#q10', p => p.childNodes.length) === 1, 'off: line text merged back into one text node');
ok(await page.$eval('.ql-editor > p:nth-child(20)', p => getComputedStyle(p).unicodeBidi) !== 'isolate', 'off: composer rules cleared');
await page.evaluate(() => window.__toggle(true)); await page.waitForTimeout(100);
ok(await page.$$eval('#q10 [data-ghrf-math]', x => x.length) === 3, 'on again: formulas re-isolated');
await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS');
