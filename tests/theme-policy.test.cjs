const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_THEME,
  THEMES,
  sanitizeTheme,
  resolveEffectiveTheme
} = require("../theme-policy.js");

test("the theme set is exactly auto, light, and dark", () => {
  assert.deepEqual([...THEMES].sort(), ["auto", "dark", "light"]);
  assert.equal(DEFAULT_THEME, "auto");
});

test("sanitizeTheme retains known values and falls back to auto otherwise", () => {
  for (const theme of THEMES) {
    assert.equal(sanitizeTheme(theme), theme);
  }
  assert.equal(sanitizeTheme("oled"), "auto");
  assert.equal(sanitizeTheme(null), "auto");
  assert.equal(sanitizeTheme(undefined), "auto");
  assert.equal(sanitizeTheme(""), "auto");
  assert.equal(sanitizeTheme(2), "auto");
});

test("resolveEffectiveTheme honors an explicit choice over the OS scheme", () => {
  assert.equal(resolveEffectiveTheme("light", true), "light");
  assert.equal(resolveEffectiveTheme("dark", false), "dark");
});

test("resolveEffectiveTheme falls back to the OS scheme only for auto", () => {
  assert.equal(resolveEffectiveTheme("auto", true), "dark");
  assert.equal(resolveEffectiveTheme("auto", false), "light");
  assert.equal(resolveEffectiveTheme("auto", undefined), "light");
  // Malformed input is sanitized to auto before resolution.
  assert.equal(resolveEffectiveTheme("oled", true), "dark");
});

test("the theme policy surface is frozen", () => {
  assert.equal(Object.isFrozen(require("../theme-policy.js")), true);
});

test("exported theme Set mutations cannot change sanitation", () => {
  const original = [...THEMES];
  try {
    THEMES.add("oled");
    THEMES.delete("dark");
    assert.equal(sanitizeTheme("oled"), "auto");
    assert.equal(sanitizeTheme("dark"), "dark");
    THEMES.clear();
    assert.equal(sanitizeTheme("light"), "light");
  } finally {
    THEMES.clear();
    original.forEach((value) => THEMES.add(value));
  }
});
