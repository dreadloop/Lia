const test = require("node:test");
const assert = require("node:assert/strict");
const layout = require("../widget-layout-policy.js");
const search = require("../search-policy.js");

const bounds = { columns: 11, rows: 7 };
const NOTES = { x: "start", y: "start" };
const SEARCH = { x: "center", y: "start" };

function notes(x, y, width = 3, height = 3) {
  return { ...layout.createDefaultNotesWidget(bounds), enabled: true, x, y, width, height };
}

function searchRect(x, y, width = 5) {
  return { enabled: true, x, y, width, height: 1 };
}

function cells(widget) {
  return layout.rectangleCellKeys(widget, widget.width, widget.height);
}

function rect(result) {
  const { x, y, width, height } = result.widget;
  return { x, y, width, height };
}

test("sizes missing from older records sanitize to 5×1 and 3×3", () => {
  assert.equal(search.sanitizeSearchWidget({ x: 3, y: 2 }, bounds).width, 5);
  const legacyNotes = layout.sanitizeNotesWidget({ x: 0, y: 2 }, bounds);
  assert.deepEqual([legacyNotes.width, legacyNotes.height], [3, 3]);
  assert.equal(search.searchCellKeys({ enabled: true, x: 0, y: 0 }).size, 5);
  assert.equal(layout.notesCellKeys({ enabled: true, x: 0, y: 0 }).size, 9);
});

test("stored sizes are bounded by the minimum and the grid", () => {
  for (const [width, expected] of [[4, 4], [11, 11], [3, 4], [40, 11], ["7", 7], [true, 5], [6.5, 5]]) {
    assert.equal(search.sanitizeSearchWidget({ width }, bounds).width, expected, `width ${width}`);
  }
  const notes = layout.sanitizeNotesWidget({ width: 1, height: 30, x: 10, y: 10 }, bounds);
  assert.deepEqual([notes.width, notes.height, notes.x, notes.y], [2, 7, 9, 0]);
  // A grid narrower than the minimum keeps the minimum; layout checks refuse it.
  assert.equal(search.sanitizeSearchWidget({ width: 9 }, { columns: 3, rows: 2 }).width, 4);
  const wide = search.sanitizeSearchWidget({ width: 9, x: 6 }, bounds);
  assert.deepEqual([wide.width, wide.x], [9, 2]);
});

test("Notes grows right and down from its top-left corner", () => {
  const result = layout.prepareWidgetResize([], notes(2, 1), { width: 5, height: 4 }, null, bounds, NOTES);
  assert.deepEqual(rect(result), { x: 2, y: 1, width: 5, height: 4 });
  const smaller = layout.prepareWidgetResize([], notes(2, 1), { width: 2, height: 2 }, null, bounds, NOTES);
  assert.deepEqual(rect(smaller), { x: 2, y: 1, width: 2, height: 2 });
});

test("growth turns toward the open side at the grid edge and at the other widget", () => {
  const atEdge = layout.prepareWidgetResize([], notes(8, 4), { width: 4, height: 4 }, null, bounds, NOTES);
  assert.deepEqual(rect(atEdge), { x: 7, y: 3, width: 4, height: 4 });

  // Turning toward open space wins over moving the other widget.
  const besideSearch = layout.prepareWidgetResize([], notes(1, 1), { width: 4, height: 3 }, searchRect(4, 1), bounds, NOTES);
  assert.deepEqual(rect(besideSearch), { x: 0, y: 1, width: 4, height: 3 });
  assert.equal(besideSearch.push, null);
  assert.deepEqual(besideSearch.peer, searchRect(4, 1));
});

