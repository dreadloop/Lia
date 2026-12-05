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
  const result = layout.prepareWidgetResize([], notes(2, 1), { width: 5, height: 4 }, new Set(), bounds, NOTES);
  assert.deepEqual(rect(result), { x: 2, y: 1, width: 5, height: 4 });
  const smaller = layout.prepareWidgetResize([], notes(2, 1), { width: 2, height: 2 }, new Set(), bounds, NOTES);
  assert.deepEqual(rect(smaller), { x: 2, y: 1, width: 2, height: 2 });
});

test("growth turns toward the open side at the grid edge and at the other widget", () => {
  const atEdge = layout.prepareWidgetResize([], notes(8, 4), { width: 4, height: 4 }, new Set(), bounds, NOTES);
  assert.deepEqual(rect(atEdge), { x: 7, y: 3, width: 4, height: 4 });

  const peer = cells(searchRect(4, 1));
  const besideSearch = layout.prepareWidgetResize([], notes(1, 1), { width: 4, height: 3 }, peer, bounds, NOTES);
  assert.deepEqual(rect(besideSearch), { x: 0, y: 1, width: 4, height: 3 });

  const boxedIn = layout.prepareWidgetResize([], notes(0, 1), { width: 4, height: 3 }, cells(searchRect(3, 1)), bounds, NOTES);
  assert.deepEqual(boxedIn, { blocked: "peer" });
});

test("Search grows evenly from its center, then toward the open side", () => {
  const widths = [6, 7, 8].map((width) => rect(
    layout.prepareWidgetResize([], searchRect(3, 2), { width, height: 1 }, new Set(), bounds, SEARCH)
  ));
  assert.deepEqual(widths.map(({ x, width }) => [x, width]), [[3, 6], [2, 7], [2, 8]]);

  const nearEdge = layout.prepareWidgetResize([], searchRect(0, 2), { width: 7, height: 1 }, new Set(), bounds, SEARCH);
  assert.deepEqual([nearEdge.widget.x, nearEdge.widget.width], [0, 7]);

  const notesOnLeft = cells(notes(0, 0));
  const besideNotes = layout.prepareWidgetResize([], searchRect(3, 2), { width: 7, height: 1 }, notesOnLeft, bounds, SEARCH);
  assert.deepEqual([besideNotes.widget.x, besideNotes.widget.width], [3, 7]);
});

test("covered shortcuts move to the nearest empty cells and nothing else moves", () => {
  const tiles = [
    { id: "covered-b", x: 4, y: 4 },
    { id: "covered-a", x: 3, y: 4 },
    { id: "neighbor", x: 3, y: 5 },
    { id: "far", x: 10, y: 0 }
  ];
  const grown = layout.prepareWidgetResize(tiles, notes(2, 1), { width: 3, height: 4 }, new Set(), bounds, NOTES);
  // Only (3,4) and (4,4) are newly covered. In reading order each takes the
  // closest free cell, and the shortcut already at (3,5) stays put.
  const byId = Object.fromEntries(grown.tiles.map((tile) => [tile.id, `${tile.x},${tile.y}`]));
  assert.deepEqual(byId, { "covered-a": "2,5", "covered-b": "5,4", neighbor: "3,5", far: "10,0" });
  assert.deepEqual(grown.changedTiles.map((tile) => tile.id).sort(), ["covered-a", "covered-b"]);
  assert.ok(grown.tiles.every((tile) => !cells(grown.widget).has(`${tile.x},${tile.y}`)));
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
    layout.prepareWidgetResize(tiles, widget, { width: 3, height: 2 }, new Set(), small, NOTES),
    { blocked: "space" }
  );
  assert.deepEqual(
    layout.prepareWidgetResize([], widget, { width: 5, height: 2 }, new Set(), small, NOTES),
    { blocked: "edge" }
  );
});

function sizeMessages() {
  const { loadFunctions } = require("./app-source-helper.cjs");
  return loadFunctions(["widgetSizeBlockedMessage", "widgetSizeMovesMessage"], {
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
  assert.equal(message("notes", { width: "peer" }), "Notes can't get wider here because Search is in the way.");
  // "Not enough", not "none left": a grid can have empty cells, just too few.
  assert.equal(
    message("notes", { width: "space", height: "space" }),
    "Notes can't get wider or taller because the grid doesn't have enough empty cells."
  );
  assert.equal(
    message("notes", { width: "peer", height: "space" }),
    "Notes can't get wider (Search is in the way) or taller (not enough empty cells)."
  );
  assert.equal(
    message("notes", { width: "edge", height: "peer" }),
    "Notes is as wide as the grid. Notes can't get taller here because Search is in the way."
  );
});

test("the size status says how many shortcuts move and where", () => {
  const { widgetSizeMovesMessage: moves } = sizeMessages();
  assert.equal(moves(0), "");
  assert.equal(moves(1), "Moves 1 shortcut to the outlined cell.");
  assert.equal(moves(3), "Moves 3 shortcuts to the outlined cells.");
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
    layout.prepareWidgetResize(tiles, widget, { width: 4, height: 4 }, new Set(), bounds, NOTES),
    { blocked: "space" }
  );
});
