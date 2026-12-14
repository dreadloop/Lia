(function initializeLiaFallbackIconPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaFallbackIconPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // Fixed fills shared by both themes: shortcut icons, including generated
  // ones, do not change between light and dark. The hues share one OKLCH
  // lightness (0.55) so no fill stands out or sinks on light, dark, or photo
  // backgrounds, and each keeps at least 4.5:1 contrast with the white letter.
  const FALLBACK_ICON_COLORS = Object.freeze([
    "#C92F33",
    "#B25200",
    "#986600",
    "#038A24",
    "#008474",
    "#017D9F",
    "#026FD7",
    "#615CDC",
    "#8C4AC8",
    "#AB3BA5",
    "#BF2F77",
    "#546577"
  ]);
  const LETTER_OR_NUMBER = /^[\p{L}\p{N}]/u;
  const LOWERCASE_LETTER = /^\p{Ll}/u;
  // A control character or a lone surrogate anywhere makes a grapheme unsafe
  // to store. A grapheme that starts with a mark, a format character such as
  // a zero-width joiner, a separator, or an unassigned code point draws
  // nothing of its own, so it would hide the automatic letter behind a blank.
  const UNSAFE_CHARACTER = /[\p{Cc}\p{Cs}]/u;
  const INVISIBLE_START = /^[\p{M}\p{Cf}\p{Cn}\p{Z}]/u;
  const TRAILING_JOINER = /\u{200D}+$/u;
  const SEGMENTED_PREFIX_LENGTH = 1024;
  // Long enough for every standard emoji sequence, including skin-toned
  // couples and subdivision flags, short enough to refuse a letter buried
  // under stacked combining marks.
  const MAX_MONOGRAM_TEXT_LENGTH = 32;
  // An emoji renders in color when its first code point defaults to emoji
  // presentation, or when an emoji-capable code point carries the emoji
  // variation selector or a skin-tone modifier. A digit, # or * is an emoji
  // only as a full keycap. The text variation selector asks for the text form
  // instead. A text symbol such as a music note, a playing card, or a letter
  // followed by a stray selector keeps letter sizing.
  const EMOJI_START = /^(?:\p{Emoji_Presentation}|[#*0-9]\u{FE0F}\u{20E3}|(?![#*0-9])\p{Emoji}(?:\u{FE0F}|\p{Emoji_Modifier}))/u;
  const TEXT_PRESENTATION = /\u{FE0E}/u;
  // ß has a one-character capital, though JavaScript capitalizes it as SS.
  const SINGLE_CAPITALS = new Map([["ß", "ẞ"]]);
  const segmenter = typeof Intl === "object" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

  function graphemes(text) {
    return segmenter ? Array.from(segmenter.segment(text), ({ segment }) => segment) : [...text];
  }

  function firstLetter(text) {
    const grapheme = graphemes(String(text || "")).find((segment) => LETTER_OR_NUMBER.test(segment));
    return grapheme ? grapheme.toLocaleUpperCase() : "";
  }

  /**
   * Returns up to `count` graphemes from the start of `text`, ignoring
   * whitespace. Only a short prefix is segmented, so a huge pasted or stored
   * string costs no more than a short one.
   */
  function leadingGraphemes(text, count) {
    const prefix = text.replace(/^\s+/u, "").slice(0, SEGMENTED_PREFIX_LENGTH).replace(/\s+/gu, "");
    return graphemes(prefix).slice(0, count);
  }

  /**
   * Returns the one character a custom monogram shows: the first grapheme
   * after whitespace, with a lowercase letter capitalized. Anything that is
   * not one visible grapheme returns "", which means automatic.
   */
  function sanitizeMonogramText(value) {
    if (typeof value !== "string") return "";
    // A joiner left at the end of a grapheme joins nothing.
    const first = (leadingGraphemes(value, 1)[0] || "").replace(TRAILING_JOINER, "");
    if (!first || first.length > MAX_MONOGRAM_TEXT_LENGTH
      || UNSAFE_CHARACTER.test(first) || INVISIBLE_START.test(first)) return "";
    if (!LOWERCASE_LETTER.test(first)) return first;
    if (SINGLE_CAPITALS.has(first)) return SINGLE_CAPITALS.get(first);
    // A capital that spells more than one character (the ligature ﬀ becomes
    // FF) would no longer be one character, so the letter stays as typed.
    const capital = first.toLocaleUpperCase();
    return leadingGraphemes(capital, 2).length === 1 ? capital : first;
  }

  /**
   * Keeps one character in the editor's box after an edit. `edit` holds the
   * box's value and selection just before the edit, so the inserted text is
   * known exactly: a typed character replaces the old one, and a paste, a drop,
   * or a composed word keeps its first character. Text that is still one
   * grapheme, such as an emoji finished with a skin tone or a flag's second
   * letter, stays whole. When the inserted text has nothing that can be shown,
   * the old character stays.
   */
  function nextMonogramText(value, edit = null) {
    const text = String(value || "");
    const leading = leadingGraphemes(text, 2);
    if (leading.length === 0) return "";
    if (leading.length === 1) return sanitizeMonogramText(leading[0]);
    const before = edit && typeof edit.before === "string" ? edit.before : null;
    let inserted = text;
    if (before !== null) {
      const start = Math.min(Math.max(Number(edit.start) || 0, 0), before.length);
      const end = Math.min(Math.max(Number(edit.end) || 0, start), before.length);
      inserted = text.slice(start, Math.max(start, text.length - (before.length - end)));
    }
    return sanitizeMonogramText(inserted) || sanitizeMonogramText(before || "");
  }

  function isEmojiMonogram(text) {
    const value = String(text || "");
    return EMOJI_START.test(value) && !TEXT_PRESENTATION.test(value);
  }

  function fallbackHostname(url) {
    try {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  // FNV-1a keeps a hostname's color stable across sessions and installations.
  function hashString(value) {
    let hash = 2166136261;
    for (const character of value) {
      hash ^= character.codePointAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function sanitizeMonogramColor(value) {
    return typeof value === "string" && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : "";
  }

  // Missing fields remain absent so existing records need no migration.
  function sanitizeTileMonogram(tile) {
    return {
      ...(tile.iconMode !== undefined ? { iconMode: tile.iconMode === "monogram" ? "monogram" : "" } : {}),
      ...(tile.monogramColor !== undefined ? { monogramColor: sanitizeMonogramColor(tile.monogramColor) } : {}),
      ...(tile.monogramText !== undefined ? { monogramText: sanitizeMonogramText(tile.monogramText) } : {}),
      ...(tile.monogramFill !== undefined ? { monogramFill: tile.monogramFill !== false } : {})
    };
  }

  function monogramTextColor(color) {
    const channels = [1, 3, 5].map((index) => {
      const value = parseInt(color.slice(index, index + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? "#000000" : "#ffffff";
  }

  /**
   * Returns a monogram, or null when nothing identifies the shortcut.
   * `monogram` holds a shortcut's optional monogramColor, monogramText, and
   * monogramFill. Automatic letters follow the title and fills follow the
   * hostname; a custom character or fill survives identity changes.
   */
  function fallbackIconFor(title, url, monogram = {}) {
    const hostname = fallbackHostname(url);
    const letter = sanitizeMonogramText(monogram.monogramText) || firstLetter(title) || firstLetter(hostname);
    if (!letter && !hostname) return null;
    const chosenColor = sanitizeMonogramColor(monogram.monogramColor);
    return {
      letter,
      emoji: isEmojiMonogram(letter),
      fill: monogram.monogramFill !== false,
      color: chosenColor || FALLBACK_ICON_COLORS[hashString(hostname) % FALLBACK_ICON_COLORS.length],
      ...(chosenColor ? { textColor: monogramTextColor(chosenColor) } : {})
    };
  }

  return Object.freeze({
    FALLBACK_ICON_COLORS,
    sanitizeMonogramColor,
    sanitizeMonogramText,
    nextMonogramText,
    isEmojiMonogram,
    sanitizeTileMonogram,
    monogramTextColor,
    fallbackIconFor
  });
}));
