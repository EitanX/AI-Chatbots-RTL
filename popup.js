/*
  Hebrew RTL Fix for AI Chats - popup.js
  Two flags in chrome.storage.local:
    enabled - master on/off (default true).
    sites   - per-site map { <id>: false } for sites switched OFF; a site
              missing from the map defaults ON (so new sites need no
              migration). Site ids/labels come from sites.js (GHRF_SITES),
              the same list the content script uses.
  Content scripts in every open tab listen to storage.onChanged and apply
  changes immediately - no messaging, no reload.
*/
"use strict";

var SITES = (typeof GHRF_SITES !== "undefined" && GHRF_SITES) || [];

var toggle = document.getElementById("toggle");
var heLine = document.getElementById("heLine");
var sitesPanel = document.getElementById("sitesPanel");
var siteList = document.getElementById("siteList");
var siteCount = document.getElementById("siteCount");

// Local mirror of storage; kept in sync by onChanged.
var state = { enabled: true, sites: {} };

function siteOn(id) {
  return state.sites[id] !== false; // missing or true => on
}

function renderMaster() {
  toggle.checked = state.enabled;
  document.body.classList.toggle("off", !state.enabled);
  // Opacity alone is a visual cue only: pointer-events:none (in CSS) stops
  // mouse hit-testing but not keyboard activation (Space on a focused
  // checkbox, or on <summary> to expand <details>), which would otherwise
  // read as fully disabled yet still write to storage. inert removes the
  // whole subtree from hit-testing AND the focus/AT tree for every input
  // modality, matching the "nothing runs while master is off" framing.
  sitesPanel.inert = !state.enabled;
  // The preview line demonstrates the artifact: under LTR the question mark
  // strands on the wrong side of the Hebrew sentence.
  heLine.setAttribute("dir", state.enabled ? "rtl" : "ltr");
}

function renderCount() {
  var on = 0;
  for (var i = 0; i < SITES.length; i++) if (siteOn(SITES[i].id)) on++;
  siteCount.textContent = on + " of " + SITES.length + " on";
}

// Build the per-site rows once from GHRF_SITES; wire each checkbox.
function buildSiteList() {
  for (var i = 0; i < SITES.length; i++) {
    var site = SITES[i];
    var li = document.createElement("li");

    var label = document.createElement("span");
    label.className = "site-label";
    label.textContent = site.label;

    var sw = document.createElement("label");
    sw.className = "switch sm";
    sw.setAttribute("aria-label", "Fix Hebrew on " + site.label);

    var input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("data-site", site.id);
    input.checked = siteOn(site.id);
    input.addEventListener("change", onSiteChange);

    var track = document.createElement("span");
    track.className = "track";
    var knob = document.createElement("span");
    knob.className = "knob";
    track.appendChild(knob);

    sw.appendChild(input);
    sw.appendChild(track);
    li.appendChild(label);
    li.appendChild(sw);
    siteList.appendChild(li);
  }
}

function onSiteChange(e) {
  var id = e.target.getAttribute("data-site");
  var val = e.target.checked; // store explicit true/false
  // Re-read before writing: two popup instances (e.g. "Inspect popup" left
  // open plus a normal popup) each hold their own stale `state.sites`
  // mirror, so writing that cached copy wholesale can clobber a concurrent
  // toggle made in the other instance. Merging into a freshly-read map
  // keeps each write scoped to the one id actually being changed.
  chrome.storage.local.get({ sites: {} }, function (s) {
    var sites = (!chrome.runtime.lastError && s && s.sites) || {};
    sites[id] = val;
    state.sites = sites;
    chrome.storage.local.set({ sites: sites });
    renderCount();
  });
}

toggle.addEventListener("change", function () {
  state.enabled = toggle.checked;
  chrome.storage.local.set({ enabled: toggle.checked });
  renderMaster();
});

// Reflect the checkboxes' checked state from `state` (used after an external
// change syncs in from another window).
function syncSiteInputs() {
  var inputs = siteList.querySelectorAll("input[data-site]");
  for (var i = 0; i < inputs.length; i++) {
    inputs[i].checked = siteOn(inputs[i].getAttribute("data-site"));
  }
}

chrome.storage.local.get({ enabled: true, sites: {} }, function (s) {
  if (!chrome.runtime.lastError && s) {
    state.enabled = s.enabled;
    state.sites = s.sites || {};
  }
  buildSiteList();
  renderMaster();
  renderCount();
});

// Keep this popup honest if a flag changes elsewhere (another window/popup).
chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== "local") return;
  if (changes.enabled) { state.enabled = changes.enabled.newValue; renderMaster(); }
  if (changes.sites) { state.sites = changes.sites.newValue || {}; syncSiteInputs(); renderCount(); }
});
