const test = require("node:test");
const assert = require("node:assert/strict");
const {
  FALLBACK_ICON_COLORS,
  fallbackIconFor,
  sanitizeMonogramColor,
  sanitizeMonogramText,
  nextMonogramText,
  monogramLayout,
  isEmojiMonogram,
  sanitizeTileMonogram,
  monogramTextColor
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
  assert.equal(FALLBACK_ICON_COLORS.length, 12);
  assert.equal(new Set(FALLBACK_ICON_COLORS).size, 12);
  for (const color of FALLBACK_ICON_COLORS) {
    const contrast = 1.05 / (relativeLuminance(color) + 0.05);
    assert.ok(contrast >= 4.5, `${color} has ${contrast.toFixed(2)}:1 contrast with white`);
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
  assert.deepEqual(Object.keys(fallbackIconFor("Notes", "")), ["letter", "emoji", "fill", "color"]);
});

test("custom colors override hostname colors and remain independent of identity", () => {
  const original = fallbackIconFor("Garden", "https://garden.example/", { monogramColor: "#AbCDEF" });
  assert.equal(original.color, "#abcdef");
  assert.equal(fallbackIconFor("Notes", "https://other.example/", { monogramColor: original.color }).color,
    original.color);
  for (const invalid of [null, {}, 12, "#fff", "red", "#000000; color:red", "#ffffff00"]) {
    assert.equal(sanitizeMonogramColor(invalid), "");
    assert.equal(fallbackIconFor("Garden", "https://garden.example/", { monogramColor: invalid }).color,
      fallbackIconFor("Garden", "https://garden.example/").color);
  }
});

test("custom monogram lettering has at least 4.5:1 contrast for pale and dark fills", () => {
  for (const color of ["#ffffff", "#000000", "#abcdef", "#777777", "#123456", ...FALLBACK_ICON_COLORS]) {
    const textColor = monogramTextColor(color);
    const a = relativeLuminance(color);
    const b = relativeLuminance(textColor);
    assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5);
    assert.equal(fallbackIconFor("Garden", "https://garden.example/", { monogramColor: color }).textColor, textColor);
  }
});

test("optional monogram fields accept bounded values without changing legacy tiles", () => {
  assert.deepEqual(sanitizeTileMonogram({}), {});
  assert.deepEqual(sanitizeTileMonogram({ iconMode: "monogram", monogramColor: "#ABCDEF" }), {
    iconMode: "monogram", monogramColor: "#abcdef"
  });
  assert.deepEqual(sanitizeTileMonogram({ iconMode: {}, monogramColor: "red" }), {
    iconMode: "", monogramColor: ""
  });
  assert.deepEqual(sanitizeTileMonogram({ monogramText: "b", monogramFill: false }), {
    monogramText: "b", monogramFill: false
  });
  assert.deepEqual(sanitizeTileMonogram({ monogramText: ["B"], monogramFill: "no" }), {
    monogramText: "", monogramFill: true
  });
});

test("custom text is up to two characters as typed, or one emoji", () => {
  for (const text of ["b", "B", "é", "gh", "GH", "eB", "C+", "7z", "♫", "ß", "日本", "לא", "g\u0301h"]) {
    assert.equal(sanitizeMonogramText(text), text);
  }
  assert.equal(sanitizeMonogramText(" 7 "), "7");
  assert.equal(sanitizeMonogramText("Hub"), "Hu");
  assert.equal(sanitizeMonogramText("x y"), "xy");
  // Multi-code-point emoji stay whole.
  for (const emoji of ["🏦", "👨‍👩‍👧‍👦", "1️⃣", "🧑🏻‍❤️‍💋‍🧑🏼",
    "🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}"]) {
    assert.equal(sanitizeMonogramText(emoji), emoji);
  }
  // An emoji never shares the icon.
  assert.equal(sanitizeMonogramText("🇨🇦🇺🇸"), "🇨🇦");
  assert.equal(sanitizeMonogramText("🏦B"), "🏦");
  assert.equal(sanitizeMonogramText("B🏦"), "B");
  // A joiner left at the end joins nothing, and a second character that draws
  // nothing is dropped.
  assert.equal(sanitizeMonogramText("B\u200D"), "B");
  assert.equal(sanitizeMonogramText("GH\u200D"), "GH");
  assert.equal(sanitizeMonogramText("B\u200B"), "B");
  for (const invalid of [undefined, null, 5, {}, "", "   ", "\u0007", `a${"\u0301".repeat(40)}`]) {
    assert.equal(sanitizeMonogramText(invalid), "");
  }
});

