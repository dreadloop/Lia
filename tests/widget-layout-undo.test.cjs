const test = require("node:test");
const assert = require("node:assert/strict");
const layout = require("../widget-layout-policy.js");

const bounds = { columns: 11, rows: 7 };

function profile({ tiles = [], search = {}, notes = {} } = {}) {
  return {
    tiles: tiles.map(([id, x, y]) => ({ id, title: id, url: `https://${id}.example/`, image: "", x, y })),
    searchWidget: { enabled: true, mode: "search", engine: "google", x: 3, y: 6, width: 5, ...search },
    notesWidget: { enabled: true, text: "draft", colorMode: "default", x: 0, y: 0, width: 3, height: 3, ...notes }
  };
}

test("a layout snapshot keeps only positions, sizes, visibility, and grid dimensions", () => {
  const snapshot = layout.widgetLayoutSnapshot(profile({ tiles: [["a", 4, 1]] }), bounds);
  assert.deepEqual(snapshot.search, { enabled: true, x: 3, y: 6, width: 5 });
  assert.deepEqual(snapshot.notes, { enabled: true, x: 0, y: 0, width: 3, height: 3 });
  assert.deepEqual([...snapshot.tiles], [["a", { x: 4, y: 1 }]]);
  assert.deepEqual([snapshot.columns, snapshot.rows], [11, 7]);
});

test("layouts compare equal only when every position, size, and dimension matches", () => {
  const base = profile({ tiles: [["a", 4, 1], ["b", 5, 1]] });
  const snapshot = layout.widgetLayoutSnapshot(base, bounds);
  // Fields other than position and size do not count.
  const renamed = { ...base, tiles: base.tiles.map((tile) => ({ ...tile, title: "Renamed" })),
    notesWidget: { ...base.notesWidget, text: "other" } };
  assert.equal(layout.sameWidgetLayout(snapshot, layout.widgetLayoutSnapshot(renamed, bounds)), true);

  const differences = [
    profile({ tiles: [["a", 4, 2], ["b", 5, 1]] }),
    profile({ tiles: [["a", 4, 1]] }),
    profile({ tiles: [["a", 4, 1], ["c", 5, 1]] }),
    profile({ tiles: [["a", 4, 1], ["b", 5, 1]], notes: { height: 4 } }),
    profile({ tiles: [["a", 4, 1], ["b", 5, 1]], search: { enabled: false } })
  ];
  for (const changed of differences) {
    assert.equal(layout.sameWidgetLayout(snapshot, layout.widgetLayoutSnapshot(changed, bounds)), false);
  }
  assert.equal(layout.sameWidgetLayout(snapshot, layout.widgetLayoutSnapshot(base, { columns: 12, rows: 7 })), false);
});

test("side effects count moved shortcuts and a moved peer, not the widget acted on", () => {
  const before = layout.widgetLayoutSnapshot(profile({ tiles: [["a", 0, 3], ["b", 1, 3], ["c", 8, 0]] }), bounds);
  const after = layout.widgetLayoutSnapshot(profile({
    tiles: [["a", 3, 0], ["b", 3, 1], ["c", 8, 0]], notes: { height: 4 }, search: { x: 4 }
  }), bounds);
  assert.deepEqual(layout.widgetLayoutSideEffects("notes", before, after), { peerMoved: true, shortcutsMoved: 2 });
  // Seen from Search, the Notes resize is the peer's change.
  assert.deepEqual(layout.widgetLayoutSideEffects("search", before, after), { peerMoved: true, shortcutsMoved: 2 });
  const resizedOnly = layout.widgetLayoutSnapshot(profile({
    tiles: [["a", 0, 3], ["b", 1, 3], ["c", 8, 0]], notes: { width: 4 }
  }), bounds);
  assert.deepEqual(layout.widgetLayoutSideEffects("notes", before, resizedOnly), { peerMoved: false, shortcutsMoved: 0 });
});

test("restoring a snapshot reverts positions and sizes but keeps every other field", () => {
  const original = profile({ tiles: [["a", 0, 3]] });
  const snapshot = layout.widgetLayoutSnapshot(original, bounds);
  const current = profile({ tiles: [["a", 3, 0]], notes: { height: 4, text: "newer", colorMode: "yellow" },
    search: { x: 4, engine: "duckduckgo" } });
  current.tiles[0].title = "Renamed";
  const restored = layout.restoreWidgetLayout(current, snapshot);
  assert.deepEqual(restored.tiles, [{ ...current.tiles[0], x: 0, y: 3 }]);
  assert.deepEqual(restored.notesWidget, { ...current.notesWidget, height: 3 });
  assert.deepEqual(restored.searchWidget, { ...current.searchWidget, x: 3 });
});

test("grid resize side effects name moved shortcuts and moved or shrunk visible widgets", () => {
  const before = layout.widgetLayoutSnapshot(profile({
    tiles: [["a", 10, 0], ["b", 2, 4]], notes: { x: 7, width: 4 }, search: { x: 6 }
  }), bounds);
  const after = layout.widgetLayoutSnapshot(profile({
    tiles: [["a", 5, 4], ["b", 2, 4]], notes: { x: 6, width: 4 }, search: { x: 5, width: 4 }
  }), { columns: 10, rows: 7 });
  assert.deepEqual(layout.gridResizeSideEffects(before, after),
    { shortcutsMoved: 1, movedWidgets: ["notes"], shrunkWidgets: ["search"] });

  // A hidden widget's clamped rectangle is not a visible change.
  const hiddenBefore = layout.widgetLayoutSnapshot(profile({ notes: { enabled: false, x: 7, width: 4 },
    search: { enabled: false } }), bounds);
  const hiddenAfter = layout.widgetLayoutSnapshot(profile({ notes: { enabled: false, x: 6, width: 4 },
    search: { enabled: false } }), { columns: 10, rows: 7 });
  assert.deepEqual(layout.gridResizeSideEffects(hiddenBefore, hiddenAfter),
    { shortcutsMoved: 0, movedWidgets: [], shrunkWidgets: [] });
});
