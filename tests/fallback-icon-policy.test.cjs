const test = require("node:test");
const assert = require("node:assert/strict");
const {
  FALLBACK_ICON_COLORS,
  fallbackIconFor
} = require("../fallback-icon-policy.js");
const { loadFunctions } = require("./app-source-helper.cjs");

function relativeLuminance(hex) {
  const [red, green, blue] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

test("every fallback color keeps its white letter legible", () => {
  assert.equal(FALLBACK_ICON_COLORS.length, 8);
  assert.equal(new Set(FALLBACK_ICON_COLORS).size, 8);
  for (const color of FALLBACK_ICON_COLORS) {
    const contrast = 1.05 / (relativeLuminance(color) + 0.05);
    assert.ok(contrast >= 4.2, `${color} has ${contrast.toFixed(2)}:1 contrast with white`);
  }
});

test("the letter is the title's first letter or number, uppercased", () => {
  assert.equal(fallbackIconFor("recipes", "https://example.com/").letter, "R");
  assert.equal(fallbackIconFor("  3D prints", "https://example.com/").letter, "3");
  assert.equal(fallbackIconFor("🎵 Playlist", "https://example.com/").letter, "P");
  assert.equal(fallbackIconFor("→ inbox", "https://example.com/").letter, "I");
  assert.equal(fallbackIconFor("örebro", "https://example.com/").letter, "Ö");
  assert.equal(fallbackIconFor("école", "https://example.com/").letter, "É");
});

test("a title without letters falls back to the hostname", () => {
  assert.equal(fallbackIconFor("🎵", "https://www.mixtape.example/").letter, "M");
  assert.equal(fallbackIconFor("", "http://192.168.1.1/admin").letter, "1");
});

test("the color follows the hostname, not the title or path", () => {
  const original = fallbackIconFor("Team wiki", "https://wiki.example/start");
  assert.ok(FALLBACK_ICON_COLORS.includes(original.color));
  assert.equal(fallbackIconFor("Docs", "https://WIKI.example/other").color, original.color);
  assert.equal(fallbackIconFor("Docs", "https://www.wiki.example/").color, original.color);

  const colors = new Set(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]
    .map((name) => fallbackIconFor("", `https://${name}.example/`).color));
  assert.ok(colors.size > 1, "different hostnames should not all share one color");
});

test("nothing to identify yields no monogram", () => {
  assert.equal(fallbackIconFor("", ""), null);
  assert.equal(fallbackIconFor("  ", "not a url"), null);
  assert.deepEqual(Object.keys(fallbackIconFor("Notes", "")), ["letter", "color"]);
});

test("the fallback icon policy surface is frozen", () => {
  assert.equal(Object.isFrozen(require("../fallback-icon-policy.js")), true);
  assert.equal(Object.isFrozen(FALLBACK_ICON_COLORS), true);
});

function iconElement() {
  return { dataset: {}, style: {} };
}

function loadFallbackPainting() {
  return loadFunctions([
    "paintIconImage",
    "setFallbackIconIdentity",
    "paintFallbackIcon",
    "applyFallbackIcon"
  ], {
    fallbackIconFor,
    fallbackIconIdentities: new WeakMap(),
    fallbackIconElements: new WeakSet(),
    BLANK_FALLBACK_ICON_COLOR: "rgba(128, 128, 128, 0.15)",
    clearRemoteIconUrl: () => {},
    clearIconAtlasStyles: () => {},
    cssUrl: (value) => value
  }).policy;
}

test("a real icon replaces the monogram letter and fill", () => {
  const policy = loadFallbackPainting();
  const el = iconElement();
  policy.setFallbackIconIdentity(el, "Garden", "https://garden.example/");
  policy.applyFallbackIcon(el);
  assert.equal(el.dataset.fallbackLetter, "G");
  assert.equal(el.style.backgroundImage, "none");
  assert.equal(el.style.backgroundColor, fallbackIconFor("Garden", "https://garden.example/").color);

  policy.paintIconImage(el, "blob:icon");
  assert.equal(el.dataset.fallbackLetter, undefined);
  assert.equal(el.style.backgroundImage, 'url("blob:icon")');
  assert.equal(el.style.backgroundColor, "transparent");

  // A later rename must not repaint the monogram over the real icon.
  policy.setFallbackIconIdentity(el, "Allotment", "https://garden.example/");
  assert.equal(el.dataset.fallbackLetter, undefined);
  assert.equal(el.style.backgroundImage, 'url("blob:icon")');
});

test("renaming a shortcut that shows its monogram updates the letter in place", () => {
  const policy = loadFallbackPainting();
  const el = iconElement();
  policy.setFallbackIconIdentity(el, "Garden", "https://garden.example/");
  policy.applyFallbackIcon(el);
  const color = el.style.backgroundColor;
  policy.setFallbackIconIdentity(el, "Allotment", "https://garden.example/");
  assert.equal(el.dataset.fallbackLetter, "A");
  assert.equal(el.style.backgroundColor, color);
});

test("an unidentified shortcut shows a blank neutral tile", () => {
  const policy = loadFallbackPainting();
  const el = iconElement();
  policy.applyFallbackIcon(el);
  assert.equal(el.dataset.fallbackLetter, undefined);
  assert.equal(el.style.backgroundColor, "rgba(128, 128, 128, 0.15)");
});