test("a widget with nowhere else to grow slides the other one straight out of the way", () => {
  const tiles = [
    { id: "under-notes", x: 3, y: 2 },
    { id: "under-search", x: 8, y: 1 },
    { id: "far", x: 10, y: 6 }
  ];
  const result = layout.prepareWidgetResize(tiles, notes(0, 1), { width: 4, height: 3 }, searchRect(3, 1), bounds, NOTES);
  assert.deepEqual(rect(result), { x: 0, y: 1, width: 4, height: 3 });
  assert.deepEqual(result.push, { direction: "right", distance: 1 });
  assert.deepEqual(result.peer, searchRect(4, 1));
  // Shortcuts under either widget's new place move; nothing else does.
  assert.deepEqual(result.changedTiles.map((tile) => tile.id).sort(), ["under-notes", "under-search"]);
  const taken = new Set([...cells(result.widget), ...cells(result.peer)]);
  assert.ok(result.tiles.every((tile) => !taken.has(`${tile.x}:${tile.y}`)));
  assert.deepEqual(result.tiles.find((tile) => tile.id === "far"), tiles[2]);
});

test("the other widget keeps sliding the way the widget grew, then tries the other axis", () => {
  // Growing taller into Search: down and right are both one cell, and down wins.
  const taller = layout.prepareWidgetResize([], notes(0, 0), { width: 3, height: 4 }, searchRect(2, 3), bounds, NOTES);
  assert.deepEqual(taller.push, { direction: "down", distance: 1 });
  assert.deepEqual(taller.peer, searchRect(2, 4));
  // Growing wider into a Search that spans the rest of the row: it can't move
  // sideways, so it moves down.
  const wider = layout.prepareWidgetResize([], notes(0, 0), { width: 4, height: 3 }, searchRect(3, 2, 8), bounds, NOTES);
  assert.deepEqual(wider.push, { direction: "down", distance: 1 });
  assert.deepEqual(wider.peer, searchRect(3, 3, 8));
  // Search, which grows from its center, widening into Notes step by step:
  // Notes moves one cell further right each step, even where one cell down
  // would be shorter, until the grid edge stops it. Only then does it go down.
  const pushes = [5, 6, 7, 8, 9, 10].map((width) => layout.prepareWidgetResize(
    [], searchRect(0, 2, 4), { width, height: 1 }, notes(4, 2, 2, 2), bounds, SEARCH
  ).push);
  assert.deepEqual(pushes, [1, 2, 3, 4, 5].map((distance) => ({ direction: "right", distance }))
    .concat({ direction: "down", distance: 1 }));
  // Narrower but taller: the axis that grew wins, not the one that merely
  // changed.
  const wide = { columns: 12, rows: 7 };
  const reshaped = layout.prepareWidgetResize([], notes(0, 0), { width: 2, height: 5 }, searchRect(0, 3, 4), wide, NOTES);
  assert.deepEqual(reshaped.push, { direction: "down", distance: 2 });
});

test("a size is blocked when the other widget has no clean move", () => {
  // Both fit in the grid, but the other widget can't slide right, left,
  // down, or up without leaving it.
  const tight = { columns: 7, rows: 3 };
  const peer = { enabled: true, x: 3, y: 0, width: 4, height: 2 };
  assert.deepEqual(
    layout.prepareWidgetResize([], notes(0, 0), { width: 4, height: 3 }, peer, tight, NOTES),
    { blocked: "peer" }
  );
  // A hidden widget is never in the way and never moves.
  const hidden = layout.prepareWidgetResize([], notes(0, 0), { width: 4, height: 3 }, { ...peer, enabled: false }, tight, NOTES);
  assert.equal(hidden.push, null);
  assert.equal(hidden.peer.enabled, false);
});

test("Search grows evenly from its center, then toward the open side", () => {
  const widths = [6, 7, 8].map((width) => rect(
    layout.prepareWidgetResize([], searchRect(3, 2), { width, height: 1 }, null, bounds, SEARCH)
  ));
  assert.deepEqual(widths.map(({ x, width }) => [x, width]), [[3, 6], [2, 7], [2, 8]]);

  const nearEdge = layout.prepareWidgetResize([], searchRect(0, 2), { width: 7, height: 1 }, null, bounds, SEARCH);
  assert.deepEqual([nearEdge.widget.x, nearEdge.widget.width], [0, 7]);

  const besideNotes = layout.prepareWidgetResize([], searchRect(3, 2), { width: 7, height: 1 }, notes(0, 0), bounds, SEARCH);
  assert.deepEqual([besideNotes.widget.x, besideNotes.widget.width], [3, 7]);
});

