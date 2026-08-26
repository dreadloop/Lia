(function initializeLiaUrlPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaUrlPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  const SUPPORTED_SHORTCUT_PROTOCOLS = new Set([
    "http:",
    "https:"
  ]);

  function normalizeShortcutUrl(value) {
    const trimmed = String(value || "").replace(/[\t\n\r]/g, "").trim();
    if (!trimmed) return "";
    // A bare host followed by a numeric port is not a URL scheme.
    if (/^(?:[a-z\d.-]+|\[[a-f\d:]+\]):\d+(?:[/?#]|$)/i.test(trimmed)) {
      return `https://${trimmed}`;
    }
    // Preserve explicit URL schemes so validation can reject unsupported
    // protocols without first corrupting the input.
    if (/^[a-z][a-z\d+.-]*:/i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  }

  function isSupportedShortcutUrl(value, maxLength) {
    if (typeof value !== "string"
        || !value
        || !Number.isInteger(maxLength)
        || maxLength < 1
        || value.length > maxLength) return false;
    try {
      return SUPPORTED_SHORTCUT_PROTOCOLS.has(new URL(value).protocol);
    } catch {
      return false;
    }
  }

  return Object.freeze({
    isSupportedShortcutUrl,
    normalizeShortcutUrl
  });
}));
