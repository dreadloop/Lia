const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const {
  DEFAULT_SEARCH_WIDGET_WIDTH,
  SEARCH_WIDGET_HEIGHT,
  defaultSearchPosition,
  searchWidgetWidth
} = require("../search-policy.js");
const { notesWidgetSize } = require("../widget-layout-policy.js");

const { policy } = loadFunctions(["shouldShowEmptyProfileHint"], {
  defaultSearchPosition, DEFAULT_SEARCH_WIDGET_WIDTH, SEARCH_WIDGET_HEIGHT, searchWidgetWidth, notesWidgetSize
});
const settings = { columns: 11, rows: 7 };
const show = (search, notes, dismissed = false, tiles = []) => policy.shouldShowEmptyProfileHint(
  settings, tiles, { enabled: false, ...search }, { enabled: false, ...notes }, dismissed
);

test("empty hint requires zero shortcuts and only literal true dismisses it", () => {
  assert.equal(show(), true);
  assert.equal(show(null, null, true), false);
  for (const value of ["true", 1, {}, null, undefined]) assert.equal(show(null, null, value), true);
  assert.equal(show(null, null, false, [{ id: "saved" }]), false);
});

test("only visible widget footprints crossing the fixed central row suppress the hint", () => {
  const { x, y } = defaultSearchPosition(settings);
  assert.equal(show({ enabled: true, x, y }), true);
  assert.equal(show({ enabled: true, x, y: y + 1 }), false);
  assert.equal(show({ enabled: true, x: 0, y: 0 }), true);
  assert.equal(show({ enabled: true, x, y: y + 1.2 }), false);
  assert.equal(show({ enabled: true, x, y: y + 2 }), true);
  assert.equal(show(null, { enabled: true, x, y: y - 1 }), false);
  assert.equal(show(null, { enabled: false, x, y: y + 1 }), true);
  assert.equal(show(null, { enabled: true, x: 0, y: y + 1 }), true);
  assert.equal(show(null, { enabled: true, x: x + 4, y: y + 1 }), false);
  assert.equal(show(null, { enabled: true, x: x + 5, y: y + 1 }), true);
});

test("resized widgets suppress the hint by their stored footprint", () => {
  const { x, y } = defaultSearchPosition(settings);
  assert.equal(show({ enabled: true, x: 0, y: y + 1, width: x }), true);
  assert.equal(show({ enabled: true, x: 0, y: y + 1, width: x + 1 }), false);
  assert.equal(show(null, { enabled: true, x: 0, y: y + 1, width: 2, height: 2 }), true);
  assert.equal(show(null, { enabled: true, x: 0, y: y + 1, width: x + 1, height: 2 }), false);
  assert.equal(show(null, { enabled: true, x: 0, y: 0, width: x + 1, height: y + 1 }), true);
  assert.equal(show(null, { enabled: true, x: 0, y: 0, width: x + 1, height: y + 2 }), false);
});

test("hint follows grid size rather than the Search position", () => {
  for (const bounds of [{ columns: 7, rows: 5 }, { columns: 15, rows: 9 }]) {
    const { x, y } = defaultSearchPosition(bounds);
    assert.equal(policy.shouldShowEmptyProfileHint(bounds, [], { enabled: true, x, y }, {}, false), true);
    assert.equal(policy.shouldShowEmptyProfileHint(bounds, [], { enabled: true, x, y: y + 1 }, {}, false), false);
  }
});

test("hint uses a dragged widget's snapped target and falls back to the committed position", () => {
  const calls = [];
  const state = {
    settings,
    tiles: [],
    searchWidget: { enabled: true, x: 3, y: 2 },
    notesWidget: { enabled: false, x: 0, y: 0 },
    emptyProfileHintDismissed: false,
    emptyProfileHintHovered: false,
    searchDragging: null,
    notesDragging: null
  };
  const emptyProfileHint = { hidden: false, style: { top: "" } };
  const { policy: hintPolicy } = loadFunctions(["renderEmptyProfileHint"], {
    tour: null,
    state,
    emptyProfileHint,
    defaultSearchPosition,
    shouldShowEmptyProfileHint(...args) { calls.push(args); return true; },
    setEmptyProfileHintHovered() {}
  });

  hintPolicy.renderEmptyProfileHint();
  assert.equal(calls.at(-1)[2], state.searchWidget);
  assert.equal(calls.at(-1)[3], state.notesWidget);

  state.searchDragging = { dropTarget: { x: 4, y: 3 } };
  hintPolicy.renderEmptyProfileHint();
  assert.deepEqual({ ...calls.at(-1)[2] }, { enabled: true, x: 4, y: 3 });
  assert.equal(calls.at(-1)[3], state.notesWidget);

  state.searchDragging.dropTarget = null;
  hintPolicy.renderEmptyProfileHint();
  assert.equal(calls.at(-1)[2], state.searchWidget);

  state.notesDragging = { dropTarget: { x: 5, y: 4 } };
  hintPolicy.renderEmptyProfileHint();
  assert.equal(calls.at(-1)[2], state.searchWidget);
  assert.deepEqual({ ...calls.at(-1)[3] }, { enabled: false, x: 5, y: 4 });
});