test("covered shortcuts move to the nearest empty cells and nothing else moves", () => {
  // Notes is on the top row, so it has no empty row above to grow into.
  const tiles = [
    { id: "covered-b", x: 4, y: 3 },
    { id: "covered-a", x: 3, y: 3 },
    { id: "neighbor", x: 3, y: 4 },
    { id: "far", x: 10, y: 0 }
  ];
  const grown = layout.prepareWidgetResize(tiles, notes(2, 0), { width: 3, height: 4 }, null, bounds, NOTES);
  // Only (3,3) and (4,3) are newly covered. In reading order each takes the
  // closest free cell, and the shortcut already at (3,4) stays put.
  const byId = Object.fromEntries(grown.tiles.map((tile) => [tile.id, `${tile.x},${tile.y}`]));
  assert.deepEqual(byId, { "covered-a": "2,4", "covered-b": "5,3", neighbor: "3,4", far: "10,0" });
  assert.deepEqual(grown.changedTiles.map((tile) => tile.id).sort(), ["covered-a", "covered-b"]);
  assert.ok(grown.tiles.every((tile) => !cells(grown.widget).has(`${tile.x}:${tile.y}`)));
});

test("growth fills completely empty rows and columns before moving shortcuts", () => {
  // Two empty rows above Notes, shortcuts in the rows below. Each step grows
  // into the empty rows first, then down, and the top edge never moves back.
  const below = [];
  for (let x = 2; x < 5; x += 1) for (let y = 5; y < 7; y += 1) below.push({ id: `${x}:${y}`, x, y });
  const steps = [4, 5, 6, 7].map((height) => layout.prepareWidgetResize(
    below, notes(2, 2), { width: 3, height }, null, bounds, NOTES
  ));
  assert.deepEqual(steps.map((step) => [step.widget.y, step.changedTiles.length]), [[1, 0], [0, 0], [0, 3], [0, 6]]);

  // A row with one shortcut is not empty, so Notes grows down as usual.
  const oneAbove = [...below, { id: "above", x: 3, y: 1 }];
  assert.equal(layout.prepareWidgetResize(oneAbove, notes(2, 2), { width: 3, height: 4 }, null, bounds, NOTES).widget.y, 2);

  // When the usual side is already empty, nothing changes: Notes grows down.
  assert.equal(layout.prepareWidgetResize([], notes(2, 2), { width: 3, height: 4 }, null, bounds, NOTES).widget.y, 2);

  // Search grows into empty cells on its left before covering shortcuts on
  // its right, and splits evenly where both sides are empty.
  const right = [8, 9, 10].map((x) => ({ id: `r${x}`, x, y: 2 }));
  const leftward = layout.prepareWidgetResize(right, searchRect(3, 2), { width: 7, height: 1 }, null, bounds, SEARCH);
  assert.deepEqual([leftward.widget.x, leftward.changedTiles.length], [1, 0]);
  assert.equal(layout.prepareWidgetResize([], searchRect(3, 2), { width: 7, height: 1 }, null, bounds, SEARCH).widget.x, 2);
});

test("a size that needs more empty cells than the grid has is blocked", () => {
  const small = { columns: 4, rows: 3 };
  const widget = { ...notes(0, 0, 2, 2) };
  const tiles = [];
  for (let y = 0; y < 3; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      if (x >= 2 || y >= 2) tiles.push({ id: `${x}-${y}`, x, y });
    }
  }
  assert.deepEqual(
    layout.prepareWidgetResize(tiles, widget, { width: 3, height: 2 }, null, small, NOTES),
    { blocked: "space" }
  );
  assert.deepEqual(
    layout.prepareWidgetResize([], widget, { width: 5, height: 2 }, null, small, NOTES),
    { blocked: "edge" }
  );
});

