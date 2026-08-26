# Gemini Hebrew RTL Fix

A tiny Chrome extension (Manifest V3, no build step, no dependencies) that
fixes broken Hebrew rendering on gemini.google.com. Gemini often renders
Hebrew answers left-to-right / left-aligned, so punctuation lands on the
wrong side and word order looks scrambled. This extension gives every text
block the direction its own text calls for: Hebrew paragraphs go
right-to-left, while English text and code stay left-to-right. Everything
runs locally in the page - the only permissions are running on
gemini.google.com (Chrome lists that as site access: "Read and change your
data on gemini.google.com") and Chrome's storage permission, which holds
the single on/off flag below and triggers no install warning; no network,
nothing leaves the machine.

## Install

1. Open chrome://extensions
2. Enable "Developer mode" (top right)
3. Click "Load unpacked"
4. Pick this folder
5. Reload any open Gemini tab

## On/off toggle

Click the extension's toolbar icon (pin it via the puzzle-piece menu for
one-click access) to open a small popup with a switch. Flipping it applies
instantly to every open Gemini tab - no reload: off removes every stamped
`dir` attribute and disarms the CSS in one frame, on restores both. The
popup's Hebrew preview line demonstrates the fix live, and the choice is
remembered across restarts (`chrome.storage.local`).

## How it works

Two layers that back each other up. `rtl.css` injects an instant CSS-only
baseline: `unicode-bidi: plaintext` + `text-align: start` on text blocks
inside Gemini's response, prompt, and composer containers, so each block
aligns by its own first strong character from the very first paint - even
before any JS runs, and even mid-stream while Gemini replaces DOM nodes.
CSS alone cannot move list bullets, table column order, or the blockquote
bar though (those follow the element's `direction`, which only a real `dir`
attribute changes), so `rtl.js` adds a MutationObserver-driven stamper that
decides each block's direction from its own text - a strong-character
majority vote, so a Hebrew bullet that opens with a Latin term or inline
code still reads RTL - and sets an explicit `dir="rtl"`/`dir="ltr"` on the
same blocks plus `ul`/`ol`/`table`, restamping only changed subtrees at
most once per animation frame. Blocks with a `dir` attribute opt out of the
CSS `plaintext` baseline, so the two layers can never disagree. Code blocks
and KaTeX math are excluded from both layers and pinned hard-LTR so Hebrew
comments never scramble code. The toggle works by gating: every CSS rule
is prefixed with `html:not([data-ghrf-off])`, and turning the switch off
sets that attribute and unstamps everything, returning the page to exactly
what Gemini rendered.

## Customization

- Another site: add its URL pattern to `content_scripts[0].matches` in
  `manifest.json` (for example `"https://aistudio.google.com/*"`), then
  hit "Reload" on the extension card. The selectors are Gemini-specific,
  but the `<main>` fallback often does a passable job elsewhere.
- Gemini renamed its classes: update `SCOPE_SELECTOR` at the top of
  `rtl.js` and the container list in rule groups 1 and 3 of `rtl.css`.
  Prefer custom-element names (`message-content`, `user-query`,
  `rich-textarea`) over class names - they churn less. Until you do,
  the built-in `<main>` fallback keeps the fix alive.
- More/fewer block types: edit `BLOCK_SELECTOR` in `rtl.js` and the
  `:is(p, li, ...)` lists in `rtl.css`. Never add `pre`, `code`, or
  `textarea` - see the comments in both files for why.

- Icons: `icons/icon.svg` is the source art; regenerate the PNGs with
  headless Chrome (`--headless=new --screenshot --window-size=128,128
  --default-background-color=00000000`) and downscale with `sips`.

## Troubleshooting

- Nothing changes: check the popup first - the switch may simply be off.
  Then confirm the extension is enabled and the tab was reloaded after
  installing; check the extension card for errors.
- Hebrew text aligns right but list bullets sit on the wrong side: the
  JS stamper is not running - open DevTools Console on the Gemini tab
  and look for content-script errors.
- Code blocks look scrambled: a Gemini class rename may have broken the
  exclusion lists - check `EXCLUDE_CLOSEST` in `rtl.js` and rule group 4
  in `rtl.css` against the current DOM.
- A specific area is still LTR: inspect it in DevTools, find its stable
  container, and add that selector to `SCOPE_SELECTOR` (rtl.js) and the
  scope lists (rtl.css).
