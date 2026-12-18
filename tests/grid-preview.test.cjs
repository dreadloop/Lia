const test = require("node:test");
const assert = require("node:assert/strict");
const { searchCellKeys } = require("../search-policy.js");
const { notesCellKeys } = require("../widget-layout-policy.js");
const { loadFunctions } = require("./app-source-helper.cjs");

const PREVIEW_FUNCTIONS = ["gridPreviewCoveredCells", "gridPreviewFreeCells", "gridPreviewLayout", "resizingWidgetPreview"];

function load(state, extra = {}) {
  return loadFunctions(PREVIEW_FUNCTIONS, {
    state,
    searchCellKeys,
    notesCellKeys,
    gridBounds: () => ({ columns: state.settings.columns, rows: state.settings.rows }),
    gridDimensionPreviewOrigin: () => ({ x: 53, y: 0 }),
    ...extra
  }).policy;
}

function dragState(overrides = {}) {
  return {
    settings: { columns: 4, rows: 2 },
    tiles: [{ id: "a", x: 0, y: 0 }, { id: "b", x: 1, y: 0 }, { id: "c", x: 3, y: 1 }],
    searchWidget: { enabled: false, x: 0, y: 0, width: 2 },
    notesWidget: { enabled: false, x: 0, y: 0, width: 2, height: 2 },
    gridDimensionPreview: null,
    dropPreviewKey: "",
    dropPreviewTargets: [],
    dragging: null,
    searchDragging: null,
    notesDragging: null,
    widgetResizing: null,
    shortcutMovePreview: { moves: new Map() },
    ...overrides
  };
}

// Values made inside the sandbox have its own prototypes, so compare plain
// copies.
function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function freeKeys(policy, layout) {
  return plain(policy.gridPreviewFreeCells(layout.columns, layout.rows, layout.covered)
    .map(({ x, y }) => `${x}:${y}`));
}

test("no drag and no size preview shows no grid preview", () => {
  const policy = load(dragState());
  assert.equal(policy.gridPreviewLayout(), null);
});

test("a shortcut drag frees the cell it leaves and covers its drop target", () => {
  const state = dragState({
    dropPreviewKey: "2:0:1:1:true",
    dropPreviewTargets: [{ x: 2, y: 0, width: 1, height: 1 }],
    dragging: { tile: { id: "a" }, start: {} }
  });
  const policy = load(state);
  const layout = policy.gridPreviewLayout();
  assert.equal(layout.valid, true);
  assert.equal(layout.sizing, false);
  assert.deepEqual(plain(layout.origin), { x: 0, y: 0 });
  // a's own cell reads as free; b stays; the target and c are covered.
  assert.deepEqual(freeKeys(policy, layout), ["0:0", "3:0", "0:1", "1:1", "2:1"]);
});

test("a group drag frees every member's cell", () => {
  const state = dragState({
    dropPreviewKey: "1:1",
    dropPreviewTargets: [{ x: 1, y: 1 }, { x: 2, y: 1 }],
    dragging: { tile: { id: "a" }, start: { group: [{ id: "a" }, { id: "b" }] } }
  });
  const policy = load(state);
  assert.deepEqual(freeKeys(policy, policy.gridPreviewLayout()), ["0:0", "1:0", "2:0", "3:0", "0:1"]);
});

test("slots follow where shortcuts are previewed, not where they are saved", () => {
  const state = dragState({
    settings: { columns: 4, rows: 2 },
    notesWidget: { enabled: true, x: 0, y: 0, width: 2, height: 1 },
    dropPreviewKey: "0:0:2:1:true",
    dropPreviewTargets: [{ x: 0, y: 1, width: 2, height: 1 }],
    notesDragging: { pointerId: 1 },
    shortcutMovePreview: { moves: new Map([["a", { x: 2, y: 0 }], ["b", { x: 3, y: 0 }]]) }
  });
  const policy = load(state);
  const layout = policy.gridPreviewLayout();
  // Notes is being dragged, so its saved cells read as free, and a and b sit
  // at their previewed cells.
  assert.deepEqual(freeKeys(policy, layout), ["0:0", "1:0", "2:1"]);
});

