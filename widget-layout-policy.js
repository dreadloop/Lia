(function initializeLiaWidgetLayoutPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaWidgetLayoutPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  const DEFAULT_NOTES_WIDGET_WIDTH = 3;
  const DEFAULT_NOTES_WIDGET_HEIGHT = 3;
  const MIN_NOTES_WIDGET_SIZE = 2;
  const MAX_NOTES_TEXT_LENGTH = 10_000;
  const DEFAULT_NOTES_CUSTOM_COLOR = "#f2e4b8";

  function positionKey(x, y) {
    return `${x}:${y}`;
  }

  function clampInteger(value, min, max, fallback) {
    if (typeof value === "boolean") return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  }

  function defaultNotesPosition(bounds) {
    const rows = Math.max(1, Math.trunc(Number(bounds?.rows)) || 1);
    return {
      x: 0,
      y: Math.max(0, Math.min(rows - DEFAULT_NOTES_WIDGET_HEIGHT, Math.trunc(rows / 2) - 1))
    };
  }

  // Records without a size predate resizable Notes and keep the original 3×3.
  function notesWidgetSize(widget) {
    return {
      width: Number.isInteger(widget?.width) ? widget.width : DEFAULT_NOTES_WIDGET_WIDTH,
      height: Number.isInteger(widget?.height) ? widget.height : DEFAULT_NOTES_WIDGET_HEIGHT
    };
  }

  // A size larger than the grid shrinks to fit, but never below the minimum.
  function sanitizeWidgetLength(value, fallback, minimum, limit) {
    const maximum = Math.max(minimum, limit);
    return clampInteger(value, minimum, maximum, Math.min(fallback, maximum));
  }

  function createDefaultNotesWidget(bounds) {
    return {
      enabled: false,
      text: "",
      colorMode: "default",
      customColor: DEFAULT_NOTES_CUSTOM_COLOR,
      ...defaultNotesPosition(bounds),
      width: DEFAULT_NOTES_WIDGET_WIDTH,
      height: DEFAULT_NOTES_WIDGET_HEIGHT
    };
  }

  function sanitizeNotesWidget(raw, bounds) {
    const defaults = createDefaultNotesWidget(bounds);
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const columns = Math.max(1, Math.trunc(Number(bounds?.columns)) || 1);
    const rows = Math.max(1, Math.trunc(Number(bounds?.rows)) || 1);
    const width = sanitizeWidgetLength(
      source.width, DEFAULT_NOTES_WIDGET_WIDTH, MIN_NOTES_WIDGET_SIZE, columns
    );
    const height = sanitizeWidgetLength(
      source.height, DEFAULT_NOTES_WIDGET_HEIGHT, MIN_NOTES_WIDGET_SIZE, rows
    );
    const maxX = Math.max(0, columns - width);
    const maxY = Math.max(0, rows - height);
    const customColor = typeof source.customColor === "string"
      && /^#[\da-f]{6}$/i.test(source.customColor)
      ? source.customColor.toLowerCase()
      : defaults.customColor;
    return {
      enabled: typeof source.enabled === "boolean" ? source.enabled : defaults.enabled,
      text: typeof source.text === "string"
        ? [...source.text].slice(0, MAX_NOTES_TEXT_LENGTH).join("")
        : "",
      // Former Glass choices use Auto; unknown modes recover to the theme surface.
      colorMode: source.colorMode === "custom" || source.colorMode === "yellow"
        ? source.colorMode
        : "default",
      customColor,
      x: clampInteger(source.x, 0, maxX, Math.min(defaults.x, maxX)),
      y: clampInteger(source.y, 0, maxY, Math.min(defaults.y, maxY)),
      width,
      height
    };
  }

  function rectangleFits(position, width, height, bounds) {
    return Number.isInteger(position?.x)
      && Number.isInteger(position?.y)
      && position.x >= 0
      && position.y >= 0
      && position.x + width <= bounds.columns
      && position.y + height <= bounds.rows;
  }

  function rectangleCellKeys(rectangle, width, height) {
    const cells = new Set();
    if (!rectangle?.enabled) return cells;
    for (let y = rectangle.y; y < rectangle.y + height; y += 1) {
      for (let x = rectangle.x; x < rectangle.x + width; x += 1) {
        cells.add(positionKey(x, y));
      }
    }
    return cells;
  }

  function rectanglesOverlap(left, leftWidth, leftHeight, right, rightWidth, rightHeight) {
    if (!left?.enabled || !right?.enabled) return false;
    return left.x < right.x + rightWidth
      && left.x + leftWidth > right.x
      && left.y < right.y + rightHeight
      && left.y + leftHeight > right.y;
  }

  function notesCellKeys(widget) {
    const { width, height } = notesWidgetSize(widget);
    return rectangleCellKeys(widget, width, height);
  }

  // Covered shortcuts pair with vacated cells in on-screen reading order, so
  // the array order they happen to be stored in never reshuffles them.
  function collidingTilesInReadingOrder(tiles, cells) {
    return tiles
      .filter((tile) => cells.has(positionKey(tile.x, tile.y)))
      .sort((left, right) => left.y - right.y || left.x - right.x);
  }

  function relocateCoveredTiles(tiles, widget, peerCells, bounds, width, height) {
    const targetCells = rectangleCellKeys(widget, width, height);
    const colliding = collidingTilesInReadingOrder(tiles, targetCells);
    if (!colliding.length) return { tiles: tiles.map((tile) => ({ ...tile })), changedTiles: [] };
    const occupied = new Set(peerCells);
    for (const tile of tiles) {
      if (!targetCells.has(positionKey(tile.x, tile.y))) occupied.add(positionKey(tile.x, tile.y));
    }
    for (const key of targetCells) occupied.add(key);
    const destinations = [];
    for (let y = 0; y < bounds.rows && destinations.length < colliding.length; y += 1) {
      for (let x = 0; x < bounds.columns && destinations.length < colliding.length; x += 1) {
        const key = positionKey(x, y);
        if (occupied.has(key)) continue;
        occupied.add(key);
        destinations.push({ x, y });
      }
    }
    if (destinations.length !== colliding.length) return null;
    const destinationById = new Map(colliding.map((tile, index) => [tile.id, destinations[index]]));
    const changedTiles = [];
    const nextTiles = tiles.map((tile) => {
      const destination = destinationById.get(tile.id);
      if (!destination) return { ...tile };
      const moved = { ...tile, ...destination };
      changedTiles.push(moved);
      return moved;
    });
    return { tiles: nextTiles, changedTiles };
  }

  function findRectanglePlacement(tiles, widget, peerCells, bounds, width, height) {
    const candidates = [];
    const retained = rectangleFits(widget, width, height, bounds)
      ? { x: widget.x, y: widget.y }
      : null;
    if (retained) {
      const retainedCells = rectangleCellKeys({ ...retained, enabled: true }, width, height);
      if (![...retainedCells].some((key) => peerCells.has(key))) {
        const nextWidget = { ...widget, enabled: true, ...retained };
        const relocated = relocateCoveredTiles(tiles, nextWidget, peerCells, bounds, width, height);
        if (relocated) return { ...relocated, widget: nextWidget };
      }
    }
    for (let y = 0; y <= bounds.rows - height; y += 1) {
      for (let x = 0; x <= bounds.columns - width; x += 1) {
        if (!retained || retained.x !== x || retained.y !== y) candidates.push({ x, y });
      }
    }
    const tileCells = new Set(tiles.map((tile) => positionKey(tile.x, tile.y)));
    candidates.sort((left, right) => {
      const collisions = (candidate) => {
        let count = 0;
        for (const key of rectangleCellKeys({ ...candidate, enabled: true }, width, height)) {
          if (tileCells.has(key)) count += 1;
        }
        return count;
      };
      return collisions(left) - collisions(right);
    });
    for (const candidate of candidates) {
      const cells = rectangleCellKeys({ ...candidate, enabled: true }, width, height);
      if ([...cells].some((key) => peerCells.has(key))) continue;
      const nextWidget = { ...widget, enabled: true, ...candidate };
      const relocated = relocateCoveredTiles(tiles, nextWidget, peerCells, bounds, width, height);
      if (relocated) return { ...relocated, widget: nextWidget };
    }
    return null;
  }

  function rectanglePositions(width, height, bounds) {
    const positions = [];
    for (let y = 0; y <= bounds.rows - height; y += 1) {
      for (let x = 0; x <= bounds.columns - width; x += 1) positions.push({ x, y });
    }
    return positions;
  }

  /**
   * Explains why a rectangular widget has no placement, ignoring shortcuts
   * because the placement search already failed with them. The first matching
   * answer wins:
   * - "shortcuts": the widget would fit beside the visible peer if no
   *   shortcuts were in the way, so only removing shortcuts helps.
   * - "peer": the widget has no room beside the peer where it is now, but both
   *   fit together with the peer somewhere else, so moving the peer helps.
   * - "size": the two cannot share this grid wherever the peer sits.
   * Moving the peer is tested before growing the grid because it is the
   * cheaper action for the user.
   */
  function placementBlocker(width, height, peer, peerWidth, peerHeight, bounds) {
    const peerCells = rectangleCellKeys(peer, peerWidth, peerHeight);
    const fitsBesides = (blocked) => rectanglePositions(width, height, bounds).some((position) => (
      ![...rectangleCellKeys({ ...position, enabled: true }, width, height)]
        .some((key) => blocked.has(key))
    ));
    if (fitsBesides(peerCells)) return "shortcuts";
    if (!peer?.enabled) return "size";
    const peerCanMove = rectanglePositions(peerWidth, peerHeight, bounds).some((position) => (
      fitsBesides(rectangleCellKeys({ ...position, enabled: true }, peerWidth, peerHeight))
    ));
    return peerCanMove ? "peer" : "size";
  }

  function normalizeNotesLayout(tiles, notesWidget, peerCells, bounds) {
    const sanitized = sanitizeNotesWidget(notesWidget, bounds);
    if (!sanitized.enabled) return { tiles: tiles.map((tile) => ({ ...tile })), notesWidget: sanitized };
    const placement = findRectanglePlacement(
      tiles, sanitized, peerCells, bounds, sanitized.width, sanitized.height
    );
    if (!placement) {
      return { tiles: tiles.map((tile) => ({ ...tile })), notesWidget: { ...sanitized, enabled: false } };
    }
    return { tiles: placement.tiles, notesWidget: placement.widget };
  }

  function prepareNotesDrop(tiles, widget, peerCells, target, bounds) {
    const { width, height } = notesWidgetSize(widget);
    if (!widget?.enabled || !rectangleFits(target, width, height, bounds)) return null;
    if (target.x === widget.x && target.y === widget.y) return null;
    const nextWidget = { ...widget, ...target };
    const targetCells = notesCellKeys(nextWidget);
    if ([...targetCells].some((key) => peerCells.has(key))) return null;
    const oldCells = notesCellKeys(widget);
    const colliding = collidingTilesInReadingOrder(tiles, targetCells);
    const destinations = [...oldCells]
      .filter((key) => !targetCells.has(key) && !peerCells.has(key))
      .map((key) => {
        const [x, y] = key.split(":").map(Number);
        return { x, y };
      })
      .sort((left, right) => left.y - right.y || left.x - right.x);
    if (colliding.length > destinations.length) return null;
    const byId = new Map(colliding.map((tile, index) => [tile.id, destinations[index]]));
    const changedTiles = [];
    const nextTiles = tiles.map((tile) => {
      const destination = byId.get(tile.id);
      if (!destination) return { ...tile };
      const moved = { ...tile, ...destination };
      changedTiles.push(moved);
      return moved;
    });
    return { tiles: nextTiles, notesWidget: nextWidget, changedTiles };
  }

  // Start positions along one axis for a widget changing from `length` to
  // `nextLength` cells, best first. The new span always contains the old one
  // (or lies within it when shrinking), so a resize never moves a widget off
  // its own cells. "start" keeps the leading edge (Notes grows right and
  // down); "center" splits the change across both sides (Search). Remaining
  // starts follow by distance, so growth turns toward the open side when the
  // preferred side meets the grid edge or the peer widget.
  function resizeAxisStarts(start, length, nextLength, limit, anchor) {
    if (nextLength > limit) return [];
    const preferred = anchor === "center" ? start - Math.floor((nextLength - length) / 2) : start;
    const low = Math.max(0, Math.min(start, start + length - nextLength));
    const high = Math.min(limit - nextLength, Math.max(start, start + length - nextLength));
    const starts = [];
    for (let value = low; value <= high; value += 1) starts.push(value);
    // Ties keep the extra cell on the right or bottom.
    return starts.sort((left, right) => (
      Math.abs(left - preferred) - Math.abs(right - preferred) || right - left
    ));
  }

  // Covered shortcuts take the nearest free cell by straight-line distance,
  // in on-screen reading order, with reading order also breaking ties.
  function relocateTilesToNearest(tiles, widgetCells, peerCells, bounds) {
    const colliding = collidingTilesInReadingOrder(tiles, widgetCells);
    const occupied = new Set([...peerCells, ...widgetCells]);
    for (const tile of tiles) occupied.add(positionKey(tile.x, tile.y));
    const free = [];
    for (let y = 0; y < bounds.rows; y += 1) {
      for (let x = 0; x < bounds.columns; x += 1) {
        if (!occupied.has(positionKey(x, y))) free.push({ x, y });
      }
    }
    if (free.length < colliding.length) return null;
    const destinationById = new Map();
    for (const tile of colliding) {
      let bestIndex = 0;
      let bestDistance = Infinity;
      free.forEach((cell, index) => {
        const distance = (cell.x - tile.x) ** 2 + (cell.y - tile.y) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      });
      destinationById.set(tile.id, free.splice(bestIndex, 1)[0]);
    }
    const changedTiles = [];
    const nextTiles = tiles.map((tile) => {
      const destination = destinationById.get(tile.id);
      if (!destination) return { ...tile };
      const moved = { ...tile, ...destination };
      changedTiles.push(moved);
      return moved;
    });
    return { tiles: nextTiles, changedTiles };
  }

  /**
   * Resizes a visible widget from its committed rectangle. Returns
   * `{ widget, tiles, changedTiles }`, or `{ blocked }` where blocked is:
   * - "edge": the size exceeds the grid.
   * - "peer": every position for the new size overlaps the other widget.
   *   Widgets never push each other.
   * - "space": too few free cells for the shortcuts the widget would cover.
   */
  function prepareWidgetResize(tiles, widget, size, peerCells, bounds, anchor) {
    const xs = resizeAxisStarts(widget.x, widget.width, size.width, bounds.columns, anchor.x);
    const ys = resizeAxisStarts(widget.y, widget.height, size.height, bounds.rows, anchor.y);
    if (!xs.length || !ys.length) return { blocked: "edge" };
    const candidates = [];
    xs.forEach((x, xRank) => ys.forEach((y, yRank) => candidates.push({ x, y, rank: xRank + yRank })));
    candidates.sort((left, right) => left.rank - right.rank);
    for (const { x, y } of candidates) {
      const nextWidget = { ...widget, x, y, width: size.width, height: size.height };
      const cells = rectangleCellKeys(nextWidget, size.width, size.height);
      if ([...cells].some((key) => peerCells.has(key))) continue;
      const relocated = relocateTilesToNearest(tiles, cells, peerCells, bounds);
      // Room does not depend on placement: every candidate has the same area
      // and avoids the peer, so the free cells left over always equal the grid
      // minus both widgets minus all shortcuts. One failure means all fail.
      if (!relocated) return { blocked: "space" };
      return { widget: nextWidget, ...relocated };
    }
    return { blocked: "peer" };
  }

  function profileLayoutHasSpace(tiles, rectangles, bounds) {
    const reserved = rectangles.reduce((total, rectangle) => (
      total + (rectangle.widget?.enabled ? rectangle.width * rectangle.height : 0)
    ), 0);
    return Number.isInteger(bounds?.columns)
      && Number.isInteger(bounds?.rows)
      && bounds.columns >= 1
      && bounds.rows >= 1
      && rectangles.every((rectangle) => !rectangle.widget?.enabled
        || (bounds.columns >= rectangle.width && bounds.rows >= rectangle.height))
      && tiles.length + reserved <= bounds.columns * bounds.rows;
  }

  return Object.freeze({
    DEFAULT_NOTES_CUSTOM_COLOR,
    DEFAULT_NOTES_WIDGET_HEIGHT,
    DEFAULT_NOTES_WIDGET_WIDTH,
    MAX_NOTES_TEXT_LENGTH,
    MIN_NOTES_WIDGET_SIZE,
    createDefaultNotesWidget,
    findRectanglePlacement,
    normalizeNotesLayout,
    notesCellKeys,
    notesWidgetSize,
    placementBlocker,
    prepareNotesDrop,
    prepareWidgetResize,
    profileLayoutHasSpace,
    rectangleCellKeys,
    rectangleFits,
    rectanglesOverlap,
    sanitizeNotesWidget,
    sanitizeWidgetLength
  });
}));
