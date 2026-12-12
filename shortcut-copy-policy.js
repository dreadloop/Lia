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
  function copyResultMessage({ copied, duplicates }, profileName) {
    const already = duplicates > 0 ? `${duplicates} already in ${profileName}` : "";
    if (!copied) return `${already}.`;
    const message = `Copied ${shortcutCount(copied)} to ${profileName}`;
    return already ? `${message}. ${already}.` : `${message}.`;
  }

  function noRoomMessage({ room, needed }, profileName) {
    return room
      ? `${profileName} has room for ${room} of ${shortcutCount(needed)}.`
      : `${profileName} has no room for ${needed === 1 ? "this shortcut" : `${shortcutCount(needed)}`}.`;
  }

  return Object.freeze({
    copyResultMessage,
    noRoomMessage,
    planShortcutCopy
  });
}));
