(function initializeLiaGridKeyboardPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaGridKeyboardPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  const STEPS = Object.freeze({
    left: Object.freeze({ x: -1, y: 0 }),
    right: Object.freeze({ x: 1, y: 0 }),
    up: Object.freeze({ x: 0, y: -1 }),
    down: Object.freeze({ x: 0, y: 1 })
  });
  const KEYS = Object.freeze({
    ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", Home: "home", End: "end"
  });
  const NO_ROOM = Object.freeze({
    left: "No room to the left.", right: "No room to the right.", up: "No room above.", down: "No room below."
  });

  // What a key press means on the board: { to, moving }, or null. Shift with an
  // arrow moves the focused item. Every other modifier belongs to the browser
  // or the system: Alt+Left is Back on Windows and Linux, Cmd+Left is Back and
  // Ctrl+Left switches Spaces on a Mac, and Ctrl+Alt+Up switches workspaces on
  // GNOME.
  function gridKey(event) {
    const to = event && Object.hasOwn(KEYS, event.key) ? KEYS[event.key] : null;
    if (!to || event.altKey || event.ctrlKey || event.metaKey || event.getModifierState?.("AltGraph")) return null;
    const moving = Boolean(event.shiftKey);
    return moving && !STEPS[to] ? null : { to, moving };
  }

  function readingOrder(left, right) {
    return left.y - right.y || left.x - right.x;
  }

  // The shortcut an arrow key goes to from `from`, a cell or a widget's
  // rectangle, or null at the edge. Left and Right stay in the row and pass
  // over empty cells and widgets. Up and Down go to the nearest row that has a
  // shortcut, and there to the one closest to `column`. Together they reach
  // every shortcut, however sparse the grid.
  function nextShortcut(tiles, from, direction, column = from.x) {
    const { x, y, width = 1, height = 1 } = from;
    if (direction === "left" || direction === "right") {
      const sign = STEPS[direction].x;
      return tiles
        .filter((tile) => tile.y >= y && tile.y < y + height && (sign > 0 ? tile.x >= x + width : tile.x < x))
        .sort((left, right) => sign * (left.x - right.x) || left.y - right.y)[0] || null;
    }
    const sign = STEPS[direction].y;
    return tiles
      .filter((tile) => (sign > 0 ? tile.y >= y + height : tile.y < y))
      .sort((left, right) => sign * (left.y - right.y)
        || Math.abs(left.x - column) - Math.abs(right.x - column)
        || left.x - right.x)[0] || null;
  }

  function rowEndShortcut(tiles, y, end) {
    const row = tiles.filter((tile) => tile.y === y).sort(readingOrder);
    return (end === "home" ? row[0] : row.at(-1)) || null;
  }

  // Where focus goes when its shortcut is gone: the nearest one to the cell it
  // had, or without a cell, the first in reading order.
  function nearestShortcut(tiles, cell) {
    const distance = (tile) => (cell ? (tile.x - cell.x) ** 2 + (tile.y - cell.y) ** 2 : 0);
    return [...tiles].sort((left, right) => distance(left) - distance(right) || readingOrder(left, right))[0] || null;
  }

  // The next place in a direction where a held item may land, or null. It
  // passes over places the item can't take, so a held item always shows a
  // result that letting go would save.
  function nextPlace(from, direction, bounds, allowed) {
    const { width = 1, height = 1 } = from;
    const step = STEPS[direction];
    for (let x = from.x + step.x, y = from.y + step.y;
      x >= 0 && y >= 0 && x + width <= bounds.columns && y + height <= bounds.rows;
      x += step.x, y += step.y) {
      if (allowed({ x, y })) return { x, y };
    }
    return null;
  }

  // Spoken messages. Rows and columns count from 1.
  function placeName({ x, y }) {
    return `row ${y + 1}, column ${x + 1}`;
  }

  function shortcutCount(count, noun = "shortcut") {
    return `${count} ${noun}${count === 1 ? "" : "s"}`;
  }

  // `swapsWith` names a shortcut that trades places, and `displaced` counts
  // those that make room.
  function heldMessage(name, place, { swapsWith = "", displaced = 0 } = {}) {
    const effect = swapsWith ? `, swaps with ${swapsWith}` : displaced ? `, moves ${shortcutCount(displaced)}` : "";
    return `${name}: ${placeName(place)}${effect}.`;
  }

  function placedMessage(name, place, swapsWith = "") {
    return swapsWith ? `Swapped ${name} with ${swapsWith}.` : `Moved ${name} to ${placeName(place)}.`;
  }

  function groupName(name, size) {
    return size > 1 ? `${name} and ${shortcutCount(size - 1, "other")}` : name;
  }

  return Object.freeze({
    NO_ROOM,
    gridKey,
    groupName,
    heldMessage,
    nearestShortcut,
    nextPlace,
    nextShortcut,
    placedMessage,
    rowEndShortcut
  });
}));
