/*
  Gemini Hebrew RTL Fix - popup.js
  One flag, chrome.storage.local {enabled}. The content script in every
  Gemini tab listens to storage.onChanged, so flipping the switch here
  applies immediately - no messaging, no tab query, no reload.
*/
"use strict";

var toggle = document.getElementById("toggle");
var heLine = document.getElementById("heLine");

function render(on) {
  document.body.classList.toggle("off", !on);
  // The preview line demonstrates the actual artifact: under LTR the
  // question mark strands on the wrong side of the Hebrew sentence.
  heLine.setAttribute("dir", on ? "rtl" : "ltr");
}

chrome.storage.local.get({ enabled: true }, function (s) {
  toggle.checked = s.enabled;
  render(s.enabled);
});

toggle.addEventListener("change", function () {
  chrome.storage.local.set({ enabled: toggle.checked });
  render(toggle.checked);
});

// Keep this popup honest if the flag changes elsewhere (another window).
chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== "local" || !changes.enabled) return;
  toggle.checked = changes.enabled.newValue;
  render(changes.enabled.newValue);
});
