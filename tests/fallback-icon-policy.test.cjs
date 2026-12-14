const test = require("node:test");
const assert = require("node:assert/strict");
const {
  FALLBACK_ICON_COLORS,
  fallbackIconFor,
  sanitizeMonogramColor,
  sanitizeMonogramText,
  nextMonogramText,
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

test("the fallback icon policy surface is frozen", () => {
  assert.equal(Object.isFrozen(require("../fallback-icon-policy.js")), true);
  assert.equal(Object.isFrozen(FALLBACK_ICON_COLORS), true);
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
    monogramText: "B", monogramFill: false
  });
  assert.deepEqual(sanitizeTileMonogram({ monogramText: ["B"], monogramFill: "no" }), {
    monogramText: "", monogramFill: true
  });
});

test("a custom character is one grapheme, with letters capitalized", () => {
  assert.equal(sanitizeMonogramText("b"), "B");
  assert.equal(sanitizeMonogramText("é"), "É");
  assert.equal(sanitizeMonogramText(" 7 "), "7");
  assert.equal(sanitizeMonogramText("Hub"), "H");
  assert.equal(sanitizeMonogramText("♫"), "♫");
  assert.equal(sanitizeMonogramText("🏦"), "🏦");
  // Multi-code-point emoji stay whole.
  assert.equal(sanitizeMonogramText("👨‍👩‍👧‍👦"), "👨‍👩‍👧‍👦");
  assert.equal(sanitizeMonogramText("🇨🇦🇺🇸"), "🇨🇦");
  assert.equal(sanitizeMonogramText("1️⃣"), "1️⃣");
  assert.equal(sanitizeMonogramText("🧑🏻‍❤️‍💋‍🧑🏼"), "🧑🏻‍❤️‍💋‍🧑🏼");
  assert.equal(sanitizeMonogramText("🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}"),
    "🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}");
  // ß has a one-character capital; a ligature whose capital is two letters
  // keeps the letter as typed.
  assert.equal(sanitizeMonogramText("ß"), "ẞ");
  assert.equal(sanitizeMonogramText("ﬀ"), "ﬀ");
  // A joiner left at the end joins nothing.
  assert.equal(sanitizeMonogramText("B\u200D"), "B");
  for (const invalid of [undefined, null, 5, {}, "", "   ", "\u0007", `a${"\u0301".repeat(40)}`]) {
    assert.equal(sanitizeMonogramText(invalid), "");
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
  assert.equal(sanitizeMonogramText(huge), "A");
  assert.equal(sanitizeMonogramText(`${" ".repeat(20_000_000)}b`), "B");
  assert.equal(nextMonogramText(huge, { before: "B", start: 0, end: 1 }), "A");
  assert.ok(performance.now() - started < 1_000);
});

test("the editor keeps the character typed or pasted most recently", () => {
  // `edit` is the box's value and selection just before the edit.
  const at = (before, start, end = start) => ({ before, start, end });
  assert.equal(nextMonogramText("b", at("", 0)), "B");
  assert.equal(nextMonogramText("Bc", at("B", 1)), "C");
  assert.equal(nextMonogramText("cB", at("B", 0)), "C");
  assert.equal(nextMonogramText("Bb", at("B", 1)), "B");
  assert.equal(nextMonogramText("🏦a", at("🏦", 2)), "A");
  assert.equal(nextMonogramText("🏦A", at("A", 0)), "🏦");
  // A paste keeps its first character wherever it lands, even when that
  // character matches the one already in the box.
  assert.equal(nextMonogramText("BHub", at("B", 1)), "H");
  assert.equal(nextMonogramText("HubB", at("B", 0)), "H");
  assert.equal(nextMonogramText("Bank", at("B", 0, 1)), "B");
  assert.equal(nextMonogramText("BxB", at("B", 0)), "B");
  assert.equal(nextMonogramText("BBx", at("B", 1)), "B");
  assert.equal(nextMonogramText("Hello", at("H", 0, 1)), "H");
  // A composed word works like a paste.
  assert.equal(nextMonogramText("にほ", at("", 0)), "に");
  // An emoji finished in steps stays whole.
  assert.equal(nextMonogramText("👍🏽", at("👍", 2)), "👍🏽");
  assert.equal(nextMonogramText("🇺🇸", at("🇺", 2)), "🇺🇸");
  // Inserted text that draws nothing leaves the old character.
  assert.equal(nextMonogramText("B\u200B", at("B", 1)), "B");
  // Spaces are ignored, and clearing the box means automatic.
  assert.equal(nextMonogramText("B ", at("B", 1)), "B");
  assert.equal(nextMonogramText(" ", at("B", 0, 1)), "");
  assert.equal(nextMonogramText("", at("B", 0, 1)), "");
  // Without the edit, a value set by script keeps its first character.
  assert.equal(nextMonogramText("Hub"), "H");
  assert.equal(nextMonogramText("x y"), "X");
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
  assert.equal(fallbackIconFor("", "", { monogramText: "x" }).letter, "X");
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
  assert.equal(el.dataset.fallbackLetter, "B");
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
