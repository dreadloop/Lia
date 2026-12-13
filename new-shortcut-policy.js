(function initializeLiaNewShortcutPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaNewShortcutPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // One full grid at the largest size (25 × 25). Older IDs drop first.
  const MAX_UNSEEN_SHORTCUTS = 625;
  // Matches MAX_STORED_ID_LENGTH in app.js, the longest stored shortcut ID; a
  // test keeps the two equal.
  const MAX_UNSEEN_SHORTCUT_ID_LENGTH = 128;

  function isUnseenShortcutId(value) {
    return typeof value === "string"
      && value.length > 0
      && value.length <= MAX_UNSEEN_SHORTCUT_ID_LENGTH
      && value.trim() === value;
  }

  // The stored list is oldest first. Anything else stored under the key, and
  // any entry that is not an ID, is dropped; a repeated ID keeps its newest
  // place. The result never holds more than MAX_UNSEEN_SHORTCUTS IDs.
  function sanitizeUnseenShortcutIds(raw) {
    if (!Array.isArray(raw)) return [];
    // Bounded before scanning: a list far past the cap is not worth reading.
    const entries = raw.length > MAX_UNSEEN_SHORTCUTS * 4
      ? raw.slice(-MAX_UNSEEN_SHORTCUTS * 4)
      : raw;
    const ids = new Set();
    for (const entry of entries) {
      if (!isUnseenShortcutId(entry)) continue;
      ids.delete(entry);
      ids.add(entry);
    }
    return [...ids].slice(-MAX_UNSEEN_SHORTCUTS);
  }

  // Applies marks and clears in the order they happened. `changes` is a list
  // of [id, "add" | "remove"]. An added ID moves to the newest end; past the
  // cap the oldest IDs drop.
  function applyUnseenShortcutChanges(raw, changes) {
    const ids = new Set(sanitizeUnseenShortcutIds(raw));
    for (const [id, kind] of changes) {
      if (!isUnseenShortcutId(id)) continue;
      ids.delete(id);
      if (kind === "add") ids.add(id);
    }
    return [...ids].slice(-MAX_UNSEEN_SHORTCUTS);
  }

  // IDs that another write added: present in the new value, absent from the
  // old one.
  function addedUnseenShortcutIds(oldRaw, newRaw) {
    const before = new Set(sanitizeUnseenShortcutIds(oldRaw));
    return sanitizeUnseenShortcutIds(newRaw).filter((id) => !before.has(id));
  }

  function sameUnseenShortcutIds(left, right) {
    return left.length === right.length && left.every((id, index) => id === right[index]);
  }

  return Object.freeze({
    MAX_UNSEEN_SHORTCUTS,
    MAX_UNSEEN_SHORTCUT_ID_LENGTH,
    addedUnseenShortcutIds,
    applyUnseenShortcutChanges,
    sameUnseenShortcutIds,
    sanitizeUnseenShortcutIds
  });
}));
