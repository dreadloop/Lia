const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");

const htmlSource = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

function createCandidateHarness({ layout, canFit = true } = {}) {
  const state = {
    settings: { columns: 6, rows: 4 },
    tiles: [
      { id: "a", x: 5, y: 3 },
      { id: "b", x: 1, y: 1 }
    ],
    searchWidget: { enabled: true, x: 1, y: 0 },
    notesWidget: { enabled: false, text: "", colorMode: "default", customColor: "#f2e4b8", x: 0, y: 1 }
  };
  const harness = loadFunctions([
    "prepareGridDimensionCandidate",
    "gridDimensionPreviewMessage"
  ], {
    state,
    SEARCH_WIDGET_WIDTH: 5,
    NOTES_WIDGET_WIDTH: 3,
    NOTES_WIDGET_HEIGHT: 3,
    clampInteger: (value, minimum, maximum, fallback) => {
      const parsed = Number.parseInt(value, 10);
      return Number.isFinite(parsed)
        ? Math.min(maximum, Math.max(minimum, parsed))
        : fallback;
    },
    sanitizeSearchWidget: (widget, bounds) => ({
      ...widget,
      x: Math.min(widget.x, bounds.columns - 5),
      y: Math.min(widget.y, bounds.rows - 1)
    }),
    sanitizeNotesWidget: (widget) => ({ ...widget }),
    gridCanFitTiles: () => canFit,
    normalizeTilePositions: (tiles) => tiles.map((tile) => ({ ...tile })),
    normalizeSearchLayout: (tiles, widget) => layout
      ? layout(tiles, widget)
      : { tiles, searchWidget: widget },
    normalizeNotesLayout: (tiles, widget) => ({ tiles, notesWidget: widget }),
    searchCellKeys: () => new Set()
  });
  return { state, policy: harness.policy };
}

test("dimension candidates are detached and report shortcut and search relocation", () => {
  const { state, policy } = createCandidateHarness({
    layout: (tiles, widget) => ({
      tiles: [{ ...tiles[0], x: 3 }, { ...tiles[1] }],
      searchWidget: { ...widget, y: 2 }
    })
  });

  const candidate = policy.prepareGridDimensionCandidate("columns", 5);

  assert.equal(candidate.valid, true);
  assert.deepEqual(JSON.parse(JSON.stringify(candidate.bounds)), { columns: 5, rows: 4 });
  assert.deepEqual([...candidate.movedTileIds], ["a"]);
  assert.equal(candidate.searchMoved, true);
  assert.equal(
    policy.gridDimensionPreviewMessage(candidate),
    "Releasing will move 1 shortcut and the search bar."
  );
  assert.deepEqual(state.settings, { columns: 6, rows: 4 });
  assert.deepEqual(state.tiles[0], { id: "a", x: 5, y: 3 });
  assert.deepEqual(state.searchWidget, { enabled: true, x: 1, y: 0 });
});

test("dimension preview warning pluralizes relocated shortcuts", () => {
  const { policy } = createCandidateHarness({
    layout: (tiles, widget) => ({
      tiles: [{ ...tiles[0], x: 3 }, { ...tiles[1], x: 2 }],
      searchWidget: widget
    })
  });

  const candidate = policy.prepareGridDimensionCandidate("rows", 3);
  assert.equal(
    policy.gridDimensionPreviewMessage(candidate),
    "Releasing will move 2 shortcuts."
  );
});

test("too-narrow and over-capacity candidates are invalid without normalization", () => {
  const tooNarrow = createCandidateHarness();
  const narrowCandidate = tooNarrow.policy.prepareGridDimensionCandidate("columns", 4);
  assert.equal(narrowCandidate.valid, false);
  assert.equal(narrowCandidate.message, "A visible search bar needs at least 5 columns.");

  const tooSmall = createCandidateHarness({ canFit: false });
  const smallCandidate = tooSmall.policy.prepareGridDimensionCandidate("rows", 1);
  assert.equal(smallCandidate.valid, false);
  assert.match(smallCandidate.message, /too small/);
});

test("dimension sliders expose a live status and use a detached footprint", () => {
  assert.match(
    htmlSource,
    /id="gridDimensionStatus" role="status" aria-live="polite" hidden/
  );
  assert.match(stylesSource, /\.grid\.is-dimension-previewing::before\s*\{/);
  assert.match(stylesSource, /\.grid\.is-dimension-preview-invalid::before\s*\{/);
  assert.match(
    stylesSource,
    /\.grid\.is-dimension-previewing \.tile\.will-relocate\s*\{[^}]*#f0b400/s
  );

  const settingsSource = appSource.slice(
    appSource.indexOf("function applySettings()"),
    appSource.indexOf("function applyBackground()")
  );
  assert.match(settingsSource, /previewGridDimension\("columns", columnsInput\)/);
  assert.match(settingsSource, /previewGridDimension\("rows", rowsInput\)/);
  assert.doesNotMatch(settingsSource, /state\.settings\.columns\s*=/);
  assert.doesNotMatch(settingsSource, /state\.settings\.rows\s*=/);
});

test("returning a dimension slider to its committed value clears on pointer release", () => {
  const source = appSource.slice(
    appSource.indexOf("function clearUnchangedGridDimensionPreview("),
    appSource.indexOf("function takeGridDimensionPreview(")
  );

  assert.match(
    source,
    /input\.value[\s\S]*state\.settings\[dimension\][\s\S]*clearGridDimensionPreview\(\);/
  );
  const settingsSource = appSource.slice(
    appSource.indexOf("function applySettings()"),
    appSource.indexOf("function applyBackground()")
  );
  assert.match(settingsSource, /columnsInput\.addEventListener\("pointerup"/);
  assert.match(settingsSource, /rowsInput\.addEventListener\("pointerup"/);
});

test("dimension commit preserves newer Notes text and waits for persistence", async () => {
  let release;
  let queued;
  let written;
  const saved = new Promise(resolve => { release = resolve; });
  const state = { activeProfileId: 'a', activeProfile: { id: 'a', notesWidget: { text: 'new text' } },
    settings: { columns: 11 }, gridDimensionPreviewGeneration: 1 };
  const candidate = { valid: true, requested: 12, settings: { columns: 12 }, tiles: [],
    searchWidget: { enabled: false }, notesWidget: { text: 'old text', x: 0 } };
  const { policy } = loadFunctions(['updateGridDimension'], {
    prepareGridDimensionCandidate: () => candidate,
    state, takeGridDimensionPreview: () => ({ candidate, generation: 1 }),
    document: { getElementById: () => ({}) }, settingsElement: () => ({}),
    enqueueActiveProfileSave: operation => { queued = operation(); return queued; },
    assertActiveProfileWithinStorageLimit() {}, saveProfileRecord: async profile => { written = profile; await saved; },
    updateGridLayout() {}, renderTiles() {}, renderSearchWidget() {}, renderNotesWidget() {}
  });
  const update = policy.updateGridDimension('columns', {});
  assert.equal(state.settings.columns, 11);
  assert.equal(written.notesWidget.text, 'new text');
  release();
  await update;
  assert.equal(state.settings.columns, 12);
  assert.equal(state.notesWidget.text, 'new text');
});
