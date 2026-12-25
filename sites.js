/*
  Hebrew RTL Fix for AI Chats - sites.js
  Single source of truth for the supported sites, shared by BOTH the content
  script (manifest content_scripts js: ["sites.js", "rtl.js"] - files in one
  entry share the isolated world's global scope, so rtl.js reads GHRF_SITES)
  and the popup (loaded via <script src="sites.js"> before popup.js). Keeping
  one list here means the stamper's scope and the popup's per-site toggles can
  never drift apart.

  Each entry:
    id    - stable key for the per-site on/off flag in
            chrome.storage.local.sites (NEVER rename; it is persisted).
    label - shown in the popup's site list.
    hosts - hostnames this site serves from (matched exact or by subdomain,
            e.g. "deepseek.com" also matches "chat.deepseek.com"). Must be
            covered by manifest content_scripts matches.
    scope - message-container selectors the stamper looks inside; <main> is
            rtl.js's fallback when these miss (a redesign or a wrong guess).
    rawMath - optional: containers whose text shows RAW LaTeX ($...$) and is
            static once rendered (sent user messages). rtl.js wraps each
            formula in an LTR isolate there so comma-separated formulas keep
            their order in a Hebrew line. Never point it at streaming answers.

  Only Gemini's selectors are verified against a live DOM; the rest are
  best-effort from RTL userscripts/extensions (2025-2026). See README.
*/
var GHRF_SITES = [
  { id: "gemini", label: "Gemini", hosts: ["gemini.google.com"], scope: "message-content, .model-response-text, .markdown, user-query, .query-text", rawMath: "user-query" },
  { id: "chatgpt", label: "ChatGPT", hosts: ["chatgpt.com", "chat.openai.com"], scope: "[data-message-author-role], .markdown, .prose" },
  { id: "aistudio", label: "Google AI Studio", hosts: ["aistudio.google.com"], scope: "ms-chat-turn, ms-cmark-node" },
  { id: "claude", label: "Claude", hosts: ["claude.ai"], scope: ".font-claude-message, [data-testid=\"user-message\"]" },
  { id: "perplexity", label: "Perplexity", hosts: ["perplexity.ai"], scope: "[id^=\"markdown-content-\"], .group\\/query" },
  { id: "copilot", label: "Microsoft Copilot", hosts: ["copilot.microsoft.com"], scope: "[data-content=\"ai-message\"], [data-content=\"user-message\"]" },
  { id: "deepseek", label: "DeepSeek", hosts: ["deepseek.com"], scope: ".ds-markdown, .fbb737a4" },
  { id: "grok", label: "Grok", hosts: ["grok.com"], scope: ".response-content-markdown, .message-bubble" },
  { id: "mistral", label: "Mistral", hosts: ["mistral.ai"], scope: "[data-message-author-role]" }
];

// Expose for the popup's page context (harmless in the content script world,
// where the top-level var is already global).
if (typeof window !== "undefined") { window.GHRF_SITES = GHRF_SITES; }