function sizeMessages() {
  const { loadFunctions } = require("./app-source-helper.cjs");
  return loadFunctions(["widgetSizeBlockedMessage", "widgetSizePushPhrase", "widgetSizeMovesMessage"], {
    widgetSizeEditors: { notes: { name: "Notes", peerName: "Search" }, search: { name: "Search", peerName: "Notes" } },
    WIDGET_SIZE_GROWTH: { width: "wider", height: "taller" },
    WIDGET_SIZE_EXTENT: { width: "wide", height: "tall" }
  }).policy;
}

test("the size status gives one reason for every disabled increase", () => {
  const { widgetSizeBlockedMessage: message } = sizeMessages();
  assert.equal(message("notes", {}), "");
  assert.equal(message("search", { width: "edge" }), "Search is as wide as the grid.");
  assert.equal(message("notes", { width: "edge", height: "edge" }), "Notes is as wide and tall as the grid.");
  assert.equal(message("notes", { width: "peer" }), "Notes can't get wider here because Search can't move.");
  // "Not enough", not "none left": a grid can have empty cells, just too few.
  assert.equal(
    message("notes", { width: "space", height: "space" }),
    "There aren't enough empty cells to make Notes wider or taller."
  );
  assert.equal(
    message("notes", { width: "peer", height: "space" }),
    "Notes can't get wider (Search can't move) or taller (not enough empty cells)."
  );
  assert.equal(
    message("notes", { width: "edge", height: "peer" }),
    "Notes is as wide as the grid. Notes can't get taller here because Search can't move."
  );
});

test("the size status says how many shortcuts move and where", () => {
  const { widgetSizeMovesMessage: moves } = sizeMessages();
  assert.equal(moves("notes", 0, null), "");
  assert.equal(moves("notes", 1, null), "Moves 1 shortcut to the outlined cell.");
  assert.equal(moves("notes", 3, null), "Moves 3 shortcuts to the outlined cells.");
  assert.equal(moves("search", 0, { direction: "right", distance: 1 }), "Moves Notes 1 cell right.");
  assert.equal(
    moves("notes", 2, { direction: "down", distance: 2 }),
    "Moves Search 2 cells down and 2 shortcuts."
  );
});

test("a crowded grid blocks a size wherever the widget could go", () => {
  // Whether the shortcuts fit is the same at every placement, so the first
  // candidate's answer stands. Five free cells cannot absorb the extra seven.
  const widget = notes(2, 2);
  const own = cells(widget);
  const free = new Set(["1:1", "1:2", "1:3", "1:4", "1:5"]);
  const tiles = [];
  for (let y = 0; y < bounds.rows; y += 1) {
    for (let x = 0; x < bounds.columns; x += 1) {
      const key = `${x}:${y}`;
      if (!own.has(key) && !free.has(key)) tiles.push({ id: key, x, y });
    }
  }
  for (const [x, y] of [[2, 2], [1, 1], [1, 2], [2, 1]]) {
    const moved = { ...widget, x, y, width: 4, height: 4 };
    const covered = tiles.filter((tile) => cells(moved).has(`${tile.x}:${tile.y}`)).length;
    const left = bounds.columns * bounds.rows - 16 - (tiles.length - covered);
    assert.ok(left < covered, `placement ${x},${y}`);
  }
  assert.deepEqual(
    layout.prepareWidgetResize(tiles, widget, { width: 4, height: 4 }, null, bounds, NOTES),
    { blocked: "space" }
  );
});