test("every single character that 1.2.0 stored looks the same", () => {
  for (const text of ["G", "É", "ẞ", "7", "*", "♫", "✓", "日", "א", "🏦", "🇨🇦",
    // Lowercase without a one-character capital, which 1.2.0 stored as typed.
    "ℹ️", "𝓪", "ĸ", "ﬁ", "ŉ"]) {
    const icon = fallbackIconFor("Bank", "https://bank.example/", { monogramText: text });
    assert.equal(icon.letter, text);
    // The stylesheet's own size applies.
    assert.equal(icon.measured, undefined, text);
  }
});

test("a custom character that draws nothing falls back to automatic", () => {
  const invisible = [
    "\u200D", "\u200B", "\u2060", "\uFEFF", "\u202E", // format characters
    "\uFE0F", "\u0301", // a lone selector or combining mark
    "\uD800", "\uDC00", // lone surrogates, which an import file can carry
    "\u0378" // unassigned
  ];
  for (const value of invisible) {
    assert.equal(sanitizeMonogramText(value), "", JSON.stringify(value));
  }
  assert.equal(fallbackIconFor("Invisible", "https://review.test/", { monogramText: "\u200D" }).letter, "I");
  // A private-use character can be a real glyph, such as the Apple logo on a Mac.
  assert.equal(sanitizeMonogramText("\uF8FF"), "\uF8FF");
});

test("a huge string is cleaned without segmenting all of it", () => {
  const huge = "a".repeat(20_000_000);
  const started = performance.now();
  assert.equal(sanitizeMonogramText(huge), "aa");
  assert.equal(sanitizeMonogramText(`${" ".repeat(20_000_000)}b`), "b");
  assert.equal(nextMonogramText(huge, { before: "B", start: 0, end: 1 }), "aa");
  assert.ok(performance.now() - started < 1_000);
});

