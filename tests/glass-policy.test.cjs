const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_GLASS_MODE,
  GLASS_MODES,
  sanitizeGlassMode
} = require("../glass-policy.js");

test("the glass mode set is exactly glass and opaque", () => {
  assert.deepEqual([...GLASS_MODES].sort(), ["glass", "opaque"]);
  assert.equal(DEFAULT_GLASS_MODE, "opaque");
});

test("sanitizeGlassMode retains known values and falls back to opaque otherwise", () => {
  for (const mode of GLASS_MODES) {
    assert.equal(sanitizeGlassMode(mode), mode);
  }
  assert.equal(sanitizeGlassMode("frosted"), "opaque");
  assert.equal(sanitizeGlassMode(null), "opaque");
  assert.equal(sanitizeGlassMode(undefined), "opaque");
  assert.equal(sanitizeGlassMode(""), "opaque");
  assert.equal(sanitizeGlassMode(2), "opaque");
});

test("the glass policy surface is frozen", () => {
  assert.equal(Object.isFrozen(require("../glass-policy.js")), true);
});

test("exported glass Set mutations cannot change sanitation", () => {
  const original = [...GLASS_MODES];
  try {
    GLASS_MODES.add("frosted");
    GLASS_MODES.delete("glass");
    assert.equal(sanitizeGlassMode("frosted"), "opaque");
    assert.equal(sanitizeGlassMode("glass"), "glass");
    GLASS_MODES.clear();
    assert.equal(sanitizeGlassMode("glass"), "glass");
  } finally {
    GLASS_MODES.clear();
    original.forEach((value) => GLASS_MODES.add(value));
  }
});