test("shortcuts outside the grid or on blocked cells take the nearest free cell", () => {
  const bounds = { columns: 3, rows: 2 };
  const tiles = [
    { id: "off", x: 3, y: 0 },
    { id: "covered", x: 0, y: 1 },
    { id: "stays", x: 2, y: 0 }
  ];
  const result = layout.relocateTilesToNearest(tiles, new Set(["0:0", "0:1"]), bounds);
  assert.deepEqual(result.tiles.map(({ id, x, y }) => [id, x, y]),
    [["off", 2, 1], ["covered", 1, 1], ["stays", 2, 0]]);
  assert.deepEqual(result.changedTiles.map((tile) => tile.id), ["off", "covered"]);
  // Too few free cells moves nothing.
  assert.equal(layout.relocateTilesToNearest(tiles, new Set(["0:0", "0:1", "1:0", "1:1"]), bounds), null);
});

test("a displaced shortcut never drags another with the same ID along", () => {
  const result = layout.relocateTilesToNearest(
    [{ id: "a", x: 6, y: 0 }, { id: "a", x: 5, y: 0 }, { id: "c", x: 0, y: 0 }],
    new Set(),
    { columns: 6, rows: 2 }
  );
  assert.deepEqual(result.tiles.map(({ x, y }) => [x, y]), [[5, 1], [5, 0], [0, 0]]);
});

const NOTES_MINIMUM = { width: 2, height: 2 };
const SEARCH_MINIMUM = { width: 4, height: 1 };

test("an edge drag moves only the dragged edges and pins the others", () => {
  const right = layout.prepareWidgetEdgeResize([], notes(2, 1), { right: 8 }, null, bounds, NOTES_MINIMUM);
  assert.deepEqual(rect(right), { x: 2, y: 1, width: 6, height: 3 });
  assert.equal(right.stop, null);
  // The left and top edges move the widget's origin, and the corner moves both.
  const topLeft = layout.prepareWidgetEdgeResize([], notes(2, 1), { left: 0, top: 0 }, null, bounds, NOTES_MINIMUM);
  assert.deepEqual(rect(topLeft), { x: 0, y: 0, width: 5, height: 4 });
  const shrunk = layout.prepareWidgetEdgeResize([], notes(2, 1), { left: 3, bottom: 3 }, null, bounds, NOTES_MINIMUM);
  assert.deepEqual(rect(shrunk), { x: 3, y: 1, width: 2, height: 2 });
  // Search grows from either end, unlike the dialog, which grows it evenly.
  const leftEnd = layout.prepareWidgetEdgeResize([], searchRect(3, 2), { left: 1 }, null, bounds, SEARCH_MINIMUM);
  assert.deepEqual(rect(leftEnd), { x: 1, y: 2, width: 7, height: 1 });
});

test("a dragged edge stops at the minimum size and at the grid edge", () => {
  const tooSmall = layout.prepareWidgetEdgeResize([], notes(2, 1), { right: 2, top: 9 }, null, bounds, NOTES_MINIMUM);
  assert.deepEqual(rect(tooSmall), { x: 2, y: 2, width: 2, height: 2 });
  const pastEdges = layout.prepareWidgetEdgeResize([], notes(2, 1), { left: -4, bottom: 30 }, null, bounds, NOTES_MINIMUM);
  assert.deepEqual(rect(pastEdges), { x: 0, y: 1, width: 5, height: 6 });
  const search = layout.prepareWidgetEdgeResize([], searchRect(3, 2), { right: 5 }, null, bounds, SEARCH_MINIMUM);
  assert.deepEqual(rect(search), { x: 3, y: 2, width: 4, height: 1 });
  // The grid edge and the minimum are limits, not the other widget.
  assert.equal(pastEdges.stop, null);
});

