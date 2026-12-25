// WebKit regression harness: mock Gemini DOM + the real rtl.css/sites.js/rtl.js.
// Run: PLAYWRIGHT_DIR=<dir containing node_modules/playwright>/node_modules/ node test/webkit-harness.mjs
// (WebKit only - never point this at Chrome/Chromium.)
import { createRequire } from 'module';
const require = createRequire(process.env.PLAYWRIGHT_DIR || (process.cwd() + '/'));
const { webkit } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const K = (tex) => `<span class="math-inline" data-math="${tex}"><span class="katex"><span class="katex-mathml"><math><annotation encoding="application/x-tex">${tex}</annotation></math></span><span class="katex-html">${tex.replace(/\\[a-z]+/g,'')}</span></span></span>`;
const KD = (tex) => `<div class="math-block" data-math="${tex}"><span class="katex-display"><span class="katex"><span class="katex-mathml"><math><annotation>${tex}</annotation></math></span><span class="katex-html">${tex}</span></span></span></div>`;
const cases = [
 ['rtl','השתמש ב-React Native עם Expo SDK ו-TypeScript'],
 ['rtl','תשתמש ב-Next.js App Router עם Server Components ו-Tailwind CSS'],
 ['rtl','ההבדל בין useEffect ל-useLayoutEffect ב-React הוא timing'],
 ['rtl','Docker Compose מריץ את Postgres ואת Redis ביחד'],
 ['rtl','כדאי להגדיר את ה-environment variables בקובץ .env.local'],
 ['rtl','Google Cloud Run מתאים לזה'],
 ['rtl','Minoxidil - תרופה שמגבירה את זרימת הדם'],
 ['rtl','מה ההבדל בין PostgreSQL ל-MongoDB?'],
 ['rtl',`תהי ${K('f:\\mathbb{R}\\to\\mathbb{R}')} פונקציה רציפה בקטע ${K('[a,b]')}`],
 ['rtl',`לפי Rolle's Theorem קיים ${K('c\\in(a,b)')} כך ש-${K("f'(c)=0")}`],
 ['rtl','תהי f פונקציה גזירה ב-x0, אז f רציפה ב-x0'],
 ['rtl',"נגדיר $\\lim_{n\\to\\infty} a_n = L$ ונוכיח ש-$\\sum a_n$ מתכנס"],
 ['rtl','לפי Cauchy-Schwarz inequality מתקיים ש- |<u,v>| ≤ ||u|| ||v||'],
 ['rtl','Lemma: לכל ε>0 קיים δ>0'],
 ['rtl','המחיר הוא $5 ועוד $10 למשלוח'],
 ['ltr','The word שלום means peace'],
 ['ltr','Welcome to Univer (אוניבר), the dating app for students'],
 ['rtl','שלום is how you say hello in Hebrew'],
 [null,'How are you?'],
 [null,'Let f be continuous on [a,b].'],
];
const html = `<!doctype html><html><head><meta charset="utf-8"><style>.katex-display{display:block;margin:1em 0;text-align:center}.katex-mathml{position:absolute;clip:rect(1px,1px,1px,1px);width:1px;height:1px;overflow:hidden}</style></head><body><main>
<message-content class="model-response-text"><div class="markdown markdown-main-panel">
${cases.map((c,i)=>`<p id="c${i}">${c[1]}</p>`).join('\n')}
<p id="pre">הנוסחה היא:</p>${KD('\\int_0^1 x^2\\,dx = \\frac{1}{3}')}
<ul id="ul"><li>ראשון: ${K('x=1')}</li><li>שני ב-Python</li><li>3</li></ul>
<pre id="code"><code>print("שלום")</code></pre>
<p id="stream">React</p>
</div></message-content></main></body></html>`;
const stub = `window.chrome={runtime:{id:'x',lastError:null},storage:{local:{get:(d,cb)=>cb({enabled:true,sites:{}})},onChanged:{addListener(){}}}};`;
const browser = await webkit.launch();
let page;
let fails = 0;
async function load(rootDir, body = html) {
  if (page) await page.close();
  page = await browser.newPage();
  await page.setViewportSize({ width: 800, height: 900 });
  await page.setContent(rootDir ? body.replace('<html>', `<html dir="${rootDir}">`) : body);
  await page.addStyleTag({ path: ROOT + 'rtl.css' });
  await page.addScriptTag({ content: stub });
  await page.addScriptTag({ path: ROOT + 'sites.js' });
  await page.addScriptTag({ path: ROOT + 'rtl.js' });
  await page.waitForTimeout(100);
}
const ok = (cond, msg) => { if (!cond) fails++; console.log((cond ? 'ok   ' : 'FAIL ') + msg); };
const q = (sel, fn) => page.$eval(sel, fn);
await load();
for (let i = 0; i < cases.length; i++) {
  const d = await q('#c' + i, e => e.getAttribute('dir'));
  ok(d === cases[i][0], `want=${cases[i][0]} got=${d}  ${cases[i][1].replace(/<[^>]+>/g,'').slice(0,60)}`);
}
// display math centered: equation box center ≈ column center
const geo = await page.evaluate(() => {
  const col = document.querySelector('.markdown').getBoundingClientRect();
  const r = document.createRange(); r.selectNodeContents(document.querySelector('.math-block .katex-html'));
  const b = r.getBoundingClientRect();
  return { col: (col.left + col.right) / 2, eq: (b.left + b.right) / 2, ta: getComputedStyle(document.querySelector('.katex-display')).textAlign };
});
ok(Math.abs(geo.col - geo.eq) < 3, `display math centered (col ${geo.col.toFixed(0)}, eq ${geo.eq.toFixed(0)}, text-align ${geo.ta})`);
ok(await q('#ul', e => e.getAttribute('dir')) === 'rtl', 'Hebrew list stamped rtl');
ok(await q('#ul li:nth-child(1)', e => getComputedStyle(e).direction) === 'rtl', 'list item with inline math is rtl');
ok(await q('.math-inline .katex', e => getComputedStyle(e).direction) === 'ltr', 'inline math stays ltr');
ok(await q('#code', e => getComputedStyle(e).direction + getComputedStyle(e).textAlign) === 'ltrleft', 'code block ltr/left');
// streaming via in-place characterData edit
await page.evaluate(() => { document.querySelector('#stream').firstChild.nodeValue = 'React Native מאפשר לבנות אפליקציות לשתי הפלטפורמות'; });
await page.waitForTimeout(100);
ok(await q('#stream', e => e.getAttribute('dir')) === 'rtl', 'streamed text edit re-decided to rtl');
// Hebrew UI: html dir=rtl, English answer
const en = `<!doctype html><html><head><meta charset="utf-8"><style>.katex-display{display:block;margin:1em 0;text-align:center}.katex-mathml{position:absolute;clip:rect(1px,1px,1px,1px);width:1px;height:1px;overflow:hidden}</style></head><body><main><message-content class="model-response-text"><div class="markdown">
<p id="e1">How are you?</p><ul id="eul"><li>First item</li><li>Second item</li></ul><p id="h1">שלום, מה שלומך?</p><ul id="hul"><li>פריט</li><li>English item</li></ul></div></message-content></main></body></html>`;
await load('rtl', en);
ok(await q('#eul', e => e.getAttribute('dir')) === 'ltr', 'Hebrew UI: English list stamped ltr (bullets left)');
ok(await q('#e1', e => getComputedStyle(e).direction + getComputedStyle(e).textAlign) === 'ltrstart', 'Hebrew UI: English p reads ltr');
ok(await q('#hul li:nth-child(2)', e => e.getAttribute('dir')) === null, 'Hebrew UI: English item in Hebrew list keeps list side');
ok(await q('#h1', e => e.getAttribute('dir')) === 'rtl', 'Hebrew UI: Hebrew p rtl');
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
