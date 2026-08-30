(function initializeLiaThemePolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaThemePolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  const DEFAULT_THEME = "auto";
  const THEMES = new Set(["auto", "light", "dark"]);

  function sanitizeTheme(value) {
    return THEMES.has(value) ? value : DEFAULT_THEME;
  }

  function resolveEffectiveTheme(theme, prefersDark) {
    const sanitized = sanitizeTheme(theme);
    if (sanitized !== DEFAULT_THEME) return sanitized;
    return prefersDark === true ? "dark" : "light";
  }

  return Object.freeze({
    DEFAULT_THEME,
    THEMES: new Set(THEMES),
    sanitizeTheme,
    resolveEffectiveTheme
  });
}));