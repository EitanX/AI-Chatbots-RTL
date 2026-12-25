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
safe (it only ever right-aligns blocks that actually contain Hebrew). On top
of the per-site selectors, every text containing Hebrew anywhere on the page
is found directly and its block is stamped, so a renamed or wrongly guessed
selector no longer leaves Hebrew unfixed.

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
one-click access) to open a small popup. The switch at the top is the master
on/off; flipping it applies instantly to every open chatbot tab - no reload:
off removes every stamped `dir` attribute and disarms the CSS in one frame,
on restores both. The popup's Hebrew preview line demonstrates the fix live,
and the choice is remembered across restarts (`chrome.storage.local`).

Expand the "Sites" section for a per-site switch on each supported chatbot,
so you can leave the fix on for the sites you want and off for the rest (for
example, if a site already handles Hebrew well for you, or a selector drifts
and misbehaves there). A site is active only when the master switch AND that
site's switch are both on. Per-site changes also apply live to open tabs. The
master switch off dims the whole list - nothing runs anywhere until it is on.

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
selectors differ. The supported-site list lives in one place - `sites.js`
(`GHRF_SITES`), shared by both the content script and the popup so the
stamper's scope and the popup's per-site toggles can never drift - and
`<main>` is the fallback whenever a site's listed selectors miss (a redesign,
or a selector that was never right). The master toggle works by gating: every
CSS rule is prefixed with `html:not([data-ghrf-off])`, and switching off sets
that attribute and unstamps everything, returning the page to exactly what
the site rendered. Per-site switches persist in `chrome.storage.local.sites`
(a site missing from that map defaults on); each tab activates only when the
master flag and its own site flag are both on.

## Edge cases

Bidi is full of traps, so the direction decision is deliberately careful:

- A pure-English message (even one ending in "?" or "!", or wrapped in
  quotes/parentheses, or led by an emoji) is left untouched and reads
  left-to-right - the trailing punctuation stays on the right. This holds
  even on a site whose whole UI is in Hebrew (document root `dir="rtl"`),
  where a naive rule would flip the "?" to the wrong side.
- The language vote ignores URLs and email addresses, so a mostly-Hebrew
  sentence that happens to contain a long link still reads right-to-left
  (the link renders as an in-place left-to-right island).
- Each block is judged by its own text: a nested sub-list or table does not
  drag its parent bullet's direction around, and list/table containers take
  their direction from their items/cells.
- Numbers, dates, and inline code keep their internal left-to-right order
  inside Hebrew text.
- The vote counts WORDS, not letters. Hebrew words are short (no vowels,
  prefixes like ב/ל/ו glued on) and English terms are long, so a letter count
  flipped ordinary Hebrew tech sentences ("השתמש ב-React Native עם Expo")
  to LTR. Hebrew wins at 30% of the words.
- Math: one-letter Latin runs (x, f, a, b) are variables, not English, and
  do not vote; neither does raw LaTeX shown before KaTeX renders it
  (`$...$`, `\(...\)`, `\frac` ...). Rendered math is excluded entirely,
  inline math is an isolated LTR run inside the Hebrew sentence, and
  display equations stay centered.
- On a Hebrew-UI page (site root `dir="rtl"`), English blocks are stamped an
  explicit `dir="ltr"`, so English lists keep their bullets on the left. An
  English item inside a Hebrew list keeps the list's (right) side.
- Streamed text that grows in place is re-decided as it changes, not only
  when new nodes arrive.

- The rule, in short: a line whose first real word is Hebrew is RTL; a line
  that opens with English or a formula is RTL when at least 30% of its words
  are Hebrew. Math, URLs and one-letter variables never count. A Hebrew line
  overrides the site's own `dir` (Google uses `dir="auto"`, which gets
  "React מאפשר..." wrong); the site's value is restored when switched off.
  English lines and the site's flex/grid UI are never touched.

Tests: `test/webkit-harness.mjs` loads the real extension files into a mock
Gemini answer in WebKit and checks directions and alignment (see its header
for how to run it).

- Raw LaTeX in your own sent Gemini messages (Gemini does not render math
  there): each `$...$` / `\(...\)` is wrapped in an invisible LTR isolate
  span, so "נתון כי $A \preceq B$, $C \preceq D$" keeps its formulas in
  right-to-left reading order instead of merging them into one reversed LTR
  run. Text content and copy/paste are unchanged; switching off unwraps.
  Only static sent messages get this (the `rawMath` scope in `sites.js`),
  never streaming answers.
- The composer gets the same per-line word vote while you type, written as
  nth-child rules into the extension's own `<style>` (the editor's DOM is
  never touched), so a line that opens with a formula or an English word
  still types right-to-left. Remaining limitation: in the composer, raw
  formulas separated only by commas can still show swapped until you send
  (fixing that would mean editing the editor's own nodes).

## Customization

- Add another site: add its URL pattern to `content_scripts[0].matches` in
  `manifest.json`, add a `{ id, label, hosts, scope }` entry to `GHRF_SITES`
  in `sites.js` (its message-container selectors; `id` is a stable persisted
  key - never rename it), and if needed add that site's message containers to
  the scope `:is(...)` lists in `rtl.css` rules 1 and 2, its composer to rule
  3, and its code/math containers to rule 4. Then hit "Reload" on the
  extension card. Even with no CSS edits the `<main>` fallback usually does a
  passable job, and the new site appears in the popup's Sites list
  automatically (defaulting on).
- A site renamed its classes: update that site's `scope` in `GHRF_SITES`
  (`sites.js`) and the matching entries in `rtl.css`. Prefer stable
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
