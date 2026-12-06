const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadFunctions } = require("./app-source-helper.cjs");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

function ruleBody(selector) {
  const start = stylesSource.indexOf(selector);
  assert.notEqual(start, -1, `expected ${selector}`);
  const open = stylesSource.indexOf("{", start);
  const close = stylesSource.indexOf("}", open);
  return stylesSource.slice(open + 1, close);
}

test("drop preview defines theme-independent contrast tokens", () => {
  const root = ruleBody(":root {");

  assert.match(root, /--drop-preview-veil:\s*rgba\(/);
  assert.match(root, /--drop-preview-grid-light:\s*rgba\(/);
  assert.match(root, /--drop-preview-grid-dark:\s*rgba\(/);
  assert.match(root, /--drop-preview-edge-light:\s*rgba\(/);
  assert.match(root, /--drop-preview-edge-dark:\s*rgba\(/);
  assert.match(root, /--drop-preview-invalid-edge:\s*#b51b1d;/);
  assert.match(root, /--drop-target-edge:\s*color-mix\(in srgb, #2f6fed/);
});

test("a group drag's targets share the single target's colors", () => {
  const group = ruleBody(".group-drop-preview > span {");
  const invalid = ruleBody(".group-drop-preview.is-invalid > span {");
  assert.match(group, /border: 2px solid var\(--drop-target-edge\);/);
  assert.match(group, /background: var\(--drop-target-fill\);/);
  assert.match(invalid, /border-color: var\(--drop-preview-invalid-edge\);/);
  assert.match(invalid, /background: var\(--drop-target-invalid-fill\);/);
});

test("revealed grid quiets imagery and draws dual-tone lines and boundary", () => {
  const grid = ruleBody(".grid::before {");

  assert.match(grid, /background-color:\s*var\(--drop-preview-veil\);/);
  assert.match(grid, /var\(--drop-preview-grid-light\)/);
  assert.match(grid, /var\(--drop-preview-grid-dark\)/);
  assert.match(grid, /inset 0 0 0 1px var\(--drop-preview-edge-light\)/);
  assert.match(grid, /inset 0 0 0 2px var\(--drop-preview-edge-dark\)/);
});

test("valid and invalid targets use their own border colors without contrast rings", () => {
  const target = ruleBody(".grid::after {\n  --drop-preview-x");
  const invalid = ruleBody(".grid.is-drop-previewing.has-invalid-drop-target::after {");

  for (const body of [target, invalid]) {
    assert.doesNotMatch(body, /var\(--drop-preview-edge-light\)/);
    assert.doesNotMatch(body, /var\(--drop-preview-edge-dark\)/);
  }
  assert.match(target, /var\(--drop-target-edge\)/);
  assert.doesNotMatch(target, /var\(--accent\)/);
  assert.doesNotMatch(target, /border-color\s+\d+ms/);
  assert.match(invalid, /border-color:\s*var\(--drop-preview-invalid-edge\)/);
});

test("outside-grid feedback uses the same boundary color as an invalid target", () => {
  const outside = ruleBody(".grid.is-drop-outside::before {");

  assert.match(outside, /inset 0 0 0 2px var\(--drop-preview-invalid-edge\)/);
  assert.doesNotMatch(outside, /var\(--drop-preview-edge-light\)/);
});

test("notes drag at its origin remains valid even though prepareNotesDrop returns null", () => {
  // prepareNotesDrop returns null for no-op moves (target equals current widget position)
  // to prevent redundant persists. The live drag preview must still show the origin
  // as valid (blue) rather than invalid (red), mirroring search widget parity.
  const previews = [];
  const state = { notesDragging: { pointerId: 1, pointerX: 0, pointerY: 0, pixelX: 0, pixelY: 0 },
    notesWidget: { x: 0, y: 0, width: 3, height: 3 }, tiles: [], searchWidget: {} };
  const { policy } = loadFunctions(["handleNotesPointerMove"], {
    renderEmptyProfileHint() {},
    state,
    notesWidgetElement: { classList: { add() {} }, style: { setProperty() {} } },
    gridMetrics: () => ({ cell: 92, gap: 8 }), gridBounds: () => ({ columns: 11, rows: 7 }),
    searchCellKeys: () => new Set(), prepareNotesDrop: () => null,
    showDropPreview: preview => previews.push(preview), updateRelocationPreviews() {},
    closeFlyoutsForDrag() {}
  });
  policy.handleNotesPointerMove({ pointerId: 1, clientX: 10, clientY: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(previews)), [{ target: { x: 0, y: 0 }, width: 3, height: 3, valid: true }]);
  assert.deepEqual(JSON.parse(JSON.stringify(state.notesDragging.dropTarget)), { x: 0, y: 0 });
  policy.handleNotesPointerMove({ pointerId: 1, clientX: 20, clientY: 0 });
  assert.equal(previews.length, 1, "Moving within one target cell must reuse its preview");
  policy.handleNotesPointerMove({ pointerId: 1, clientX: -100, clientY: 0 });
  assert.equal(previews[1].target, null, "An out-of-grid drop must use the grid boundary feedback");
  assert.equal(previews[1].valid, false);
  assert.equal(state.notesDragging.dropTarget, null);
});

test("search drag at its origin remains valid even though prepareSearchDrop returns null", () => {
  const previews = [];
  const state = {
    searchDragging: { pointerId: 1, pointerX: 0, pointerY: 0, pixelX: 0, pixelY: 0 },
    searchWidget: { x: 0, y: 0, width: 5 },
    notesWidget: {},
    tiles: []
  };
  let target = { x: 0, y: 0 };
  let fits = true;
  const { policy } = loadFunctions(["updateSearchDropPreview"], {
    state, SEARCH_WIDGET_HEIGHT: 1,
    gridMetrics: () => ({ cell: 92, gap: 8 }), gridBounds: () => ({ columns: 11, rows: 7 }),
    searchDragTarget: () => target,
    searchPositionFits: () => fits,
    notesCellKeys: () => new Set(), prepareSearchDrop: () => null,
    showDropPreview: preview => previews.push(preview), updateRelocationPreviews() {},
    renderEmptyProfileHint() {}
  });
  policy.updateSearchDropPreview({}, state.searchDragging);
  assert.deepEqual(JSON.parse(JSON.stringify(previews)), [{ target: { x: 0, y: 0 }, width: 5, height: 1, valid: true }]);
  assert.deepEqual(state.searchDragging.dropTarget, { x: 0, y: 0 });
  policy.updateSearchDropPreview({}, state.searchDragging);
  assert.equal(previews.length, 1, "Moving within one target cell must reuse its preview");
  target = { x: -1, y: 0 };
  fits = false;
  policy.updateSearchDropPreview({}, state.searchDragging);
  assert.equal(previews[1].target, null, "An out-of-grid drop must use the grid boundary feedback");
  assert.equal(previews[1].valid, false);
  assert.equal(state.searchDragging.dropTarget, null);
});
