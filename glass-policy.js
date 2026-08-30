(function initializeLiaGlassPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaGlassPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  const DEFAULT_GLASS_MODE = "opaque";
  const GLASS_MODES = new Set(["glass", "opaque"]);

  function sanitizeGlassMode(value) {
    return GLASS_MODES.has(value) ? value : DEFAULT_GLASS_MODE;
  }

  return Object.freeze({
    DEFAULT_GLASS_MODE,
    GLASS_MODES: new Set(GLASS_MODES),
    sanitizeGlassMode
  });
}));