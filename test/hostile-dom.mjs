// WebKit test: a Gemini page whose markup matches NONE of our selectors, with the
// site's own dir="auto"/"ltr" on blocks and no <main>. Run: PLAYWRIGHT_DIR=<dir>/node_modules/ node test/hostile-dom.mjs
import { createRequire } from 'module';
const require = createRequire(process.env.PLAYWRIGHT_DIR || (process.cwd() + '/'));
const { webkit } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>.row{display:flex;gap:8px}.ans div{text-align:left}</style></head><body>
<chat-thing class="x9f"><div class="ans">
 <div id="a" dir="auto">React Native מאפשר לבנות אפליקציות לשתי הפלטפורמות</div>
 <div id="b" dir="ltr">$C = \\emptyset$, $D = \\{0\\}$ (כך ש־$C \\preceq D$),</div>
 <div id="c">א. הוכחת <span>C^U ⪯ C^V</span></div>
 <div id="d" dir="auto">How are you?</div>
 <div id="e" dir="ltr">Plain English line.</div>
 <div class="zz"><ul id="ul"><li id="li1"><span>ראשון</span></li><li>שני</li></ul></div>
 <div class="row" id="flex"><svg width="10" height="10"></svg><span>שיחה חדשה</span></div>
</div></chat-thing>
<div contenteditable="true" id="ed"><div>שלום</div></div>
</body></html>`;
const b = await webkit.launch(); const page = await b.newPage();
await page.route('https://gemini.google.com/**', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
await page.goto('https://gemini.google.com/app');
await page.addStyleTag({ path: ROOT + 'rtl.css' });
await page.addScriptTag({ content: `window.__st={enabled:true,sites:{}};window.__ls=[];window.chrome={runtime:{id:'x',lastError:null},storage:{local:{get:(d,cb)=>cb(window.__st)},onChanged:{addListener(f){window.__ls.push(f)}}}};window.__toggle=v=>{window.__st={enabled:v,sites:{}};window.__ls.forEach(f=>f({enabled:{newValue:v}},'local'))};` });
await page.addScriptTag({ path: ROOT + 'sites.js' }); await page.addScriptTag({ path: ROOT + 'rtl.js' });
await page.waitForTimeout(150);
let f = 0; const ok = (c, m) => { if (!c) f++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const st = (sel) => page.$eval(sel, e => getComputedStyle(e).direction + '/' + getComputedStyle(e).textAlign + '/dir=' + e.getAttribute('dir'));
ok((await st('#a')).startsWith('rtl/'), 'site dir="auto" Hebrew line opening with English -> rtl: ' + await st('#a'));
ok((await st('#b')).startsWith('rtl/'), 'site dir="ltr" line opening with a formula -> rtl: ' + await st('#b'));
ok((await st('#c')).startsWith('rtl/'), 'unknown div (not p), starts Hebrew -> rtl: ' + await st('#c'));
ok((await st('#a')).includes('/start/') || (await st('#a')).includes('/right/'), 'overridden line right-aligned despite site text-align:left');
ok(await page.$eval('#d', e => e.getAttribute('dir')) === 'auto', 'English site dir="auto" untouched');
ok(await page.$eval('#e', e => e.getAttribute('dir')) === 'ltr', 'English site dir="ltr" untouched');
ok(await page.$eval('#ul', e => e.getAttribute('dir')) === 'rtl', 'Hebrew list under unknown container -> rtl bullets');
ok(await page.$eval('#flex', e => e.getAttribute('dir')) === null, 'flex UI row not flipped (icon stays put)');
ok(await page.$eval('#ed div', e => e.getAttribute('dir')) === null, 'editor nodes never stamped');
// streaming: new Hebrew block appended into unknown markup
await page.evaluate(() => { const d = document.createElement('div'); d.id = 'n'; d.setAttribute('dir', 'auto'); d.textContent = 'Docker Compose מריץ את Postgres ואת Redis ביחד'; document.querySelector('.ans').appendChild(d); });
await page.waitForTimeout(100);
ok(await page.$eval('#n', e => e.getAttribute('dir')) === 'rtl', 'streamed block in unknown markup -> rtl');
await page.evaluate(() => window.__toggle(false)); await page.waitForTimeout(100);
ok(await page.$eval('#a', e => e.getAttribute('dir')) === 'auto' && await page.$eval('#b', e => e.getAttribute('dir')) === 'ltr', 'off: site dir values restored (auto, ltr)');
ok(await page.$eval('#c', e => e.hasAttribute('dir')) === false && await page.$$eval('[data-ghrf]', x => x.length) === 0, 'off: no stamps left');
await b.close(); console.log(f ? f + ' FAILED' : 'ALL PASS');
