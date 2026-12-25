// For each RTL line (raw sent-message form), check every paren/$ placement:
// "(" must be RIGHT of the next char, ")" must be LEFT of the previous char,
// for chars adjacent in logical order that are Hebrew (R) - i.e. the paren hugs its Hebrew neighbour.
import { createRequire } from 'module'; import fs from 'fs';
const require = createRequire(process.env.PLAYWRIGHT_DIR || (process.cwd() + '/'));
const { webkit } = require('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const lines = fs.readFileSync(new URL('proof-lines.txt', import.meta.url).pathname, 'utf8').trim().split('\n');
const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
const stub = `window.chrome={runtime:{id:'x',lastError:null},storage:{local:{get:(d,cb)=>cb({enabled:true,sites:{}})},onChanged:{addListener(){}}}};`;
const b = await webkit.launch(); const page = await b.newPage();
await page.setViewportSize({ width: 3000, height: 900 });
const __html = `<!doctype html><html><head><meta charset="utf-8"></head><body style="font:16px sans-serif"><main><user-query><div class="query-text">${lines.map((l,i)=>`<p class="query-text-line" id="q${i}">${esc(l)}</p>`).join('')}</div></user-query></main></body></html>`;
await page.route("https://gemini.google.com/**", r => r.fulfill({ contentType: "text/html; charset=utf-8", body: __html }));
await page.goto("https://gemini.google.com/app");
await page.addStyleTag({ path: ROOT + 'rtl.css' }); await page.addScriptTag({ content: stub });
await page.addScriptTag({ path: ROOT + 'sites.js' }); await page.addScriptTag({ path: ROOT + 'rtl.js' });
await page.waitForTimeout(150);
const r = await page.evaluate((n) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = document.getElementById('q' + i); const t = p.firstChild; const s = t.nodeValue;
    if (getComputedStyle(p).direction !== 'rtl') continue;
    const x = k => { const r = document.createRange(); r.setStart(t, k); r.setEnd(t, k + 1); const b = r.getBoundingClientRect(); return (b.left + b.right) / 2; };
    const isHeb = c => /[\u0590-\u05FF]/.test(c);
    let bad = [];
    for (let k = 0; k < s.length; k++) {
      // a formula $...$ directly followed by Hebrew (after optional space/punct): formula must be RIGHT of that Hebrew
      if (s[k] === '(' && k + 1 < s.length && isHeb(s[k + 1]) && !(x(k) > x(k + 1))) bad.push('"(" before ' + s.slice(k, k + 6));
      if (s[k] === ')' && k > 0 && isHeb(s[k - 1]) && !(x(k) < x(k - 1))) bad.push('")" after ' + s.slice(k - 5, k + 1));
    }
    // formula order on the line: k-th formula should be right of the (k+1)-th
    const re = /\$[^$]+\$/g; let m, prev = null;
    while ((m = re.exec(s))) { const c = x(m.index + 1); if (prev !== null && c > prev) bad.push('formula order at ' + m[0].slice(0, 12)); prev = c; }
    out.push({ i, bad, txt: s.slice(0, 40) });
  }
  return out;
}, lines.length);
let f = 0; for (const o of r) { if (o.bad.length) f++; console.log((o.bad.length ? 'FAIL ' : 'ok   ') + String(o.i).padStart(2) + ' ' + o.bad.slice(0, 3).join(' | ') + '  ' + o.txt); }
console.log(f + ' raw lines with misplaced parens/formulas'); await b.close();
