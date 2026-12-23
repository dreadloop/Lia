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
  // Text sizes from smallest to largest. CSS maps each to a font size.
  const NOTES_TEXT_SIZES = Object.freeze(["small", "default", "large", "extra-large"]);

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
      textSize: "default",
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
      textSize: NOTES_TEXT_SIZES.includes(source.textSize) ? source.textSize : defaults.textSize,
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

  // Where shortcuts go when something moves from `oldCells` onto `newCells`,
  // two sets of the same size: a map from each newly covered cell to the
  // vacated cell its shortcut takes. The cells pair in reading order, empty ones
  // included, so shortcuts keep their arrangement when the two spots are apart,
  // never change order when they overlap, and return to their cells when the
  // move is reversed.
  function swapCells(oldCells, newCells) {
    const only = (cells, others) => [...cells]
      .filter((key) => !others.has(key))
      .map((key) => {
        const [x, y] = key.split(":").map(Number);
        return { x, y };
      })
      .sort((left, right) => left.y - right.y || left.x - right.x);
    const vacated = only(oldCells, newCells);
    return new Map(only(newCells, oldCells)
      .map(({ x, y }, index) => [positionKey(x, y), vacated[index]]));
  }

  // Swaps a moved widget with the shortcuts it covers. Returns null if one
  // would land on the other widget, which only a stored layout with overlapping
  // widgets allows.
  function swapCoveredTiles(tiles, oldCells, newCells, peerCells) {
    const destinations = swapCells(oldCells, newCells);
    const changedTiles = [];
    let blocked = false;
    const nextTiles = tiles.map((tile) => {
      const destination = destinations.get(positionKey(tile.x, tile.y));
      if (!destination) return { ...tile };
      if (peerCells.has(positionKey(destination.x, destination.y))) blocked = true;
      const moved = { ...tile, ...destination };
      changedTiles.push(moved);
      return moved;
    });
    return blocked ? null : { tiles: nextTiles, changedTiles };
  }

  // Covered shortcuts pair with free cells in on-screen reading order, so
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
    const swapped = swapCoveredTiles(tiles, notesCellKeys(widget), targetCells, peerCells);
    return swapped && { ...swapped, notesWidget: nextWidget };
  }

  // How many cells a widget growing by `growth` should take on its leading
  // side (left or top), given `before` and `after`: the counts of completely
  // empty lanes (columns or rows) directly beside it on each side. Growth
  // fills empty lanes first, so it moves no shortcut it can avoid, and only
  // then grows the usual way. "start" (Notes) grows right or down, using empty
  // lanes on the leading side only once those after it run out. "center"
  // (Search) splits evenly within the empty lanes, then splits the remainder.
  // Each result grows by at most one per extra cell, so consecutive steps
  // only ever extend the widget, never shift it back.
  function leadingGrowth(growth, before, after, anchor) {
    if (growth <= 0) return anchor === "center" ? Math.floor(growth / 2) : 0;
    if (anchor !== "center") return Math.min(before, Math.max(0, growth - after));
    if (before + after >= growth) {
      return Math.min(before, Math.max(growth - after, Math.floor(growth / 2)));
    }
    return before + Math.floor((growth - before - after) / 2);
  }

  // Counts completely empty lanes beside a widget, outward from one side, up
  // to `limit`. A lane spans the widget's extent on the other axis and is
  // empty when it is on the grid and holds no shortcut or other widget.
  function emptyLanes(widget, axis, direction, taken, bounds, limit) {
    let count = 0;
    while (count < limit) {
      const lane = direction < 0
        ? (axis === "x" ? widget.x : widget.y) - count - 1
        : (axis === "x" ? widget.x + widget.width : widget.y + widget.height) + count;
      if (lane < 0 || lane >= (axis === "x" ? bounds.columns : bounds.rows)) break;
      const across = axis === "x" ? [widget.y, widget.height] : [widget.x, widget.width];
      let empty = true;
      for (let offset = 0; offset < across[1] && empty; offset += 1) {
        const key = axis === "x" ? positionKey(lane, across[0] + offset) : positionKey(across[0] + offset, lane);
        empty = !taken.has(key);
      }
      if (!empty) break;
      count += 1;
    }
    return count;
  }

  // Start positions along one axis for a widget changing from `length` to
  // `nextLength` cells, best first. The new span always contains the old one
  // (or lies within it when shrinking), so a resize never moves a widget off
  // its own cells. The preferred start comes from `leadingGrowth`. Remaining
  // starts follow by distance, so growth turns toward the open side when the
  // preferred side meets the grid edge or the peer widget.
  function resizeAxisStarts(start, length, nextLength, limit, anchor, lanes = { before: 0, after: 0 }) {
    if (nextLength > limit) return [];
    const preferred = start - leadingGrowth(nextLength - length, lanes.before, lanes.after, anchor);
    const low = Math.max(0, Math.min(start, start + length - nextLength));
    const high = Math.min(limit - nextLength, Math.max(start, start + length - nextLength));
    const starts = [];
    for (let value = low; value <= high; value += 1) starts.push(value);
    // Ties keep the extra cell on the right or bottom.
    return starts.sort((left, right) => (
      Math.abs(left - preferred) - Math.abs(right - preferred) || right - left
    ));
  }

  // Index of the cell in `cells` nearest `origin` by straight-line distance.
  // `compareTies(candidate, best)` returns a negative number when a candidate
  // at the same distance should win; by default the earlier cell wins.
  function nearestCellIndex(cells, origin, compareTies = () => 0) {
    let bestIndex = -1;
    let bestDistance = Infinity;
    cells.forEach((cell, index) => {
      const distance = (cell.x - origin.x) ** 2 + (cell.y - origin.y) ** 2;
      if (distance < bestDistance
        || (distance === bestDistance && compareTies(cell, cells[bestIndex]) < 0)) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    return bestIndex;
  }

  /**
   * The free cell nearest `origin`, or null when none is free. `occupied` holds
   * position keys for shortcuts and both visible widget footprints. Among
   * cells at the same distance, the origin's row wins, then the closest row,
   * then rows below over rows above, then the right side over the left, so a
   * copy lands beside its original when it can and after it in reading order.
   */
  function nearestFreeCell(origin, occupied, bounds) {
    const free = [];
    for (let y = 0; y < bounds.rows; y += 1) {
      for (let x = 0; x < bounds.columns; x += 1) {
        if (!occupied.has(positionKey(x, y))) free.push({ x, y });
      }
    }
    const index = nearestCellIndex(free, origin, (candidate, best) => {
      const rank = ({ x, y }) => [
        Math.abs(y - origin.y),
        y < origin.y ? 1 : 0,
        x < origin.x ? 1 : 0
      ];
      const [a, b] = [rank(candidate), rank(best)];
      return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    });
    return index < 0 ? null : free[index];
  }

  // Shortcuts on a blocked cell (a widget) or outside the grid take the nearest
  // free cell by straight-line distance from where they were, in on-screen
  // reading order, with reading order also breaking ties. Widget resizes and
  // grid shrinks share this, so both move shortcuts the same way.
  function relocateTilesToNearest(tiles, blockedCells, bounds) {
    const inside = (tile) => tile.x >= 0 && tile.y >= 0
      && tile.x < bounds.columns && tile.y < bounds.rows;
    const displaced = tiles
      .filter((tile) => !inside(tile) || blockedCells.has(positionKey(tile.x, tile.y)))
      .sort((left, right) => left.y - right.y || left.x - right.x);
    const moving = new Set(displaced);
    const occupied = new Set(blockedCells);
    for (const tile of tiles) {
      if (!moving.has(tile)) occupied.add(positionKey(tile.x, tile.y));
    }
    const free = [];
    for (let y = 0; y < bounds.rows; y += 1) {
      for (let x = 0; x < bounds.columns; x += 1) {
        if (!occupied.has(positionKey(x, y))) free.push({ x, y });
      }
    }
    if (free.length < displaced.length) return null;
    // Keyed by tile object, not ID, so a record with a repeated ID cannot
    // drag a staying twin along with a displaced tile.
    const destinations = new Map();
    for (const tile of displaced) {
      destinations.set(tile, free.splice(nearestCellIndex(free, tile), 1)[0]);
    }
    const changedTiles = [];
    const nextTiles = tiles.map((tile) => {
      const destination = destinations.get(tile);
      if (!destination) return { ...tile };
      const moved = { ...tile, ...destination };
      changedTiles.push(moved);
      return moved;
    });
    return { tiles: nextTiles, changedTiles };
  }

  // The other widget's clean moves out of `rectangle`'s way: straight slides
  // that clear it and stay on the grid, never diagonal and never resized.
  // Slides along the axis that grew come first, so repeated steps keep pushing
  // the widget the same way, one cell further each time, until the grid edge
  // stops it; only then does it try the other axis. Shorter slides break ties.
  function peerSlides(peer, rectangle, bounds, axis) {
    const slides = [
      { direction: "right", dx: rectangle.x + rectangle.width - peer.x, dy: 0 },
      { direction: "left", dx: rectangle.x - (peer.x + peer.width), dy: 0 },
      { direction: "down", dx: 0, dy: rectangle.y + rectangle.height - peer.y },
      { direction: "up", dx: 0, dy: rectangle.y - (peer.y + peer.height) }
    ];
    return slides
      .map((slide) => ({ ...slide, distance: Math.abs(slide.dx + slide.dy) }))
      .filter(({ dx, dy }) => peer.x + dx >= 0 && peer.x + peer.width + dx <= bounds.columns
        && peer.y + dy >= 0 && peer.y + peer.height + dy <= bounds.rows)
      .sort((left, right) => (
        (axis ? Number((left.dx !== 0) !== (axis === "x")) - Number((right.dx !== 0) !== (axis === "x")) : 0)
        || left.distance - right.distance
      ));
  }

  /**
   * Resizes a visible widget from its committed rectangle. `peer` is the other
   * widget's rectangle ({ enabled, x, y, width, height }) or null.
   * Returns `{ widget, peer, push, tiles, changedTiles }`, where `peer` is the
   * other widget's rectangle after the resize (the given one when it stays)
   * and `push` is null or `{ direction, distance }`, or `{ blocked }` where
   * blocked is:
   * - "edge": the size exceeds the grid.
   * - "peer": every position for the new size overlaps the other widget, and
   *   the other widget has no clean move out of the way.
   * - "space": too few free cells for the shortcuts both widgets would cover.
   *
   * The widget grows away from the other widget when it can. Only when every
   * position overlaps it does the other widget slide, as a whole, straight out
   * of the way. Shortcuts are placed last, around both widgets.
   */
  function prepareWidgetResize(tiles, widget, size, peer, bounds, anchor) {
    const visiblePeer = peer?.enabled ? peer : null;
    const taken = new Set(tiles.map((tile) => positionKey(tile.x, tile.y)));
    if (visiblePeer) {
      for (const key of rectangleCellKeys(visiblePeer, visiblePeer.width, visiblePeer.height)) taken.add(key);
    }
    const lanes = (axis, growth) => ({
      before: emptyLanes(widget, axis, -1, taken, bounds, Math.max(0, growth)),
      after: emptyLanes(widget, axis, 1, taken, bounds, Math.max(0, growth))
    });
    const xs = resizeAxisStarts(widget.x, widget.width, size.width, bounds.columns, anchor.x,
      lanes("x", size.width - widget.width));
    const ys = resizeAxisStarts(widget.y, widget.height, size.height, bounds.rows, anchor.y,
      lanes("y", size.height - widget.height));
    if (!xs.length || !ys.length) return { blocked: "edge" };
    const peerArea = visiblePeer ? visiblePeer.width * visiblePeer.height : 0;
    // Room does not depend on placement: every candidate has the same area and
    // avoids the other widget, so the free cells left over always equal the
    // grid minus both widgets minus all shortcuts.
    if (tiles.length + size.width * size.height + peerArea > bounds.columns * bounds.rows) {
      return { blocked: "space" };
    }
    const candidates = [];
    xs.forEach((x, xRank) => ys.forEach((y, yRank) => candidates.push({ x, y, rank: xRank + yRank })));
    candidates.sort((left, right) => left.rank - right.rank);
    const rectangles = candidates.map(({ x, y }) => ({ ...widget, x, y, width: size.width, height: size.height }));
    const overlapsPeer = (rectangle) => Boolean(visiblePeer) && rectanglesOverlap(
      rectangle, rectangle.width, rectangle.height,
      visiblePeer, visiblePeer.width, visiblePeer.height
    );
    let placed = rectangles.find((rectangle) => !overlapsPeer(rectangle));
    let nextPeer = visiblePeer;
    let push = null;
    if (!placed) {
      // With both or neither axis grown, distance alone decides.
      const grewX = size.width > widget.width;
      const grewY = size.height > widget.height;
      const axis = grewX === grewY ? null : grewX ? "x" : "y";
      for (const rectangle of rectangles) {
        const [slide] = peerSlides(visiblePeer, rectangle, bounds, axis);
        if (!slide) continue;
        placed = rectangle;
        nextPeer = { ...visiblePeer, x: visiblePeer.x + slide.dx, y: visiblePeer.y + slide.dy };
        push = { direction: slide.direction, distance: slide.distance };
        break;
      }
      if (!placed) return { blocked: "peer" };
    }
    const cells = rectangleCellKeys(placed, size.width, size.height);
    const peerCells = nextPeer ? rectangleCellKeys(nextPeer, nextPeer.width, nextPeer.height) : new Set();
    const relocated = relocateTilesToNearest(tiles, new Set([...cells, ...peerCells]), bounds);
    // Unreachable after the area check above; kept so a future change to it
    // cannot return a partial result.
    if (!relocated) return { blocked: "space" };
    return { widget: placed, peer: push ? nextPeer : peer, push, ...relocated };
  }

  /**
   * Resizes a visible widget by dragging one edge or one corner, with the
   * opposite edges pinned. `edges` gives the cell line each dragged edge
   * should reach: `left` and `right` are column lines from 0 to the grid's
   * column count, `top` and `bottom` row lines. Edges left out stay put.
   * `minimum` is `{ width, height }`. Each dragged edge stops at the grid edge
   * and at the widget's minimum size.
   *
   * The other widget (`peer`, `{ enabled, x, y, width, height }` or null)
   * moves out of the way but never changes size. It first slides along the
   * drag, staying against the dragged edge. Once that would take it off the
   * grid, it goes to the nearest place that clears the widget instead, where
   * each shortcut it would cover counts as one more cell of distance. Its
   * place depends only on the edges given, so dragging back undoes a move.
   * Only when no place on the grid fits it does the dragged edge stop at it.
   *
   * Returns `{ widget, peer, push, stop, tiles, changedTiles }`. `peer` is the
   * other widget's rectangle after the resize (the given one when it stays),
   * `push` is null, "along" or "relocate", and `stop` is "peer" when the other
   * widget cut the drag short and null otherwise. Shortcuts either widget
   * covers move to the nearest empty cells, as for every resize. Returns
   * `{ blocked: "space" }` when the grid has too few empty cells for them.
   */
  function prepareWidgetEdgeResize(tiles, widget, edges, peer, bounds, minimum) {
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const right = widget.x + widget.width;
    const bottom = widget.y + widget.height;
    const next = {
      left: edges.left === undefined ? widget.x : clamp(edges.left, 0, right - minimum.width),
      right: edges.right === undefined ? right : clamp(edges.right, widget.x + minimum.width, bounds.columns),
      top: edges.top === undefined ? widget.y : clamp(edges.top, 0, bottom - minimum.height),
      bottom: edges.bottom === undefined ? bottom : clamp(edges.bottom, widget.y + minimum.height, bounds.rows)
    };
    // Each edge above is clamped against the other edge's old place. When a
    // caller moves both edges of an axis, clamp the far one against the near
    // one's new place too, so the widget never ends up below its minimum.
    if (edges.left !== undefined && edges.right !== undefined) {
      next.right = clamp(edges.right, next.left + minimum.width, bounds.columns);
    }
    if (edges.top !== undefined && edges.bottom !== undefined) {
      next.bottom = clamp(edges.bottom, next.top + minimum.height, bounds.rows);
    }
    const toRectangle = ({ left, right: end, top, bottom: foot }) => ({
      ...widget, x: left, y: top, width: end - left, height: foot - top
    });
    const visiblePeer = peer?.enabled ? peer : null;
    const overlaps = (rectangle, other) => rectanglesOverlap(
      { ...rectangle, enabled: true }, rectangle.width, rectangle.height,
      { ...other, enabled: true }, other.width, other.height
    );
    const onGrid = (rectangle) => rectangle.x >= 0 && rectangle.y >= 0
      && rectangle.x + rectangle.width <= bounds.columns && rectangle.y + rectangle.height <= bounds.rows;
    let placed = toRectangle(next);
    let nextPeer = visiblePeer;
    let push = null;
    let stop = null;
    if (visiblePeer && overlaps(placed, visiblePeer)) {
      const peerRight = visiblePeer.x + visiblePeer.width;
      const peerBottom = visiblePeer.y + visiblePeer.height;
      const clears = (rectangle) => onGrid(rectangle) && !overlaps(placed, rectangle);
      // The widgets never overlap, so the other one lies past the widget
      // along each axis a dragged edge crossed onto it. Sliding it just far
      // enough to sit against the new edge keeps it next to the widget; a
      // corner tries both axes, and the shorter slide wins.
      const slides = [
        edges.right !== undefined && visiblePeer.x >= right && { dx: placed.x + placed.width - visiblePeer.x, dy: 0 },
        edges.left !== undefined && peerRight <= widget.x && { dx: placed.x - peerRight, dy: 0 },
        edges.bottom !== undefined && visiblePeer.y >= bottom && { dx: 0, dy: placed.y + placed.height - visiblePeer.y },
        edges.top !== undefined && peerBottom <= widget.y && { dx: 0, dy: placed.y - peerBottom }
      ]
        .filter(Boolean)
        .map(({ dx, dy }) => ({ ...visiblePeer, x: visiblePeer.x + dx, y: visiblePeer.y + dy }))
        .filter(clears)
        .sort((left, rightSlide) => (
          Math.abs(left.x - visiblePeer.x) + Math.abs(left.y - visiblePeer.y)
          - Math.abs(rightSlide.x - visiblePeer.x) - Math.abs(rightSlide.y - visiblePeer.y)
        ));
      if (slides.length) {
        nextPeer = slides[0];
        push = "along";
      } else {
        const relocated = nearestPeerPlace(visiblePeer, tiles, bounds, clears);
        if (relocated) {
          nextPeer = relocated;
          push = "relocate";
        }
      }
      if (!push) {
        stop = "peer";
        // No place on the grid fits the other widget, so a dragged edge that
        // crosses onto its side stops at its near edge. A corner can stop on
        // either axis or both; the largest result that clears it wins, so
        // the edge that has room keeps following the pointer.
        const xStop = edges.left !== undefined && peerRight <= widget.x ? { left: Math.max(next.left, peerRight) }
          : edges.right !== undefined && visiblePeer.x >= right ? { right: Math.min(next.right, visiblePeer.x) }
            : null;
        const yStop = edges.top !== undefined && peerBottom <= widget.y ? { top: Math.max(next.top, peerBottom) }
          : edges.bottom !== undefined && visiblePeer.y >= bottom ? { bottom: Math.min(next.bottom, visiblePeer.y) }
            : null;
        const candidates = [xStop, yStop, xStop && yStop ? { ...xStop, ...yStop } : null]
          .filter(Boolean)
          .map((change) => toRectangle({ ...next, ...change }))
          // A stop that would pull the edge past the opposite one, or under
          // the smallest size, is no stop at all.
          .filter((rectangle) => rectangle.width >= minimum.width && rectangle.height >= minimum.height)
          .filter((rectangle) => !overlaps(rectangle, visiblePeer));
        // Unreachable while the two widgets never overlap; kept so a damaged
        // layout keeps the widget's own size instead of covering the other one.
        placed = candidates.reduce((best, rectangle) => (
          !best || rectangle.width * rectangle.height > best.width * best.height ? rectangle : best
        ), null) || { ...widget };
      }
    }
    const peerArea = visiblePeer ? visiblePeer.width * visiblePeer.height : 0;
    if (tiles.length + placed.width * placed.height + peerArea > bounds.columns * bounds.rows) {
      return { blocked: "space" };
    }
    const blocked = rectangleCellKeys({ ...placed, enabled: true }, placed.width, placed.height);
    if (nextPeer) {
      for (const key of rectangleCellKeys(nextPeer, nextPeer.width, nextPeer.height)) blocked.add(key);
    }
    const relocated = relocateTilesToNearest(tiles, blocked, bounds);
    // Unreachable after the area check above.
    if (!relocated) return { blocked: "space" };
    return { widget: placed, peer: push ? nextPeer : peer, push, stop, ...relocated };
  }

  // Where the other widget goes when sliding it along the drag no longer
  // fits, among the places `clears` accepts: the lowest straight-line
  // distance from its own place plus one cell for each shortcut it would
  // cover, so it takes a slightly farther place over moving a row of
  // shortcuts, but does not cross the board to find an empty one. Ties go to
  // the nearer place, then to on-screen reading order.
  function nearestPeerPlace(peer, tiles, bounds, clears) {
    const taken = new Set(tiles.map((tile) => positionKey(tile.x, tile.y)));
    let best = null;
    for (let y = 0; y + peer.height <= bounds.rows; y += 1) {
      for (let x = 0; x + peer.width <= bounds.columns; x += 1) {
        const place = { ...peer, x, y };
        if (!clears(place)) continue;
        const distance = Math.hypot(x - peer.x, y - peer.y);
        let covered = 0;
        for (const key of rectangleCellKeys({ ...place, enabled: true }, place.width, place.height)) {
          if (taken.has(key)) covered += 1;
        }
        const cost = distance + covered;
        if (!best || cost < best.cost - 1e-9
            || (Math.abs(cost - best.cost) < 1e-9 && distance < best.distance - 1e-9)) {
          best = { place, distance, cost };
        }
      }
    }
    return best?.place || null;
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

  // Undo for widget moves and resizes works on positions and sizes only, so it
  // never reverts a shortcut's title, Notes text, or provider settings.
  function widgetLayoutSnapshot({ tiles, searchWidget, notesWidget }, { columns, rows }) {
    return {
      columns,
      rows,
      tiles: new Map(tiles.map((tile) => [tile.id, { x: tile.x, y: tile.y }])),
      search: {
        enabled: searchWidget.enabled, x: searchWidget.x, y: searchWidget.y, width: searchWidget.width
      },
      notes: {
        enabled: notesWidget.enabled, x: notesWidget.x, y: notesWidget.y,
        width: notesWidget.width, height: notesWidget.height
      }
    };
  }

  function sameFields(a, b) {
    return Boolean(a && b) && Object.keys(a).every((key) => a[key] === b[key]);
  }

  function sameWidgetLayout(a, b) {
    return a.columns === b.columns && a.rows === b.rows
      && sameFields(a.search, b.search) && sameFields(a.notes, b.notes)
      && a.tiles.size === b.tiles.size
      && [...a.tiles].every(([id, position]) => sameFields(position, b.tiles.get(id)));
  }

  // What an action moved besides the widget it acted on.
  function widgetLayoutSideEffects(kind, before, after) {
    const peer = kind === "notes" ? "search" : "notes";
    let shortcutsMoved = 0;
    for (const [id, position] of before.tiles) {
      if (!sameFields(position, after.tiles.get(id))) shortcutsMoved += 1;
    }
    return { peerMoved: !sameFields(before[peer], after[peer]), shortcutsMoved };
  }

  // Shortcuts whose cell changed between two snapshots. A shortcut missing
  // from either side was added or deleted, not moved. `excludedIds` are the
  // ones the user dragged.
  function movedShortcutIds(before, after, excludedIds = []) {
    const excluded = new Set(excludedIds);
    const moved = [];
    for (const [id, position] of before.tiles) {
      const next = after.tiles.get(id);
      if (next && !excluded.has(id) && !sameFields(position, next)) moved.push(id);
    }
    return moved;
  }

  // What a grid resize changed that the user can see: moved shortcuts, and
  // visible widgets it moved or shrank. A hidden widget's stored rectangle is
  // clamped too, but that is not worth an Undo on its own.
  function gridResizeSideEffects(before, after) {
    let shortcutsMoved = 0;
    for (const [id, position] of before.tiles) {
      if (!sameFields(position, after.tiles.get(id))) shortcutsMoved += 1;
    }
    const movedWidgets = [];
    const shrunkWidgets = [];
    for (const kind of ["search", "notes"]) {
      const was = before[kind];
      const now = after[kind];
      if (!was.enabled && !now.enabled) continue;
      if (now.width < was.width || now.height < was.height) shrunkWidgets.push(kind);
      else if (!sameFields(was, now)) movedWidgets.push(kind);
    }
    return { shortcutsMoved, movedWidgets, shrunkWidgets };
  }

  function restoreWidgetLayout({ tiles, searchWidget, notesWidget }, snapshot) {
    return {
      tiles: tiles.map((tile) => ({ ...tile, ...snapshot.tiles.get(tile.id) })),
      searchWidget: { ...searchWidget, ...snapshot.search },
      notesWidget: { ...notesWidget, ...snapshot.notes }
    };
  }

  return Object.freeze({
    DEFAULT_NOTES_CUSTOM_COLOR,
    DEFAULT_NOTES_WIDGET_HEIGHT,
    DEFAULT_NOTES_WIDGET_WIDTH,
    MAX_NOTES_TEXT_LENGTH,
    MIN_NOTES_WIDGET_SIZE,
    NOTES_TEXT_SIZES,
    createDefaultNotesWidget,
    findRectanglePlacement,
    gridResizeSideEffects,
    movedShortcutIds,
    nearestFreeCell,
    normalizeNotesLayout,
    notesCellKeys,
    notesWidgetSize,
    placementBlocker,
    prepareNotesDrop,
    prepareWidgetEdgeResize,
    prepareWidgetResize,
    profileLayoutHasSpace,
    rectangleCellKeys,
    rectangleFits,
    rectanglesOverlap,
    relocateTilesToNearest,
    restoreWidgetLayout,
    sameWidgetLayout,
    sanitizeNotesWidget,
    swapCells,
    swapCoveredTiles,
    widgetLayoutSideEffects,
    widgetLayoutSnapshot
  });
}));
