# Hebrew RTL Fix for AI Chats

A tiny Chrome extension (Manifest V3, no build step, no dependencies) that
fixes broken Hebrew / RTL rendering across the major AI chatbots. These
sites often render Hebrew answers left-to-right / left-aligned, so
punctuation lands on the wrong side and word order looks scrambled. This
extension gives every text block the direction its own text calls for:
Hebrew (and Arabic) paragraphs go right-to-left, while English text and
code stay left-to-right. Everything runs locally in the page - the only
permissions are running on the supported chat sites and Chrome's storage
permission (which holds the single on/off flag and triggers no install
warning); no network, nothing leaves the machine.

## Supported sites

Gemini, ChatGPT, Google AI Studio, Claude, Perplexity, Microsoft Copilot,
DeepSeek, Grok, and Mistral (Le Chat). Gemini is the most thoroughly
verified; the others use best-effort selectors gathered from research, so
if a site is only partly fixed see Customization below - the design fails
safe (it only ever right-aligns blocks that actually contain Hebrew, and
never overrides a direction the site sets itself, so a wrong selector does
nothing rather than breaking the page).

## Install

1. Open chrome://extensions
2. Enable "Developer mode" (top right)
3. Click "Load unpacked"
4. Pick this folder
5. Reload any open chatbot tab

Adding these sites is a new permission set, so after updating from an
earlier single-site version Chrome may ask you to re-approve access.

## On/off toggle

Click the extension's toolbar icon (pin it via the puzzle-piece menu for
one-click access) to open a small popup with a switch. Flipping it applies
instantly to every open chatbot tab - no reload: off removes every stamped
`dir` attribute and disarms the CSS in one frame, on restores both. The
popup's Hebrew preview line demonstrates the fix live, and the choice is
remembered across restarts (`chrome.storage.local`).

## How it works

Two layers that back each other up. `rtl.css` injects an instant CSS-only
baseline: `unicode-bidi: plaintext` + `text-align: start` on text blocks
inside each site's message and composer containers (plus a `<main>`
catch-all), so each block aligns by its own first strong character from the
very first paint - even before any JS runs, and even mid-stream while a site
replaces DOM nodes. CSS alone cannot move list bullets, table column order,
or the blockquote bar though (those follow the element's `direction`, which
only a real `dir` attribute changes), so `rtl.js` adds a
MutationObserver-driven stamper that decides each block's direction from its
own text - a strong-character majority vote, so a Hebrew bullet that opens
with a Latin term or inline code still reads RTL - and sets an explicit
`dir="rtl"`/`dir="ltr"` on those blocks plus `ul`/`ol`/`table`, restamping
only changed subtrees at most once per animation frame. Blocks with a `dir`
attribute opt out of the CSS `plaintext` baseline, so the two layers can
never disagree. Code blocks and KaTeX/MathJax math are excluded from both
layers and pinned hard-LTR so Hebrew comments never scramble code.

The detection logic is identical on every site; only the message-container
selectors differ. Those live in one place - the `SITES` table at the top of
`rtl.js`, keyed by hostname - and `<main>` is the fallback whenever a site's
listed selectors miss (a redesign, or a selector that was never right). The
toggle works by gating: every CSS rule is prefixed with
`html:not([data-ghrf-off])`, and turning the switch off sets that attribute
and unstamps everything, returning the page to exactly what the site
rendered.

## Customization

- Add another site: add its URL pattern to `content_scripts[0].matches` in
  `manifest.json`, add a `{ host, scope }` row to the `SITES` table in
  `rtl.js` (its message-container selectors), and if needed add that site's
  message containers to the scope `:is(...)` lists in `rtl.css` rules 1 and
  2, its composer to rule 3, and its code/math containers to rule 4. Then
  hit "Reload" on the extension card. Even with no CSS edits the `<main>`
  fallback usually does a passable job.
- A site renamed its classes: update that host's row in the `SITES` table in
  `rtl.js` and the matching entries in `rtl.css`. Prefer stable
  `data-*`/ARIA/custom-element hooks (e.g. ChatGPT's
  `data-message-author-role`, AI Studio's `ms-cmark-node`) over hashed
  utility classes - they churn far less. Until you do, the `<main>` fallback
  keeps the fix alive.
- More/fewer block types: edit `BLOCK_SELECTOR` in `rtl.js` and the
  `:is(p, li, ...)` lists in `rtl.css`. Never add `pre`, `code`, or
  `textarea` - see the comments in both files for why.
- AI Studio's composer is a plain `<textarea>` with no stable hook, so
  typed Hebrew there is left to the browser default. Add a scoped selector
  to rule 3 of `rtl.css` if you find one in devtools.
- Icons: `icons/icon.svg` is the source art (white aleph on a black
  iOS-style tile). Regenerate the PNGs with headless Chrome
  (`--headless=new --screenshot --window-size=128,128
  --default-background-color=00000000`) and downscale with `sips`.

## Troubleshooting

- Nothing changes: check the popup first - the switch may simply be off.
  Then confirm the extension is enabled and the tab was reloaded after
  installing; check the extension card for errors.
- Hebrew aligns right but list bullets sit on the wrong side: the JS stamper
  is not running for this site - open DevTools Console and look for
  content-script errors, and confirm the host's `SITES` scope still matches
  the live DOM.
- Code blocks look scrambled: a site's class rename may have broken the
  exclusion lists - check `EXCLUDE_CLOSEST` in `rtl.js` and rule 4 in
  `rtl.css` against the current DOM.
- A whole site is untouched: confirm its URL is in `manifest.json` matches,
  then that its selectors in the `SITES` table match the live DOM (the
  research-sourced selectors are best-effort and may have drifted).
