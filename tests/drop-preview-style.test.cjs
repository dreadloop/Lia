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

  for (const token of [
    "--grid-preview-slot-fill", "--grid-preview-slot-edge-light", "--grid-preview-slot-edge-dark",
    "--grid-preview-tray-fill", "--grid-preview-tray-edge", "--grid-preview-tray-glow"
  ]) {
    assert.match(root, new RegExp(`${token}:\\s*rgba\\(`));
  }
  assert.match(root, /--drop-target-edge:\s*color-mix\(in srgb, #2f6fed/);
  assert.match(root, /--drop-target-invalid-edge:\s*color-mix\(in srgb, #e5484d/);
  // The edge, the cut-off hatching and their tokens are gone.
  for (const removed of [
    "--grid-preview-edge-light", "--grid-preview-edge-dark", "--grid-preview-invalid-edge",
    "--grid-preview-invalid-hatch", "--drop-preview-invalid-edge", "--grid-overlay-inset",
    "grid-preview-frame", "grid-preview-cut"
  ]) {
    assert.doesNotMatch(stylesSource, new RegExp(removed));
  }
});

test("a shortcut's drop target is a glowing slot where its icon will sit", () => {
  const target = ruleBody(".grid::after {\n  --drop-preview-x");
  const slot = ruleBody(".grid.has-slot-target::after {");
  assert.match(target, /border: 1\.5px solid var\(--drop-target-edge\);/);
  assert.match(target, /background: var\(--drop-target-fill\);/);
  assert.match(target, /box-shadow: var\(--drop-target-shadow\);/);
  assert.match(ruleBody(":root {"), /--drop-target-shadow:\s*0 0 0 3px [^;]*0 0 24px/);
  assert.match(slot, /--icon-art-size:\s*var\(--icon\);/);
  assert.match(slot, /width:\s*var\(--icon\);/);
  assert.match(slot, /height:\s*var\(--icon\);/);
  assert.match(slot, /top:\s*calc\(var\(--drop-preview-y\) \+ var\(--tile-padding-top\)\);/);
  assert.match(slot, /left:\s*calc\(var\(--drop-preview-x\) \+ \(var\(--cell\) - var\(--icon\)\) \/ 2\);/);
  assert.match(slot, /border-radius:\s*calc\(var\(--icon-art-size\) \* 16 \/ 90\);/);
});

test("hidden labels move the icon's top to the even inset, which everything aligned to icons reads", () => {
  assert.match(
    ruleBody("body.hide-labels {"),
    /--tile-padding-top:\s*calc\(\(var\(--cell\) - var\(--icon\)\) \/ 2\);/
  );
  // One value replaces the per-element hidden-labels overrides.
  for (const removed of [
    "body.hide-labels .grid.has-slot-target::after", "body.hide-labels .group-drop-preview > span",
    "body.hide-labels .grid-preview-slot", "body.hide-labels .notes-widget"
  ]) {
    assert.ok(!stylesSource.includes(`${removed} {`), `${removed} should be gone`);
  }
  assert.doesNotMatch(ruleBody("body.hide-labels .tile-link {"), /padding-top|align-content/);
  assert.match(ruleBody(".tile-edit {"), /top:\s*var\(--tile-padding-top\);/);
});

test("Search's and Notes' drop targets take the widget's own shape where it will land", () => {
  const search = ruleBody(".grid.has-search-target::after {");
  const notes = ruleBody(".grid.has-notes-target::after {");
  const form = ruleBody(".search-widget-form {");
  assert.match(ruleBody(":root {"), /--search-bar-height:\s*54px;/);
  assert.match(form, /min-height:\s*var\(--search-bar-height\);/);
  assert.doesNotMatch(form, /translate/);
  assert.match(search, /top:\s*calc\(var\(--drop-preview-y\) \+ var\(--cell\) \/ 2 - var\(--search-bar-height\) \/ 2\);/);
  assert.match(search, /height:\s*var\(--search-bar-height\);/);
  assert.match(search, /border-radius:\s*999px;/);
  assert.match(notes, /top:\s*calc\(var\(--drop-preview-y\) \+ var\(--tile-padding-top\)\);/);
  assert.match(notes, /height:\s*calc\(var\(--drop-preview-height\) - var\(--cell\) \+ var\(--icon\)\);/);
  for (const rule of [search, notes]) {
    assert.match(rule, /left:\s*calc\(var\(--drop-preview-x\) \+ var\(--widget-inline-inset\)\);/);
    assert.match(rule, /width:\s*calc\(var\(--drop-preview-width\) - 2 \* var\(--widget-inline-inset\)\);/);
  }
});

test("a group drag's targets are slots that share the single target's colors", () => {
  const group = ruleBody(".group-drop-preview > span {");
  const invalid = ruleBody(".group-drop-preview.is-invalid > span {");
  assert.match(group, /border: 1\.5px solid var\(--drop-target-edge\);/);
  assert.match(group, /background: var\(--drop-target-fill\);/);
  assert.match(group, /--icon-art-size:\s*var\(--icon\);/);
  assert.match(group, /width:\s*var\(--icon\);/);
  assert.match(group, /margin: var\(--tile-padding-top\) 0 0 calc\(\(var\(--cell\) - var\(--icon\)\) \/ 2\);/);
  assert.match(group, /border-radius:\s*calc\(var\(--icon-art-size\) \* 16 \/ 90\);/);
  assert.match(invalid, /border-color: var\(--drop-target-invalid-edge\);/);
  assert.match(invalid, /background: var\(--drop-target-invalid-fill\);/);
});

test("the grid preview draws icon-shaped slots, with no edge, lines or fill", () => {
  const slot = ruleBody(".grid-preview-slot {");

  assert.doesNotMatch(stylesSource, /\.grid::before/);
  // A slot is the icon's size and shape at the icon's place in its cell.
  assert.match(slot, /--icon-art-size:\s*var\(--icon\);/);
  assert.match(slot, /width:\s*var\(--icon\);/);
  assert.match(slot, /border-radius:\s*calc\(var\(--icon-art-size\) \* 16 \/ 90\);/);
  assert.match(slot, /var\(--tile-padding-top\)/);
  // The container adds no stacking context, so its layers sit among the
  // board's: the tray and slots under shortcuts (1) and widgets (2), which
  // slide over them, and the size label above everything on the board.
  const container = ruleBody(".grid-preview {");
  assert.doesNotMatch(container, /z-index|opacity/);
  const zIndex = (selector) => Number(ruleBody(selector).match(/z-index:\s*(\d+);/)[1]);
  const tile = zIndex("\n.tile {");
  assert.ok(zIndex(".grid-preview-tray,\n.grid-preview-slots {") < tile);
  assert.match(ruleBody("\n.grid-preview-size,\n.widget-resize-size {"), /z-index:\s*5;/);
});

test("a size too small shows a soft red tray and dims the board", () => {
  const tray = ruleBody(".grid-preview-tray {");
  assert.match(tray, /border-radius:\s*var\(--radius-xl\);/);
  assert.match(tray, /background:\s*var\(--grid-preview-tray-fill\);/);
  assert.match(tray, /inset 0 0 0 1px var\(--grid-preview-tray-edge\)/);
  assert.match(tray, /inset 0 0 40px var\(--grid-preview-tray-glow\)/);
  // The tray shows only for a slider's size, never for a drag outside.
  assert.match(stylesSource, /\.grid-preview\.is-visible\.is-invalid\.is-sizing > \.grid-preview-tray/);
  assert.doesNotMatch(stylesSource, /\.grid-preview\.is-visible\.is-invalid > \.grid-preview-tray/);
  const dimmed = ruleBody(
    ".grid:has(> .grid-preview.is-visible.is-invalid.is-sizing) :is(.tile, .search-widget, .notes-widget) {"
  );
  assert.match(dimmed, /opacity:\s*var\(--grid-preview-dimmed-opacity\);/);
  assert.match(ruleBody(":root {"), /--grid-preview-dimmed-opacity:\s*0\.4;/);
});

test("a held item dims while it is outside the grid", () => {
  const outside = ruleBody(
    ".grid:has(> .grid-preview.is-visible.is-invalid:not(.is-sizing)) :is(.tile, .search-widget, .notes-widget).dragging {"
  );
  assert.match(outside, /opacity:\s*var\(--drag-outside-opacity\);/);
  assert.match(ruleBody(":root {"), /--drag-outside-opacity:\s*0\.5;/);
});

test("valid and invalid targets use their own border colors", () => {
  const target = ruleBody(".grid::after {\n  --drop-preview-x");
  const invalid = ruleBody(".grid.is-drop-previewing.has-invalid-drop-target::after {");

  assert.match(target, /var\(--drop-target-edge\)/);
  assert.doesNotMatch(target, /var\(--accent\)/);
  assert.doesNotMatch(target, /border-color\s+\d+ms/);
  assert.match(invalid, /border-color:\s*var\(--drop-target-invalid-edge\)/);
  assert.match(invalid, /box-shadow:\s*var\(--drop-target-invalid-shadow\)/);
});

test("the tray, the slots and the size label ease together from one rectangle", () => {
  for (const name of ["x", "y", "width", "height"]) {
    assert.match(
      stylesSource,
      new RegExp(`@property --grid-preview-${name} \\{[^}]*inherits: true;`)
    );
  }
  const container = ruleBody(".grid-preview {");
  assert.match(container, /--grid-preview-width 140ms ease/);
  assert.match(ruleBody(".grid-preview.is-placing {"), /transition:\s*none;/);
  assert.match(ruleBody(".grid-preview > * {"), /transition:\s*opacity 160ms ease;/);
  // The slots go once the fade-out ends, so app.js waits as long as it runs.
  const appSource = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  assert.match(appSource, /const GRID_PREVIEW_FADE_MS = 160;/);
  assert.match(stylesSource, /@keyframes grid-preview-slot-in/);
});

test("notes drag at its origin remains valid even though prepareNotesDrop returns null", () => {
  // prepareNotesDrop returns null for no-op moves (target equals current widget position)
  // to prevent redundant persists. The live drag preview must still show the origin
  // as valid (blue) rather than invalid (red), mirroring search widget parity.
  const previews = [];
  const state = { notesDragging: { pointerId: 1, pointerX: 0, pointerY: 0, scrollLeft: 0, scrollTop: 0, pixelX: 0, pixelY: 0 },
    notesWidget: { x: 0, y: 0, width: 3, height: 3 }, tiles: [], searchWidget: {} };
  const { policy } = loadFunctions(["handleNotesPointerMove", "boardDragOffset", "rebaseDragScroll"], {
    renderEmptyProfileHint() {},
    boardWrap: { scrollLeft: 0, scrollTop: 0 },
    trackDragAutoScroll() {},
    state,
    notesWidgetElement: { classList: { add() {} }, style: { setProperty() {} } },
    gridMetrics: () => ({ cell: 92, gap: 8 }), gridBounds: () => ({ columns: 11, rows: 7 }),
    searchCellKeys: () => new Set(), prepareNotesDrop: () => null,
    showDropPreview: preview => previews.push(preview), previewShortcutMoves() {},
    closeFlyoutsForDrag() {}
  });
  policy.handleNotesPointerMove({ pointerId: 1, clientX: 10, clientY: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(previews)), [{ target: { x: 0, y: 0 }, width: 3, height: 3, valid: true, shape: "notes", render: false }]);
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
    showDropPreview: preview => previews.push(preview), previewShortcutMoves() {},
    renderEmptyProfileHint() {}
  });
  policy.updateSearchDropPreview({}, state.searchDragging);
  assert.deepEqual(JSON.parse(JSON.stringify(previews)), [{ target: { x: 0, y: 0 }, width: 5, height: 1, valid: true, shape: "search", render: false }]);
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