test("a drag outside the grid marks the preview invalid", () => {
  const policy = load(dragState({ dropPreviewKey: "outside", dragging: { tile: { id: "a" }, start: {} } }));
  const layout = policy.gridPreviewLayout();
  assert.equal(layout.valid, false);
  assert.ok(layout.covered, "an outside drag still shows the free cells");
});

test("a grid size preview shows its candidate at the origin it will take", () => {
  const state = dragState({
    searchWidget: { enabled: true, x: 0, y: 0, width: 2 },
    gridDimensionPreview: {
      candidate: {
        valid: true,
        bounds: { columns: 3, rows: 2 },
        tiles: [{ id: "a", x: 2, y: 0 }],
        searchWidget: { enabled: true, x: 0, y: 1, width: 2 },
        notesWidget: { enabled: false, x: 0, y: 0, width: 2, height: 2 }
      }
    }
  });
  const policy = load(state);
  const layout = policy.gridPreviewLayout();
  assert.equal(layout.sizing, true);
  assert.equal(layout.columns, 3);
  assert.deepEqual(plain(layout.origin), { x: 53, y: 0 });
  // The candidate's Search position counts, not the saved one.
  assert.deepEqual(freeKeys(policy, layout), ["0:0", "1:0", "2:1"]);
});

test("a size too small to keep everything shows no slots", () => {
  const state = dragState({
    gridDimensionPreview: {
      candidate: { valid: false, bounds: { columns: 2, rows: 2 }, tiles: [], searchWidget: {}, notesWidget: {} }
    }
  });
  const policy = load(state);
  const layout = policy.gridPreviewLayout();
  assert.equal(layout.valid, false);
  assert.deepEqual(freeKeys(policy, layout), []);
});

test("a widget target covers its whole footprint", () => {
  const policy = load(dragState());
  const covered = policy.gridPreviewCoveredCells([], null, null, [{ x: 1, y: 0, width: 2, height: 2 }]);
  assert.deepEqual(plain([...covered].sort()), ["1:0", "1:1", "2:0", "2:1"]);
});

test("a drag during a slider save goes by committed cells, not the held candidate's", () => {
  const state = dragState({
    dropPreviewKey: "2:0:1:1:true",
    dropPreviewTargets: [{ x: 2, y: 0, width: 1, height: 1 }],
    dragging: { tile: { id: "a" }, start: {} },
    // The released slider's preview, held while its save runs, places b on
    // a candidate grid with its own origin.
    shortcutMovePreview: { moves: new Map([["b", { x: 0, y: 1 }]]), origin: () => ({ x: 53, y: 0 }), holds: 1 }
  });
  const policy = load(state);
  assert.deepEqual(freeKeys(policy, policy.gridPreviewLayout()), ["0:0", "3:0", "0:1", "1:1", "2:1"]);
});

test("a target takes the shape of what lands there and keeps it while it fades", () => {
  const classes = new Set();
  const classList = {
    add: (...names) => names.forEach((name) => classes.add(name)),
    toggle: (name, on) => (on ? classes.add(name) : classes.delete(name))
  };
  const state = { dropPreviewKey: "", dropPreviewTargets: [] };
  const { policy } = loadFunctions(["showDropPreview"], {
    state,
    grid: { classList },
    positionDropTargets() {},
    renderGridPreview() {}
  });
  policy.showDropPreview({ target: { x: 1, y: 1 }, valid: true });
  assert.ok(classes.has("has-slot-target"));
  policy.showDropPreview({ target: null, valid: false });
  assert.ok(classes.has("has-slot-target"), "the fading target keeps its slot shape");
  policy.showDropPreview({ target: { x: 0, y: 0 }, width: 3, height: 3, valid: true, shape: "notes" });
  assert.ok(!classes.has("has-slot-target"));
  assert.ok(classes.has("has-notes-target"));
  assert.ok(classes.has("has-drop-target"));
  policy.showDropPreview({ target: { x: 0, y: 1 }, width: 5, height: 1, valid: true, shape: "search" });
  assert.ok(classes.has("has-search-target"));
  assert.ok(!classes.has("has-notes-target"));
  policy.showDropPreview({ target: null, valid: false });
  assert.ok(classes.has("has-search-target"), "the fading target keeps its bar shape");
});
