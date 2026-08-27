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

  // Strong-direction characters; digits/punctuation are bidi-weak.
  var RTL_CHARS = /[\u0590-\u08FF\u200F\uFB1D-\uFDFD\uFE70-\uFEFC]/g;
  var LTR_CHARS = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/g;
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

  // Majority vote over effective text (minus code/math and URL/email
  // islands), not first-strong: "**Minoxidil** - <Hebrew>" stays RTL; RTL
  // wins at >= 40% of strong chars. No Hebrew -> null: left unstamped, keeps
  // the page default.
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
          if (a.matches(BLOCK_SELECTOR)) { nested = true; break; }
        }
        if (nested) continue;
      }
      text += node.nodeValue;
    }
    text = text.replace(ISLAND_RE, " "); // URL/email islands do not vote
    var rtl = (text.match(RTL_CHARS) || []).length;
    if (rtl === 0) return null;
    var ltr = (text.match(LTR_CHARS) || []).length;
    return rtl * 3 >= ltr * 2 ? "rtl" : "ltr";
  }

  function stamp(el) {
    if (el.closest(EXCLUDE_CLOSEST)) return;
    // Respect the site's own direction; only ever rewrite our own.
    if (el.hasAttribute("dir") && !el.hasAttribute(STAMP_MARK)) return;
    var dir = decideDir(el);
    if (dir === null) {
      if (!el.hasAttribute(STAMP_MARK)) return;
      el.removeAttribute("dir");
      el.removeAttribute(STAMP_MARK);
    } else if (el.getAttribute("dir") !== dir) {
      el.setAttribute("dir", dir);
      el.setAttribute(STAMP_MARK, "");
    }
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
  }

  // Teardown shared by disable() and the orphan branch: strip our stamp
  // from one element / from every stamped element still in the document.
  function unstamp(el) {
    el.removeAttribute("dir");
    el.removeAttribute(STAMP_MARK);
  }
  function unstampAll() {
    var stamped = document.querySelectorAll("[" + STAMP_MARK + "]");
    for (var i = 0; i < stamped.length; i++) unstamp(stamped[i]);
  }

  // Gemini streams CUMULATIVE snapshots (Angular REPLACES nodes per frame;
  // the CSS baseline hides the stamp gap). Restamp only subtrees named by
  // mutation records, once per animation frame - a full rescan per churn
  // frame scales with conversation length. Attributes are not observed,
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
    }
    if (pending.size > 0 && !flushScheduled) {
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
    roots.forEach(function (root) {
      if (root.nodeType !== 1 || !root.isConnected) return;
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

  function enable() {
    if (active) return;
    active = true;
    document.documentElement.removeAttribute(OFF_ATTR);
    scan(); // catch everything rendered while we were off
    observer.observe(document.body, { childList: true, subtree: true });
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
