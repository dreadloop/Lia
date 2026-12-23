(function initializeLiaUrlPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaUrlPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // The one length limit for every URL Lia stores or checks: shortcut, icon,
  // and background addresses, custom search and chatbot templates, and
  // pasted lines. Long enough for filtered dashboards, saved searches, and
  // signed image links; about where common web servers stop accepting a
  // request line (Apache 8,190, nginx 8 KB), so longer addresses rarely work.
  const MAX_URL_LENGTH = 8_192;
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

  // The host part of an input such as "https:////user@host:8080/path".
  function typedHost(value) {
    const authority = value.replace(/^[a-z][a-z\d+.-]*:[/\\]*/i, "").split(/[/\\?#]/, 1)[0];
    return authority.slice(authority.lastIndexOf("@") + 1);
  }

  /**
   * Returns the URL that every add path stores: the parser's href, so scheme
   * and host case, a slash-only path, and stray slashes are all settled. When
   * the user typed a Unicode host such as "bücher.de", the host stays in
   * Unicode so editing the shortcut again shows what they typed. Input that
   * is not a valid HTTP(S) URL comes back normalized but unchanged, so
   * validation rejects it the same way as before.
   */
  function canonicalShortcutUrl(value) {
    const normalized = normalizeShortcutUrl(value);
    let parsed;
    try {
      parsed = new URL(normalized);
    } catch {
      return normalized;
    }
    if (!SUPPORTED_SHORTCUT_PROTOCOLS.has(parsed.protocol)) return normalized;
    // The host as typed, without a port. An IPv6 literal is ASCII, so it never
    // reaches the Unicode branch below.
    const host = typedHost(normalized).replace(/:\d*$/, "").toLowerCase();
    if (!/[^\x00-\x7f]/.test(host)) return parsed.href;
    try {
      const credentials = parsed.username || parsed.password
        ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ""}@`
        : "";
      const readable = `${parsed.protocol}//${credentials}${host}`
        + `${parsed.port ? `:${parsed.port}` : ""}${parsed.pathname}${parsed.search}${parsed.hash}`;
      // Keep the readable form only if it still means the same destination.
      return new URL(readable).href === parsed.href ? readable : parsed.href;
    } catch {
      return parsed.href;
    }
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

  // For input the user is adding or editing. Chromium accepts a space or
  // another forbidden character in a host by percent-encoding it, so
  // "hello world" would become https://hello%20world/, which can never load.
  // Stored and imported shortcuts use isSupportedShortcutUrl alone, so one
  // saved before this check stays on the grid.
  function isAddableShortcutUrl(value, maxLength) {
    return isSupportedShortcutUrl(value, maxLength)
      && !new URL(value).hostname.includes("%");
  }

  // Why a canonical URL can't be added, for the message under the field it was
  // typed in, or "" when it can. The fields stop typing at the limit, so a
  // link only passes it once encoded, and the message says so.
  function shortcutUrlProblem(value, maxLength) {
    if (!value) return "Enter a web address.";
    if (isAddableShortcutUrl(value, maxLength)) return "";
    if (value.length > maxLength) {
      const [length, limit] = [value.length, maxLength].map((count) => count.toLocaleString("en-US"));
      return `This link is too long. Lia stores it as ${length} characters, and the limit is ${limit}.`;
    }
    let protocol = "";
    try {
      ({ protocol } = new URL(value));
    } catch {
      // Not a URL at all.
    }
    return !protocol || SUPPORTED_SHORTCUT_PROTOCOLS.has(protocol)
      ? "This isn't a web address. Try one like example.com."
      : "Shortcuts can only open http:// and https:// links.";
  }

  // The background worker caches this URL ahead of a context-menu add, so the
  // page and the worker must derive the same favicon address.
  function faviconForUrl(parsedUrl) {
    if (!/^https?:$/.test(parsedUrl.protocol) || !parsedUrl.hostname) return "";
    return `https://www.google.com/s2/favicons?domain=${parsedUrl.hostname}&sz=128`;
  }

  return Object.freeze({
    MAX_URL_LENGTH,
    canonicalShortcutUrl,
    faviconForUrl,
    isAddableShortcutUrl,
    isSupportedShortcutUrl,
    normalizeShortcutUrl,
    shortcutUrlProblem
  });
}));
