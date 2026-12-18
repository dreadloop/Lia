(function initializeLiaShortcutCopyPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaShortcutCopyPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  function positionKey(x, y) {
    return `${x}:${y}`;
  }

  function readingOrder(left, right) {
    return left.y - right.y || left.x - right.x;
  }

  // Plans copying `shortcuts` into a destination profile. Copies take the
  // destination's free cells in reading order, in the source's reading order,
  // like a context-menu add; the source layout is not kept and nothing already
  // in the destination moves. `blockedKeys` holds the destination's widget
  // cells. A shortcut whose canonical URL the destination already has, or that
  // an earlier copy in the same batch already brings, is skipped as a
  // duplicate. When the rest needs more free cells than exist, nothing is
  // placed (`fits` is false) and `room` says how many would fit.
  function planShortcutCopy({
    shortcuts, destinationShortcuts, blockedKeys, columns, rows, canonicalUrl
  }) {
    const known = new Set(destinationShortcuts.map((shortcut) => canonicalUrl(shortcut.url)));
    const toCopy = [];
    let duplicates = 0;
    for (const shortcut of [...shortcuts].sort(readingOrder)) {
      const url = canonicalUrl(shortcut.url);
      if (known.has(url)) {
        duplicates += 1;
        continue;
      }
      known.add(url);
      toCopy.push(shortcut);
    }

    const occupied = new Set(blockedKeys);
    for (const shortcut of destinationShortcuts) occupied.add(positionKey(shortcut.x, shortcut.y));
    const freeCells = [];
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < columns; x += 1) {
        if (!occupied.has(positionKey(x, y))) freeCells.push({ x, y });
      }
    }

    const fits = toCopy.length <= freeCells.length;
    return {
      fits,
      duplicates,
      room: freeCells.length,
      needed: toCopy.length,
      placements: fits
        ? toCopy.map((shortcut, index) => ({ shortcut, ...freeCells[index] }))
        : []
    };
  }

  function shortcutCount(count) {
    return `${count} ${count === 1 ? "shortcut" : "shortcuts"}`;
  }

  // The notification after a copy. "Already in" reads the same for one or many.
  // An edited shortcut from the editor's Save to went only to the destination,
  // or, when the destination already had its link, nowhere; the editor then
  // stays open and shows this in an alert.
  function copyResultMessage({ copied, duplicates, edited = false }, profileName) {
    const already = duplicates > 0 ? `${duplicates} already in ${profileName}` : "";
    if (!copied && edited) return `${profileName} already has this link. Nothing was saved there.`;
    if (!copied) return `${already}.`;
    if (edited) return `Saved to ${profileName}. Your shortcut here is unchanged.`;
    const message = `Copied ${shortcutCount(copied)} to ${profileName}`;
    return already ? `${message}. ${already}.` : `${message}.`;
  }

  function noRoomMessage({ room, needed }, profileName) {
    return room
      ? `${profileName} has room for ${room} of ${shortcutCount(needed)}.`
      : `${profileName} has no room for ${needed === 1 ? "this shortcut" : `${shortcutCount(needed)}`}.`;
  }

  // A typed host names a site when its last label has a letter, as every
  // top-level domain does, or when it is a full dotted-quad IPv4 address.
  // Otherwise the URL parser would read "1.2.3" from a version list as the
  // IPv4 address 1.2.0.3, a host nobody typed.
  function namesSite(host) {
    if (/^\[[\da-f:.]+\]$/i.test(host)) return true;
    const labels = host.replace(/\.$/, "").split(".");
    if (/\p{L}/u.test(labels[labels.length - 1])) return true;
    return labels.length === 4 && labels.every((label) => /^\d{1,3}$/.test(label) && Number(label) <= 255);
  }

  // True when pasted text has more than maxLines non-empty lines. More than
  // the largest grid holds can never paste, so Lia says so before checking
  // any line. Stops counting at the limit, whatever the text's length.
  function tooManyPastedLines(text, maxLines) {
    const pattern = /[^\r\n]+/g;
    const value = String(text ?? "");
    let count = 0;
    let match;
    while ((match = pattern.exec(value))) {
      if (match[0].trim() && ++count > maxLines) return true;
    }
    return false;
  }

  // "example.com" or "example.com:8080": two or more non-empty labels and an
  // optional numeric port. Plain splits, not a nested regex, so no line
  // length can exhaust the regex engine's stack.
  function isBareHost(authority) {
    const colon = authority.indexOf(":");
    const host = colon < 0 ? authority : authority.slice(0, colon);
    if (colon >= 0 && !/^\d+$/.test(authority.slice(colon + 1))) return false;
    const labels = host.split(".");
    return labels.length > 1 && labels.every(Boolean);
  }

  // Reads pasted text as links, one per non-empty line. Returns the canonical
  // URLs in line order, or null unless every line is a link: an explicit
  // http:// or https:// URL, or a bare host with a dot between labels and no
  // spaces (with an optional port and path). Either way the host must name a
  // site (see namesSite). A bare line with "@" before its host is an email
  // address, not a link. An empty paste is not links either, and neither is
  // a line longer than a shortcut URL may be.
  function linksFromText(text, { canonicalUrl, isSupportedUrl, maxLineLength }) {
    const lines = String(text ?? "").split(/\r\n|\r|\n/).map((line) => line.trim()).filter(Boolean);
    if (!lines.length) return null;
    const links = [];
    for (const line of lines) {
      if (line.length > maxLineLength || /\s/.test(line)) return null;
      const explicit = /^https?:\/\//i.test(line);
      if (!explicit) {
        // Any other scheme, such as mailto: or javascript:, is not a link.
        // "host:port" is not a scheme.
        if (/^[a-z][a-z\d+.-]*:/i.test(line) && !/^[a-z\d.-]+:\d+(?:[/?#]|$)/i.test(line)) return null;
        const authority = line.split(/[/?#\\]/, 1)[0];
        if (authority.includes("@")) return null;
        if (!isBareHost(authority)) return null;
      }
      const authority = line.replace(/^https?:\/\//i, "").split(/[/?#\\]/, 1)[0];
      const host = authority.slice(authority.lastIndexOf("@") + 1).replace(/:\d*$/, "");
      if (!namesSite(host)) return null;
      const url = canonicalUrl(line);
      if (!isSupportedUrl(url)) return null;
      links.push(url);
    }
    return links;
  }

  // Lia writes CRLF nowhere, but a platform clipboard may convert line endings.
  function sameClipboardText(left, right) {
    const normalize = (value) => String(value).replace(/\r\n?/g, "\n");
    return typeof left === "string" && typeof right === "string" && normalize(left) === normalize(right);
  }

  // After Cmd/Ctrl+C. Without Lia's full copy, a paste gets only the links.
  function clipboardCopyMessage(count, { linksOnly = false } = {}) {
    return linksOnly
      ? `Copied ${shortcutCount(count)} as links. Their names and icons won't paste.`
      : `Copied ${shortcutCount(count)}.`;
  }

  function pasteResultMessage({ pasted, duplicates }) {
    const already = duplicates > 0 ? `${duplicates} already added.` : "";
    if (!pasted) return already;
    const message = `Pasted ${shortcutCount(pasted)}.`;
    return already ? `${message} ${already}` : message;
  }

  // At the largest grid there is nothing to increase, so the hint is left out.
  function pasteNoRoomMessage({ room, needed }, { canGrow = true } = {}) {
    const fit = room
      ? `Room for ${room} of ${shortcutCount(needed)}.`
      : `No room for ${needed === 1 ? "this shortcut" : shortcutCount(needed)}.`;
    return canGrow ? `${fit} Increase the grid size.` : fit;
  }

  function tooManyLinesMessage(maxLines) {
    return `Too many lines to paste. Lia can hold up to ${maxLines} shortcuts.`;
  }

  return Object.freeze({
    clipboardCopyMessage,
    copyResultMessage,
    linksFromText,
    noRoomMessage,
    pasteNoRoomMessage,
    pasteResultMessage,
    planShortcutCopy,
    sameClipboardText,
    tooManyLinesMessage,
    tooManyPastedLines
  });
}));
