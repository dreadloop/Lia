const test = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../link-drop-policy.js");
const { normalizeShortcutUrl, isSupportedShortcutUrl } = require("../url-policy.js");
const { loadFunctions } = require("./app-source-helper.cjs");
const { truncateCodePoints } = require("../title-policy.js");
const isValid = value => isSupportedShortcutUrl(value, 2048);

function transfer(values) {
  return { getData: type => values[type] || "" };
}

test("link URL extraction prefers the first non-comment URI and validates it", () => {
  const url = policy.extractLinkUrl(transfer({
    "text/uri-list": "# bookmark\r\nhttps://first.example/path\r\nhttps://second.example/",
    "text/plain": "https://fallback.example/"
  }), normalizeShortcutUrl, isValid);
  assert.equal(url, "https://first.example/path");
});

test("link URL extraction falls back to valid plain text only", () => {
  assert.equal(policy.extractLinkUrl(transfer({ "text/uri-list": "javascript:alert(1)", "text/plain": "https://plain.example" }), normalizeShortcutUrl, isValid), "https://plain.example");
  assert.equal(policy.extractLinkUrl(transfer({ "text/plain": "just words" }), normalizeShortcutUrl, isValid), "");
});

test("plain text must be an explicit address or a dotted host, not a bare word", () => {
  const extract = plain => policy.extractLinkUrl(transfer({ "text/plain": plain }), normalizeShortcutUrl, isValid);
  assert.equal(extract("hello"), "");
  assert.equal(extract("example.com"), "https://example.com");
  assert.equal(extract("http://intranet/"), "http://intranet/");
  assert.equal(extract("  https://padded.example  "), "https://padded.example");
  assert.equal(extract("file:///etc/hosts"), "");
});

test("the drop cell is the cell containing the pointer, including past its midpoint", () => {
  const rect = { left: 0, top: 0 };
  const empty = new Set();
  // Cell 0 spans 0-100 with a 10px gap; 90 is past the midpoint but still cell 0.
  assert.deepEqual(policy.evaluateLinkDropTarget(90, 90, rect, 100, 10, 3, 2, empty).target, { x: 0, y: 0 });
  assert.deepEqual(policy.evaluateLinkDropTarget(111, 5, rect, 100, 10, 3, 2, empty).target, { x: 1, y: 0 });
  // The far edge of the last cell stays inside the grid.
  assert.deepEqual(policy.evaluateLinkDropTarget(320, 210, rect, 100, 10, 3, 2, empty).target, { x: 2, y: 1 });
});

test("link drop target distinguishes empty, occupied, widget, and outside cells", () => {
  const rect = { left: 10, top: 20 };
  const occupied = new Set(["1:0", "2:0"]);
  assert.deepEqual(policy.evaluateLinkDropTarget(15, 25, rect, 100, 10, 3, 2, occupied), { target: { x: 0, y: 0 }, valid: true });
  assert.equal(policy.evaluateLinkDropTarget(125, 25, rect, 100, 10, 3, 2, occupied).valid, false);
  assert.equal(policy.evaluateLinkDropTarget(235, 25, rect, 100, 10, 3, 2, occupied).valid, false);
  assert.deepEqual(policy.evaluateLinkDropTarget(-1, 25, rect, 100, 10, 3, 2, occupied), { target: null, valid: false });
});

test("dropped HTML contributes only bounded anchor text", () => {
  const harness = loadFunctions(["titleFromDroppedLink"], {
    MAX_SHORTCUT_TITLE_LENGTH: 5,
    truncateCodePoints,
    DOMParser: class {
      parseFromString(html) {
        return { querySelector: () => ({ textContent: html.includes("<a") ? "  Safe <b>title</b>  " : "ignored" }) };
      }
    }
  });
  assert.equal(harness.policy.titleFromDroppedLink({ getData: type => type === "text/html" ? "<a>ignored source markup</a>" : "" }), "Safe ");
  assert.equal(harness.policy.titleFromDroppedLink({ getData: () => "" }), "");
});