test("an edit past the editor's limit keeps what was typed or pasted", () => {
  // `edit` is the box's value and selection just before the edit.
  const at = (before, start, end = start) => ({ before, start, end });
  assert.equal(nextMonogramText("g", at("", 0)), "g");
  assert.equal(nextMonogramText("gH", at("g", 1)), "gH");
  assert.equal(nextMonogramText("Hg", at("g", 0)), "Hg");
  // In a full box, a typed character replaces the second, or the first when the
  // caret is at the start.
  assert.equal(nextMonogramText("GHM", at("GH", 2)), "GM");
  assert.equal(nextMonogramText("GMH", at("GH", 1)), "GM");
  assert.equal(nextMonogramText("MGH", at("GH", 0)), "MH");
  assert.equal(nextMonogramText("GHH", at("GH", 2)), "GH");
  assert.equal(nextMonogramText("GM", at("GH", 1, 2)), "GM");
  // A paste or a composed word of two or more replaces everything, even when
  // it starts with the character already there.
  assert.equal(nextMonogramText("BHub", at("B", 1)), "Hu");
  assert.equal(nextMonogramText("HubB", at("B", 0)), "Hu");
  assert.equal(nextMonogramText("Bank", at("B", 0, 1)), "Ba");
  assert.equal(nextMonogramText("GHxyGH", at("GH", 2)), "xy");
  assert.equal(nextMonogramText("にほん", at("", 0)), "にほ");
  // An emoji stands alone, whichever of the two is newer.
  assert.equal(nextMonogramText("G🏦", at("G", 1)), "🏦");
  assert.equal(nextMonogramText("GH🏦", at("GH", 2)), "🏦");
  assert.equal(nextMonogramText("🏦a", at("🏦", 2)), "a");
  assert.equal(nextMonogramText("a🏦", at("🏦", 0)), "a");
  // An emoji finished in steps stays whole.
  assert.equal(nextMonogramText("👍🏽", at("👍", 2)), "👍🏽");
  assert.equal(nextMonogramText("🇺🇸", at("🇺", 2)), "🇺🇸");
  // An accent joins the letter before it.
  assert.equal(nextMonogramText("GH\u0301", at("GH", 2)), "GH\u0301");
  // Inserted text that draws nothing leaves the old text.
  assert.equal(nextMonogramText("G\u200B", at("G", 1)), "G");
  assert.equal(nextMonogramText("\u200BG", at("G", 0)), "G");
  assert.equal(nextMonogramText("GH\u200B", at("GH", 2)), "GH");
  // Spaces are ignored, and clearing the box means automatic.
  assert.equal(nextMonogramText("GH ", at("GH", 2)), "GH");
  assert.equal(nextMonogramText(" ", at("B", 0, 1)), "");
  assert.equal(nextMonogramText("", at("GH", 0, 2)), "");
  // Without the edit, a value set by script keeps its start.
  assert.equal(nextMonogramText("Hub"), "Hu");
});

test("two characters and lowercase letters get a size that fits and a center", () => {
  const metrics = (width, ascent, descent = 0) => ({ width, ascent, descent, capHeight: 0.72 });
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);
  for (const text of ["GH", "gh", "b", "é"]) {
    assert.equal(fallbackIconFor("Bank", "", { monogramText: text }).measured, true, text);
  }
  // Ordinary pairs share one size, and only a wide one shrinks to keep a margin.
  assert.deepEqual(monogramLayout("GH", metrics(1.5, 0.74)), { scale: 0.46, shift: 0 });
  assert.deepEqual(monogramLayout("il", metrics(0.55, 0.72)), { scale: 0.46, shift: 0 });
  close(monogramLayout("WW", metrics(2, 0.72)).scale * 2, 0.78);
  // Lowercase centers what stands on the baseline; a descender hangs below.
  close(monogramLayout("x", metrics(0.6, 0.52)).shift, -0.1);
  close(monogramLayout("g", metrics(0.6, 0.52, 0.2)).shift, -0.1);
  assert.equal(monogramLayout("x", metrics(0.6, 0.52)).scale, 0.6);
  // A capital, digit, or symbol keeps a capital's baseline.
  for (const text of ["Gp", "7z", "x+"]) assert.equal(monogramLayout(text, metrics(1.2, 0.74, 0.2)).shift, 0);
  // Scripts without case center all their ink.
  close(monogramLayout("مر", metrics(1, 0.4, 0.3)).shift, -0.31);
});

test("emoji are told apart from letters and text-style symbols", () => {
  for (const emoji of ["🏦", "⭐", "📅", "🇺🇸", "1️⃣", "#️⃣", "©️", "✈️", "❤️", "👍🏽", "☝🏽", "🏳️‍🌈", "👨‍👩‍👧‍👦"]) {
    assert.equal(isEmojiMonogram(emoji), true, emoji);
  }
  const textSymbols = [
    "B", "7", "♫", "★", "©", "✈", "→",
    "B\uFE0F", "1\uFE0F", // a stray emoji selector after a letter or digit
    "1\u20E3", // a keycap without the emoji selector draws as text
    "\u{1F0A1}", "\u{1F650}", "\u{1FA00}", // pictographs that are not emoji
    "🏦\uFE0E" // the text selector asks for the text form
  ];
  for (const text of textSymbols) {
    assert.equal(isEmojiMonogram(text), false, text);
  }
});

