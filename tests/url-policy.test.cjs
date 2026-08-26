const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isSupportedShortcutUrl,
  normalizeShortcutUrl
} = require("../url-policy.js");

const MAX_URL_LENGTH = 2048;
const isSupported = (value) => isSupportedShortcutUrl(value, MAX_URL_LENGTH);

test("browser-internal shortcut URLs are preserved but rejected", () => {
  for (const scheme of ["chrome", "brave", "edge", "vivaldi", "opera"]) {
    const value = `${scheme}://extensions/`;
    assert.equal(normalizeShortcutUrl(value), value);
    assert.equal(isSupported(value), false);
  }
});

test("ordinary hostnames still default to HTTPS", () => {
  assert.equal(normalizeShortcutUrl("example.com"), "https://example.com");
  assert.equal(isSupported(normalizeShortcutUrl("example.com")), true);
});

test("shortcut normalization strips parser-ignored interior line controls", () => {
  assert.equal(normalizeShortcutUrl("exa\tmple.com\r\n/path"), "https://example.com/path");
});

test("bare host and port inputs are not mistaken for URL schemes", () => {
  assert.equal(normalizeShortcutUrl("localhost:3000"), "https://localhost:3000");
  assert.equal(normalizeShortcutUrl("127.0.0.1:8080/path"), "https://127.0.0.1:8080/path");
});

test("unsupported explicit protocols are preserved and rejected", () => {
  for (const value of [
    "steam://run/123",
    "mailto:user@example.com",
    "javascript:alert(1)"
  ]) {
    assert.equal(normalizeShortcutUrl(value), value);
    assert.equal(isSupported(value), false);
  }
});

test("only HTTP and HTTPS shortcut protocols are supported", () => {
  assert.equal(isSupported("http://example.com"), true);
  assert.equal(isSupported("https://example.com"), true);
  assert.equal(isSupported("file:///Users/example/file.txt"), false);
});

test("invalid and oversized shortcuts are rejected", () => {
  assert.equal(isSupported(""), false);
  assert.equal(isSupported("not a URL"), false);
  assert.equal(isSupported(`https://example.com/${"a".repeat(MAX_URL_LENGTH)}`), false);
});
