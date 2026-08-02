const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_GLASS_MODE,
  GLASS_MODES,
  sanitizeGlassMode
} = require("../glass-policy.js");

test("the glass mode set is exactly glass and opaque", () => {
  assert.deepEqual([...GLASS_MODES].sort(), ["glass", "opaque"]);
  assert.equal(DEFAULT_GLASS_MODE, "glass");
});

test("sanitizeGlassMode retains known values and falls back to glass otherwise", () => {
  for (const mode of GLASS_MODES) {
    assert.equal(sanitizeGlassMode(mode), mode);
  }
  assert.equal(sanitizeGlassMode("frosted"), "glass");
  assert.equal(sanitizeGlassMode(null), "glass");
  assert.equal(sanitizeGlassMode(undefined), "glass");
  assert.equal(sanitizeGlassMode(""), "glass");
  assert.equal(sanitizeGlassMode(2), "glass");
});

test("the glass policy surface is frozen", () => {
  assert.equal(Object.isFrozen(require("../glass-policy.js")), true);
});