test("a custom character and fill replace the automatic monogram", () => {
  const automatic = fallbackIconFor("Bank", "https://bank.example/");
  assert.deepEqual(automatic, { letter: "B", emoji: false, fill: true, color: automatic.color });
  const custom = fallbackIconFor("Bank", "https://bank.example/", { monogramText: "🏦", monogramFill: false });
  assert.deepEqual(custom, { letter: "🏦", emoji: true, fill: false, color: automatic.color });
  // An invalid stored character falls back to the automatic letter.
  assert.equal(fallbackIconFor("Bank", "https://bank.example/", { monogramText: "  " }).letter, "B");
  // A custom character identifies a shortcut that has no title or URL.
  assert.equal(fallbackIconFor("", "", { monogramText: "x" }).letter, "x");
});

function iconElement() {
  return { dataset: {}, style: { setProperty(key, value) { this[key] = value; } } };
}

function loadFallbackPainting() {
  return loadFunctions([
    "paintIconImage",
    "setFallbackIconIdentity",
    "paintFallbackIcon",
    "applyFallbackIcon"
  ], {
    fallbackIconFor,
    measuredMonogramLayout: () => ({ scale: 0.4, shift: -0.1 }),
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

test("a monogram without its fill paints no background and marks its kind", () => {
  const policy = loadFallbackPainting();
  const el = iconElement();
  policy.setFallbackIconIdentity(el, "Bank", "https://bank.example/", { monogramText: "🏦", monogramFill: false });
  policy.applyFallbackIcon(el);
  assert.equal(el.dataset.fallbackLetter, "🏦");
  assert.equal(el.dataset.monogramEmoji, "");
  assert.equal(el.dataset.monogramFill, "off");
  assert.equal(el.style.backgroundColor, "transparent");

  policy.setFallbackIconIdentity(el, "Bank", "https://bank.example/", { monogramText: "b" });
  assert.equal(el.dataset.fallbackLetter, "b");
  assert.equal(el.dataset.monogramEmoji, undefined);
  assert.equal(el.dataset.monogramFill, undefined);
  assert.equal(el.style.backgroundColor, fallbackIconFor("Bank", "https://bank.example/").color);

  policy.setFallbackIconIdentity(el, "Bank", "https://bank.example/", { monogramText: "🏦", monogramFill: false });
  policy.paintIconImage(el, "blob:icon");
  assert.equal(el.dataset.monogramEmoji, undefined);
  assert.equal(el.dataset.monogramFill, undefined);
});

test("an unidentified shortcut shows a blank neutral tile", () => {
  const policy = loadFallbackPainting();
  const el = iconElement();
  policy.applyFallbackIcon(el);
  assert.equal(el.dataset.fallbackLetter, undefined);
  assert.equal(el.style.backgroundColor, "rgba(128, 128, 128, 0.15)");
});

test("a measured monogram carries its size and center until the text changes", () => {
  const policy = loadFallbackPainting();
  const el = iconElement();
  policy.setFallbackIconIdentity(el, "GitHub", "https://github.example/", { monogramText: "GH" });
  policy.applyFallbackIcon(el);
  assert.equal(el.dataset.monogramMeasured, "");
  assert.equal(el.style["--monogram-scale"], 0.4);
  assert.equal(el.style["--monogram-shift"], "-0.1em");

  policy.setFallbackIconIdentity(el, "GitHub", "https://github.example/", { monogramText: "" });
  assert.equal(el.dataset.fallbackLetter, "G");
  assert.equal(el.dataset.monogramMeasured, undefined);

  policy.setFallbackIconIdentity(el, "GitHub", "https://github.example/", { monogramText: "GH" });
  policy.paintIconImage(el, "blob:icon");
  assert.equal(el.dataset.monogramMeasured, undefined);
});
