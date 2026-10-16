(function initializeLiaFallbackIconPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaFallbackIconPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // Fixed fills shared by both themes: shortcut icons, including generated
  // ones, do not change between light and dark. Each keeps at least 4.2:1
  // contrast with the white letter drawn on it.
  const FALLBACK_ICON_COLORS = Object.freeze([
    "#E0362F",
    "#D9480F",
    "#B26B00",
    "#2E8B3E",
    "#0E8A80",
    "#1A73E8",
    "#5B4BDB",
    "#C2185B"
  ]);
  const LETTER_OR_NUMBER = /^[\p{L}\p{N}]/u;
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

  /**
   * Returns the letter and fill for a shortcut without a usable icon, or null
   * when neither the title nor the URL identifies anything yet. The color
   * follows the hostname so renaming a shortcut changes only its letter.
   */
  function fallbackIconFor(title, url) {
    const hostname = fallbackHostname(url);
    const letter = firstLetter(title) || firstLetter(hostname);
    if (!letter && !hostname) return null;
    return {
      letter,
      color: FALLBACK_ICON_COLORS[hashString(hostname) % FALLBACK_ICON_COLORS.length]
    };
  }

  return Object.freeze({
    FALLBACK_ICON_COLORS,
    fallbackIconFor
  });
}));
