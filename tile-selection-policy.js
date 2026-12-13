(function initializeLiaTileSelectionPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaTileSelectionPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  function positionKey(x, y) {
    return `${x}:${y}`;
  }

  function readingOrder(left, right) {
    return left.y - right.y || left.x - right.x;
  }

  // Cmd+Option on macOS and Ctrl+Alt elsewhere. The other platform's primary
  // modifier must be up, so Cmd+Ctrl+Option or Ctrl+Alt+Win stay unclaimed.
  // Shift is allowed: it makes a box add to the selection.
  function isSelectionChord(event, platform = "") {
    if (!event) return false;
    return /mac/i.test(platform)
      ? Boolean(event.metaKey && event.altKey && !event.ctrlKey)
      : Boolean(event.ctrlKey && event.altKey && !event.metaKey);
  }

  // Moves every member by the same cell offset, so the group keeps its shape.
  // Only shortcuts the group lands on move, into the cells the group vacated,
  // paired in reading order (the rule widget drops follow). A member that
  // would leave the grid or land on a reserved widget cell blocks the drop.
  // Returns null when a member no longer exists, so a stale drag cannot write.
  function prepareGroupDrop(tiles, memberIds, offset, blockedCells, bounds) {
    const ids = new Set(memberIds);
    const members = tiles.filter((tile) => ids.has(tile.id));
    if (!members.length || members.length !== ids.size) return null;
    const dx = Number.isInteger(offset?.x) ? offset.x : 0;
    const dy = Number.isInteger(offset?.y) ? offset.y : 0;
    const targets = members.map((tile) => ({ id: tile.id, x: tile.x + dx, y: tile.y + dy }));
    const valid = targets.every(({ x, y }) => (
      x >= 0 && y >= 0 && x < bounds.columns && y < bounds.rows
      && !blockedCells.has(positionKey(x, y))
    ));
    if (!valid) return { valid: false, moved: false, targets, tiles: null, changedTiles: [] };
    if (!dx && !dy) {
      return { valid: true, moved: false, targets, tiles: tiles.map((tile) => ({ ...tile })), changedTiles: [] };
    }
    const targetKeys = new Set(targets.map(({ x, y }) => positionKey(x, y)));
    const displaced = tiles
      .filter((tile) => !ids.has(tile.id) && targetKeys.has(positionKey(tile.x, tile.y)))
      .sort(readingOrder);
    // Cells the group leaves and does not land on again. There are always at
    // least as many as displaced shortcuts, because the group covers as many
    // new cells as it leaves.
    const vacated = members
      .filter((tile) => !targetKeys.has(positionKey(tile.x, tile.y)))
      .map(({ x, y }) => ({ x, y }))
      .sort(readingOrder);
    const destinations = new Map(targets.map(({ id, x, y }) => [id, { x, y }]));
    displaced.forEach((tile, index) => destinations.set(tile.id, vacated[index]));
    const changedTiles = [];
    const nextTiles = tiles.map((tile) => {
      const destination = destinations.get(tile.id);
      if (!destination) return { ...tile };
      const moved = { ...tile, ...destination };
      changedTiles.push(moved);
      return moved;
    });
    return {
      valid: true,
      moved: true,
      targets,
      tiles: nextTiles,
      changedTiles,
      displacedIds: displaced.map((tile) => tile.id)
    };
  }

  // A box selects every shortcut whose cell it overlaps. Coordinates are grid
  // pixels; `stride` is one cell plus one gap.
  function tilesInBox(tiles, box, { cell, gap }) {
    const stride = cell + gap;
    const left = Math.min(box.x1, box.x2);
    const right = Math.max(box.x1, box.x2);
    const top = Math.min(box.y1, box.y2);
    const bottom = Math.max(box.y1, box.y2);
    return tiles
      .filter((tile) => {
        const tileLeft = tile.x * stride;
        const tileTop = tile.y * stride;
        return left < tileLeft + cell && right > tileLeft
          && top < tileTop + cell && bottom > tileTop;
      })
      .map((tile) => tile.id);
  }

  function selectionAfterBox(current, boxIds, additive) {
    return new Set(additive ? [...current, ...boxIds] : boxIds);
  }

  // The selected shortcuts in reading order (top to bottom, then left to
  // right), which is the order Open uses for the new tabs.
  function selectedInReadingOrder(tiles, ids) {
    const wanted = new Set(ids);
    return tiles.filter((tile) => wanted.has(tile.id)).sort(readingOrder);
  }

  function shortcutCount(count) {
    return `${count} ${count === 1 ? "shortcut" : "shortcuts"}`;
  }

  // Open stops at the first tab that fails, so `opened` tabs stay open and
  // the rest were never tried. A new window opens all of them or none.
  function openResultMessage(opened, total, { inWindow = false } = {}) {
    if (opened >= total) return `Opened ${shortcutCount(total)}${inWindow ? " in a new window" : ""}.`;
    if (!opened) return `Lia could not open your ${total === 1 ? "shortcut" : "shortcuts"}.`;
    return `Opened ${opened} of ${shortcutCount(total)}. Lia could not open the rest.`;
  }

  function selectionCountMessage(count) {
    if (!count) return "Selection cleared";
    return `${shortcutCount(count)} selected`;
  }

  return Object.freeze({
    isSelectionChord,
    openResultMessage,
    prepareGroupDrop,
    selectedInReadingOrder,
    selectionAfterBox,
    selectionCountMessage,
    tilesInBox
  });
}));
