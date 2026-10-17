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

  function sanitizeMonogramColor(value) {
    return typeof value === "string" && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : "";
  }

  // Missing fields remain absent so existing records need no migration.
  function sanitizeTileMonogram(tile) {
    return {
      ...(tile.iconMode !== undefined ? { iconMode: tile.iconMode === "monogram" ? "monogram" : "" } : {}),
      ...(tile.monogramColor !== undefined ? { monogramColor: sanitizeMonogramColor(tile.monogramColor) } : {})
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
   * Returns a monogram, or null when neither title nor URL identifies anything.
   * Automatic fills follow the hostname; a custom fill survives identity changes.
   */
  function fallbackIconFor(title, url, customColor = "") {
    const hostname = fallbackHostname(url);
    const letter = firstLetter(title) || firstLetter(hostname);
    if (!letter && !hostname) return null;
    const chosenColor = sanitizeMonogramColor(customColor);
    return {
      letter,
      color: chosenColor || FALLBACK_ICON_COLORS[hashString(hostname) % FALLBACK_ICON_COLORS.length],
      ...(chosenColor ? { textColor: monogramTextColor(chosenColor) } : {})
    };
  }

  return Object.freeze({
    FALLBACK_ICON_COLORS,
    sanitizeMonogramColor,
    sanitizeTileMonogram,
    monogramTextColor,
    fallbackIconFor
  });
}));
