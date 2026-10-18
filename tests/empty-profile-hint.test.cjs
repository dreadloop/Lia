const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const { defaultSearchPosition, SEARCH_WIDGET_WIDTH, SEARCH_WIDGET_HEIGHT } = require("../search-policy.js");
const { NOTES_WIDGET_WIDTH, NOTES_WIDGET_HEIGHT } = require("../widget-layout-policy.js");

const { policy } = loadFunctions(["shouldShowEmptyProfileHint"], {
  defaultSearchPosition, SEARCH_WIDGET_WIDTH, SEARCH_WIDGET_HEIGHT, NOTES_WIDGET_WIDTH, NOTES_WIDGET_HEIGHT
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

test("hint follows grid size rather than the Search position", () => {
  for (const bounds of [{ columns: 7, rows: 5 }, { columns: 15, rows: 9 }]) {
    const { x, y } = defaultSearchPosition(bounds);
    assert.equal(policy.shouldShowEmptyProfileHint(bounds, [], { enabled: true, x, y }, {}, false), true);
    assert.equal(policy.shouldShowEmptyProfileHint(bounds, [], { enabled: true, x, y: y + 1 }, {}, false), false);
  }
});