test("moving both edges of an axis at once still keeps the minimum size", () => {
  const crossed = layout.prepareWidgetEdgeResize(
    [], { enabled: true, x: 2, y: 1, width: 3, height: 3 }, { left: 5, right: 4, top: 4, bottom: 2 },
    null, { columns: 8, rows: 6 }, NOTES_MINIMUM
  );
  assert.deepEqual(rect(crossed), { x: 3, y: 2, width: 2, height: 2 });
  const atGridEdge = layout.prepareWidgetEdgeResize(
    [], { enabled: true, x: 5, y: 1, width: 3, height: 3 }, { left: 9, right: 9 },
    null, { columns: 8, rows: 6 }, NOTES_MINIMUM
  );
  assert.deepEqual(rect(atGridEdge), { x: 6, y: 1, width: 2, height: 3 });
});

test("a dragged edge stops at the other widget, which never moves", () => {
  // Search sits to the right of Notes on Notes' second row.
  const peer = searchRect(7, 2);
  const result = layout.prepareWidgetEdgeResize([], notes(1, 1), { right: 10 }, peer, bounds, NOTES_MINIMUM);
  assert.deepEqual(rect(result), { x: 1, y: 1, width: 6, height: 3 });
  assert.equal(result.stop, "peer");
  // Short of it, the drag is not cut.
  assert.equal(layout.prepareWidgetEdgeResize([], notes(1, 1), { right: 7 }, peer, bounds, NOTES_MINIMUM).stop, null);
  // Search stops at Notes the same way.
  const search = layout.prepareWidgetEdgeResize([], searchRect(5, 2), { left: 0 }, notes(0, 1), bounds, SEARCH_MINIMUM);
  assert.deepEqual(rect(search), { x: 3, y: 2, width: 7, height: 1 });
  assert.equal(search.stop, "peer");
});

test("a corner that meets the other widget keeps following the pointer on the free axis", () => {
  // Search is below Notes and to its right: growing the corner down and right
  // would cover it, so the larger of the two stops wins.
  const peer = searchRect(5, 5);
  const result = layout.prepareWidgetEdgeResize([], notes(1, 1), { right: 9, bottom: 7 }, peer, bounds, NOTES_MINIMUM);
  assert.deepEqual(rect(result), { x: 1, y: 1, width: 8, height: 4 });
  assert.equal(result.stop, "peer");
  // Directly below Notes, only the bottom edge stops.
  const below = layout.prepareWidgetEdgeResize([], notes(1, 1), { right: 6, bottom: 7 }, searchRect(1, 5), bounds, NOTES_MINIMUM);
  assert.deepEqual(rect(below), { x: 1, y: 1, width: 5, height: 4 });
});

test("an edge drag moves covered shortcuts to the nearest empty cells", () => {
  const tiles = [
    { id: "covered", x: 5, y: 2 },
    { id: "beside", x: 6, y: 2 },
    { id: "far", x: 10, y: 6 }
  ];
  const result = layout.prepareWidgetEdgeResize(tiles, notes(2, 1), { right: 6 }, null, bounds, NOTES_MINIMUM);
  assert.deepEqual(result.changedTiles.map(({ id, x, y }) => [id, x, y]), [["covered", 6, 1]]);
  assert.ok(result.tiles.every((tile) => !cells(result.widget).has(`${tile.x}:${tile.y}`)));
  // Shrinking back moves nothing: each drag step starts from the saved layout.
  assert.deepEqual(
    layout.prepareWidgetEdgeResize(tiles, notes(2, 1), { right: 5 }, null, bounds, NOTES_MINIMUM).changedTiles,
    []
  );
});

test("an edge drag that needs more empty cells than the grid has is blocked", () => {
  const small = { columns: 4, rows: 3 };
  const tiles = [];
  for (let y = 0; y < 3; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      if (x >= 2 || y >= 2) tiles.push({ id: `${x}-${y}`, x, y });
    }
  }
  assert.deepEqual(
    layout.prepareWidgetEdgeResize(tiles, notes(0, 0, 2, 2), { right: 3 }, null, small, NOTES_MINIMUM),
    { blocked: "space" }
  );
});
