/*
  Hebrew RTL Fix for AI Chats - rtl.js
  Runs on several chatbot hosts (see manifest + the SITES table below). The
  detection is host-agnostic; only the message-container scope is per-site.
  Stamps an EXPLICIT dir="rtl"/"ltr" decided from each block's own text;
  rtl.css defers to [dir] blocks, so the two layers always agree. CSS
  cannot move list markers, table columns, or the blockquote bar, and
  dir="auto" is unusable: its first-strong search skips [dir] descendants
  (a stamped list of stamped items resolves LTR), reads English inside
  isolated code spans, and flips Hebrew lines opening with a Latin term.

  On/off: the popup writes {enabled} to chrome.storage.local. Disabling
  removes every stamp and sets data-ghrf-off on <html>, which gates every
  rtl.css rule - the page returns to exactly what the site rendered, live,
  no reload. Re-enabling reverses both, also live.
*/
(function () {
  "use strict";

  // Double-injection guard (extension reloads can inject twice).
  if (window.__geminiHebrewRtlFixLoaded) return;
  window.__geminiHebrewRtlFixLoaded = true;

  // Blocks that get an explicit dir. ul/ol/table on purpose: gutter,
  // markers, column order follow the CONTAINER. Never add pre/textarea.
  var BLOCK_SELECTOR =
    "p, li, ul, ol, h1, h2, h3, h4, h5, h6, table, td, th, blockquote";
  // The supported-site table (id/label/hosts/scope) lives in sites.js, the
  // single source of truth shared with the popup. It loads before this file
  // (manifest content_scripts js: ["sites.js", "rtl.js"]) and shares the
  // content script's global scope. Guard in case it ever fails to load.
  var SITES = (typeof GHRF_SITES !== "undefined" && GHRF_SITES) || [];
  var FALLBACK_SCOPE = "main";
  // Identify this tab's site (subdomain-tolerant); unknown -> null + <main>.
  function siteForHost() {
    var h = location.hostname;
    for (var i = 0; i < SITES.length; i++) {
      var hosts = SITES[i].hosts;
      for (var j = 0; j < hosts.length; j++) {
        if (h === hosts[j] || h.endsWith("." + hosts[j])) return SITES[i];
      }
    }
    return null;
  }
  var CURRENT_SITE = siteForHost();
  var SITE_ID = CURRENT_SITE ? CURRENT_SITE.id : null;
  // Containers to stamp inside. The composer is NOT stamped (editors wipe
  // attrs on re-render; rtl.css covers it). Selectors are NOT all verified
  // against a live DOM; FALLBACK_SCOPE (<main>) is the resilience net, and
  // the stamper only stamps Hebrew-majority blocks and never overwrites a
  // site's own dir, so a wrong scope degrades to a no-op.
  var SCOPE_SELECTOR = CURRENT_SITE ? CURRENT_SITE.scope : FALLBACK_SCOPE;
  // Never stamp inside these; their text is ignored too (code/math LTR).
  // Union across sites - harmless where a class is absent on a given host.
  var EXCLUDE_CLOSEST =
    "pre, code, code-block, .code-block, .md-code-block, .katex, .katex-display, .math-block, .math-inline, [data-math], mjx-container, .MathJax";

  // Strong-direction WORD RUNS; digits/punctuation are bidi-weak. The vote
  // counts words, not letters: Hebrew words are short (no vowels, prefixes
  // like ב/ל/ו/ה glued on) while English terms are long, so a letter count
  // turned ordinary Hebrew tech sentences ("השתמש ב-React Native עם Expo")
  // LTR. Latin runs need 2+ letters: a lone x, f, a, b is a math variable
  // (or "I"/"a"), not evidence the sentence is English.
  var RTL_RUN = /[\u0590-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC]+/g;
  var LTR_RUN = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]{2,}/g;
  var RTL_RUN_ONE = /[\u0590-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
  var FIRST_WORD_RE = /[\u0590-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC]+|[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]{2,}/;
  // Hebrew wins at >= 30% of counted words.
  var RTL_SHARE = 0.3;
  // Marks our stamps: ours get re-decided later; Gemini's never touched.
  var STAMP_MARK = "data-ghrf";
  // On <html> this gates every rtl.css rule: set = extension plays dead.
  var OFF_ATTR = "data-ghrf-off";
  // Containers hold no meaningful direct text - their direction comes from
  // ALL descendant text. Every other block is a "leaf" that decides from its
  // OWN text only, so a nested sub-list/table (stamped on its own) cannot
  // hijack the outer block's direction.
  var CONTAINER_SELECTOR = "ul, ol, table";
  // URL / email / handle runs are LTR islands whose letters say nothing about
  // the surrounding sentence's language - drop them from the vote (like
  // EXCLUDE_CLOSEST drops code/math), or a single URL flips a Hebrew line LTR.
  var ISLAND_RE = /https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+/gi;
  // Raw (not yet rendered) LaTeX is an island too: mid-stream, before KaTeX
  // renders, Gemini shows "$f'(c)=0$" / "\\frac{a}{b}" as plain text, and
  // its command names (frac, mathbb, int...) would vote English. Inline $...$
  // may not contain Hebrew, so prices like "$5 ועוד $10" keep their words.
  var MATH_SRC_RE = /\$\$[\s\S]*?\$\$|\$[^$\n\u0590-\u05FF]+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\\[A-Za-z]+/g;

  // Word vote over effective text (minus code/math, URL/email and raw-LaTeX
  // islands), not first-strong: "**Minoxidil** - <Hebrew>" stays RTL; RTL
  // wins at >= RTL_SHARE of counted words. No Hebrew -> null (left
  // unstamped, plaintext keeps it LTR) - except under a SITE-set rtl
  // ancestor (Hebrew UI locale), where English is stamped explicit "ltr" so
  // its list bullets / table columns / quote bar do not inherit RTL.
  function decideDir(el) {
    var aggregate = el.matches(CONTAINER_SELECTOR); // ul/ol/table: all text
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var text = "";
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      var parent = node.parentElement; // el itself is never inside code
      if (parent && parent.closest(EXCLUDE_CLOSEST)) continue;
      // Leaf block: ignore text inside a nested block descendant - that block
      // gets its own stamp and must not sway this one's direction.
      if (!aggregate) {
        var nested = false;
        for (var a = parent; a && a !== el; a = a.parentElement) {
          if (a.matches(BLOCK_SELECTOR) || !isInlineBox(a)) { nested = true; break; }
        }
        if (nested) continue;
      }
      text += node.nodeValue;
    }
    var v = vote(text);
    if (v === "latin") return underSiteRtl(el) ? "ltr" : null;
    return v;
  }

  // The word vote on a plain string: "rtl" / "ltr", "latin" (English words
  // but no Hebrew at all), or null (no strong words). Shared by the stamper
  // and the composer styler.
  function vote(text) {
    // URL/email/LaTeX-source islands do not vote
    text = text.replace(ISLAND_RE, " ").replace(MATH_SRC_RE, " ");
    var rtl = (text.match(RTL_RUN) || []).length;
    var ltr = (text.match(LTR_RUN) || []).length;
    if (rtl === 0) return ltr > 0 ? "latin" : null;
    // A line whose first real word is Hebrew is a Hebrew line - the same
    // first-strong rule browsers use for dir="auto", minus its traps (math,
    // URLs and one-letter variables never count as the first word).
    var first = text.match(FIRST_WORD_RE);
    if (first && RTL_RUN_ONE.test(first[0])) return "rtl";
    // Opens with English or a formula: Hebrew still wins at RTL_SHARE.
    return rtl >= (rtl + ltr) * RTL_SHARE ? "rtl" : "ltr";
  }

  // Nearest dir ancestor is the SITE's rtl (not one of our Hebrew stamps:
  // an English item inside our RTL list must keep that list's bullet side).
  function underSiteRtl(el) {
    var a = el.parentElement && el.parentElement.closest("[dir]");
    return !!a && !a.hasAttribute(STAMP_MARK) &&
      (a.getAttribute("dir") || "").toLowerCase() === "rtl";
  }

  function stamp(el) {
    if (el.closest(SKIP_CLOSEST)) return;
    var dir = decideDir(el);
    if (el.hasAttribute("dir") && !el.hasAttribute(STAMP_MARK)) {
      // The SITE set this direction. Override it only to make a Hebrew line
      // RTL (Google marks blocks dir="auto" - first-strong, so "React מאפשר"
      // goes LTR - or a blanket dir="ltr"). The original value is kept in
      // the stamp mark and restored by unstamp(). English is never touched.
      if (dir !== "rtl" || el.getAttribute("dir").toLowerCase() === "rtl") return;
      el.setAttribute(STAMP_MARK, el.getAttribute("dir"));
      el.setAttribute("dir", "rtl");
    } else if (dir === null) {
      if (!el.hasAttribute(STAMP_MARK)) return;
      unstamp(el);
    } else if (el.getAttribute("dir") !== dir) {
      el.setAttribute("dir", dir);
      if (!el.hasAttribute(STAMP_MARK)) el.setAttribute(STAMP_MARK, "");
    }
    if (dir === "rtl") isolateRawMath(el);
  }

  // ---- Selector-free sweep: ANY text with Hebrew, anywhere on the page. ----
  // The per-site container lists are guesses that drift when a site renames
  // things. This finds every text node containing Hebrew, climbs to the
  // block it lays out in (first non-inline ancestor, by computed style), and
  // stamps that block - no class names involved. Flex/grid/inline-block
  // parents are skipped: dir on those reorders UI (icons, buttons), and
  // their text is chrome, not prose.
  var SKIP_CLOSEST = EXCLUDE_CLOSEST + ", [contenteditable], textarea, input, select, script, style, noscript, svg";
  var displayCache = new WeakMap();
  function displayOf(el) {
    var d = displayCache.get(el);
    if (d === undefined) { d = getComputedStyle(el).display; displayCache.set(el, d); }
    return d;
  }
  function isInlineBox(el) {
    var d = displayOf(el);
    return d === "inline" || d === "contents" || d.indexOf("ruby") === 0;
  }
  var PROSE_BLOCK = /^(block|list-item|table-cell|table-caption|flow-root)$/;
  function proseBlockOf(el) {
    while (el && el !== document.body && el !== document.documentElement) {
      if (!isInlineBox(el)) return PROSE_BLOCK.test(displayOf(el)) ? el : null;
      el = el.parentElement;
    }
    return null;
  }
  function sweepHebrew(root) {
    var blocks = new Set();
    if (root.nodeType !== 1) return;
    var own = proseBlockOf(root); // root's text lays out in an ancestor block
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (var t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!RTL_RUN_ONE.test(t.nodeValue)) continue;
      var b = proseBlockOf(t.parentElement);
      if (b) blocks.add(b);
    }
    if (own && blocks.size === 0 && own.hasAttribute(STAMP_MARK)) blocks.add(own);
    blocks.forEach(function (b) {
      if (b.closest(SKIP_CLOSEST)) return;
      stamp(b);
      // A Hebrew item/cell also re-decides its list/table (markers, columns).
      var box = b.matches("li, td, th") && b.parentElement && b.parentElement.closest("ul, ol, table");
      if (box) stamp(box);
    });
  }

  // RAW LaTeX in an RTL line ("נתון כי $A \preceq B$, $C \preceq D$"): two
  // formulas separated only by ", " are one merged LTR run to the bidi
  // algorithm, so a Hebrew reader sees them in REVERSED order. Rendered
  // KaTeX is already isolated by rtl.css rule 4; raw source is not. Where the
  // site shows raw LaTeX in static text (the site's rawMath scope - Gemini's
  // sent user messages), wrap each formula in an LTR isolate span. Text
  // content (and copy/paste) is unchanged: splitText keeps the site's own
  // text node in place, holding the text before the first formula. Never
  // used on streaming answers - the site is still writing into those nodes.
  var RAW_MATH_SCOPE = (CURRENT_SITE && CURRENT_SITE.rawMath) || null;
  var RAW_MATH_MARK = "data-ghrf-math";
  var RAW_MATH_RE = /\$\$[^$]+\$\$|\$[^$\n\u0590-\u05FF]+\$|\\\([^\u0590-\u05FF]+?\\\)|\\\[[^\u0590-\u05FF]+?\\\]/g;
  function isolateRawMath(el) {
    if (!RAW_MATH_SCOPE || el.matches(CONTAINER_SELECTOR) || !el.closest(RAW_MATH_SCOPE)) return;
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var todo = [];
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      var parent = node.parentElement;
      if (parent.closest("[" + RAW_MATH_MARK + "]") || parent.closest(EXCLUDE_CLOSEST)) continue;
      if (parent !== el && parent.closest(BLOCK_SELECTOR) !== el) continue; // nested block: its own stamp
      RAW_MATH_RE.lastIndex = 0;
      if (RAW_MATH_RE.test(node.nodeValue)) todo.push(node);
    }
    todo.forEach(function (t) {
      var m, hits = [];
      RAW_MATH_RE.lastIndex = 0;
      while ((m = RAW_MATH_RE.exec(t.nodeValue))) hits.push([m.index, m[0].length]);
      // Right to left, so earlier offsets stay valid; t keeps the prefix.
      for (var h = hits.length - 1; h >= 0; h--) {
        var formula = t.splitText(hits[h][0]);
        formula.splitText(hits[h][1]);
        var span = document.createElement("span");
        span.setAttribute(RAW_MATH_MARK, "");
        span.setAttribute("dir", "ltr");
        formula.parentNode.insertBefore(span, formula);
        span.appendChild(formula);
      }
    });
  }
  // Undo: put the formula text back and re-merge into the site's text node.
  function unwrapRawMath() {
    var spans = document.querySelectorAll("[" + RAW_MATH_MARK + "]");
    var parents = new Set();
    for (var i = 0; i < spans.length; i++) {
      var sp = spans[i], up = sp.parentNode;
      if (!up) continue;
      while (sp.firstChild) up.insertBefore(sp.firstChild, sp);
      up.removeChild(sp);
      parents.add(up);
    }
    parents.forEach(function (p) { p.normalize(); });
  }

  function stampIn(root) {
    if (root.matches(BLOCK_SELECTOR)) stamp(root);
    var blocks = root.querySelectorAll(BLOCK_SELECTOR);
    for (var i = 0; i < blocks.length; i++) stamp(blocks[i]);
  }

  // Streamed text can flip an enclosing block's balance - re-decide it.
  function stampAncestors(el) {
    for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (p.matches(BLOCK_SELECTOR)) stamp(p);
    }
  }

  var scopeSeen = false;
  function inScope(el) {
    if (el.closest(SCOPE_SELECTOR)) return (scopeSeen = true);
    if (!scopeSeen) scopeSeen = !!document.querySelector(SCOPE_SELECTOR);
    return !scopeSeen && !!el.closest(FALLBACK_SCOPE); // wide net iff renamed
  }

  // Full pass, on enable; nested scope roots skipped (outermost covers).
  function scan() {
    var roots = document.querySelectorAll(SCOPE_SELECTOR);
    for (var i = 0; i < roots.length; i++) {
      var up = roots[i].parentElement;
      if (!(up && up.closest(SCOPE_SELECTOR))) stampIn(roots[i]);
    }
    if (roots.length > 0) scopeSeen = true;
    var main = !roots.length && document.querySelector(FALLBACK_SCOPE);
    if (main) stampIn(main);
    sweepHebrew(document.body);
  }

  // Teardown shared by disable() and the orphan branch: strip our stamp
  // from one element / from every stamped element still in the document.
  function unstamp(el) {
    var orig = el.getAttribute(STAMP_MARK); // site's own dir we overrode, or ""
    if (orig) el.setAttribute("dir", orig); else el.removeAttribute("dir");
    el.removeAttribute(STAMP_MARK);
  }
  function unstampAll() {
    var stamped = document.querySelectorAll("[" + STAMP_MARK + "]");
    for (var i = 0; i < stamped.length; i++) unstamp(stamped[i]);
    unwrapRawMath();
    clearComposerStyles();
  }

  // ---- Composer: per-line direction WITHOUT touching the editor's DOM. ----
  // Rich editors (Quill, ProseMirror) own their nodes - a stamped dir is
  // wiped on re-render, and Quill even reads dir as its own "direction"
  // format. So the per-line vote is written into OUR <style> element as
  // nth-child rules, keyed by a marker on the editor's PARENT (outside the
  // editor's observed subtree). Lines with no strong words stay on rtl.css's
  // plaintext baseline. Without this, a typed line opening with a formula
  // ("$C = \emptyset$, $D = \{0\}$ (כך ש־...)") showed LTR until sent.
  // The two :not(#id) give each rule ID-level specificity: rtl.css rule 3's
  // :is() list contains #prompt-textarea, which lifts that rule to (1,x,y).
  var COMPOSER_SELECTOR = '.ql-editor[contenteditable="true"], .ProseMirror[contenteditable="true"], div[role="textbox"][contenteditable="true"], #prompt-textarea[contenteditable="true"]';
  var COMPOSER_MARK = "data-ghrf-composer";
  var composerStyle = null, composerScheduled = false, composerSeq = 0;
  function scheduleComposer() {
    if (composerScheduled) return;
    composerScheduled = true;
    requestAnimationFrame(function () { composerScheduled = false; if (active) styleComposers(); });
  }
  function styleComposers() {
    var eds = document.querySelectorAll(COMPOSER_SELECTOR);
    var css = "";
    for (var i = 0; i < eds.length; i++) {
      var ed = eds[i], host = ed.parentElement;
      if (!host || ed.parentElement.closest(COMPOSER_SELECTOR)) continue; // nested editor
      var key = host.getAttribute(COMPOSER_MARK);
      if (!key) { key = String(++composerSeq); host.setAttribute(COMPOSER_MARK, key); }
      var kids = ed.children;
      for (var k = 0; k < kids.length; k++) {
        var v = vote(kids[k].textContent || "");
        if (v === "latin") v = "ltr";
        if (!v) continue;
        css += "html:not([" + OFF_ATTR + "]) [" + COMPOSER_MARK + "=\"" + key + "\"] > [contenteditable] > :nth-child(" + (k + 1) + "):not(#ghrf-a):not(#ghrf-b)" +
          "{direction:" + v + " !important;unicode-bidi:isolate !important;text-align:start !important}\n";
      }
    }
    if (!composerStyle) {
      if (!css) return;
      composerStyle = document.createElement("style");
      composerStyle.setAttribute("data-ghrf-style", "");
      (document.head || document.documentElement).appendChild(composerStyle);
    }
    if (composerStyle.textContent !== css) composerStyle.textContent = css;
  }
  function clearComposerStyles() {
    if (composerStyle) composerStyle.textContent = "";
  }

  // Gemini streams CUMULATIVE snapshots (Angular REPLACES nodes per frame;
  // the CSS baseline hides the stamp gap). Restamp only subtrees named by
  // mutation records (node adds, and in-place text edits), once per
  // animation frame - a full rescan per churn frame scales with
  // conversation length. Attributes are not observed,
  // so our own setAttribute can never retrigger: no feedback loop.
  var pending = new Set(), flushScheduled = false;
  var active = false; // mirrors the stored {enabled} flag

  function onMutations(records) {
    // Orphan teardown: reload/update/uninstall leaves this copy running
    // until tab reload; chrome.runtime.id dies with the context, so stop.
    if (!(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id)) {
      observer.disconnect();
      pending.clear();
      // Chrome pulled our CSS the moment the old version unloaded; drop
      // the stamps too, or code nested in stamped blocks loses rule 4's
      // ltr shield and inherits direction:rtl until the tab reloads.
      unstampAll();
      return;
    }
    // Janitor while off: disable()'s sweep cannot see stamped nodes that
    // were detached at that instant, so strip any Gemini reattaches -
    // otherwise they render RTL with the extension off until re-enable.
    if (!active) {
      for (var r = 0; r < records.length; r++) {
        var nodes = records[r].addedNodes;
        for (var n = 0; n < nodes.length; n++) {
          var el = nodes[n];
          if (el.nodeType !== 1) continue;
          if (el.hasAttribute(STAMP_MARK)) unstamp(el);
          var marked = el.querySelectorAll("[" + STAMP_MARK + "]");
          for (var m = 0; m < marked.length; m++) unstamp(marked[m]);
        }
      }
      return;
    }
    for (var i = 0; i < records.length; i++) {
      var added = records[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        // A bare text append can flip its parent block - queue the target.
        pending.add(added[j].nodeType === 1 ? added[j] : records[i].target);
      }
      // In-place text edit (a streamed text node growing): re-decide its block.
      if (records[i].type === "characterData" && records[i].target.parentElement) {
        pending.add(records[i].target.parentElement);
      }
    }
    if (pending.size > 0 && !flushScheduled) {
      // Programmatic composer edits (cleared after send, draft restored)
      // fire no input event - re-style the composer on the same frame.
      scheduleComposer();
      flushScheduled = true;
      requestAnimationFrame(flush);
    }
  }

  function flush() {
    flushScheduled = false;
    // Disabled between schedule and frame: drop the batch, stamps are
    // already being removed by disable().
    if (!active) { pending = new Set(); return; }
    var roots = pending; pending = new Set();
    displayCache = new WeakMap(); // classes may have changed since last frame
    roots.forEach(function (root) {
      if (root.nodeType !== 1 || !root.isConnected) return;
      sweepHebrew(root);
      if (inScope(root)) {
        stampIn(root);
        stampAncestors(root);
      } else {
        var inner = root.querySelectorAll(SCOPE_SELECTOR); // message landed?
        for (var i = 0; i < inner.length; i++) stampIn(inner[i]);
        if (inner.length > 0) scopeSeen = true;
      }
    });
  }

  var observer = new MutationObserver(onMutations);
  // Typing, pasting, and the editor clearing itself after send.
  document.addEventListener("input", function (e) {
    if (active && e.target && e.target.closest && e.target.closest(COMPOSER_SELECTOR)) scheduleComposer();
  }, true);

  function enable() {
    if (active) return;
    active = true;
    document.documentElement.removeAttribute(OFF_ATTR);
    scan(); // catch everything rendered while we were off
    styleComposers();
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  }

  function disable() {
    // Gate the CSS first so the page reverts in one frame even while the
    // stamp removal below is still walking the DOM.
    document.documentElement.setAttribute(OFF_ATTR, "");
    if (!active) return;
    active = false;
    // The observer stays connected: with !active, onMutations runs in
    // janitor-only mode to catch stamped nodes reattached while off.
    pending = new Set();
    // Hand the page back exactly as the site rendered it.
    unstampAll();
  }

  // Active on THIS tab = master {enabled} on AND this site not individually
  // switched off in the {sites} map (a site missing from the map defaults on,
  // so newly added sites need no migration). Unknown host (SITE_ID null) is
  // governed by the master switch alone.
  function computeActive(s) {
    if (!s.enabled) return false;
    if (SITE_ID && s.sites && s.sites[SITE_ID] === false) return false;
    return true;
  }
  function applyState() {
    // Until this async read lands the CSS baseline is briefly visible on a
    // disabled install - milliseconds, and only when disabled. Re-read both
    // keys every time: onChanged carries only the changed key, and the active
    // decision needs master AND per-site together.
    chrome.storage.local.get({ enabled: true, sites: {} }, function (s) {
      // Hard get() failure hands the callback undefined + lastError; fail
      // toward the declared default (active) instead of throwing.
      if (chrome.runtime.lastError || !s) { enable(); return; }
      if (computeActive(s)) enable(); else disable();
    });
  }
  function boot() {
    applyState(); // initial
    // The popup writes {enabled} (master) and {sites} (per-site map); react
    // live in every open tab. Ignore an orphaned context (post-reload) so a
    // dead copy does not thrash the DOM.
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== "local" || (!changes.enabled && !changes.sites)) return;
      if (!(chrome.runtime && chrome.runtime.id)) return;
      applyState();
    });
  }

  // run_at "document_idle" guarantees body exists; stay defensive.
  if (document.body) boot();
  else document.addEventListener("DOMContentLoaded", boot);
})();
