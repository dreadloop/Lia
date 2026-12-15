const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");

const htmlSource = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

function createCandidateHarness({ layout, relocate, canFit = true } = {}) {
  const state = {
    settings: { columns: 6, rows: 4 },
    tiles: [
      { id: "a", x: 5, y: 3 },
      { id: "b", x: 1, y: 1 }
    ],
    searchWidget: { enabled: true, x: 1, y: 0, width: 5 },
    notesWidget: {
      enabled: false, text: "", colorMode: "default", customColor: "#f2e4b8", x: 0, y: 1, width: 3, height: 3
    }
  };
  const harness = loadFunctions([
    "prepareGridDimensionCandidate",
    "gridDimensionPreviewMessage",
    "joinNames"
  ], {
    state,
    MIN_SEARCH_WIDGET_WIDTH: 4,
    MIN_NOTES_WIDGET_SIZE: 2,
    clampInteger: (value, minimum, maximum, fallback) => {
      const parsed = Number.parseInt(value, 10);
      return Number.isFinite(parsed)
        ? Math.min(maximum, Math.max(minimum, parsed))
        : fallback;
    },
    sanitizeSearchWidget: (widget, bounds) => ({
      ...widget,
      width: Math.min(widget.width, bounds.columns),
      x: Math.min(widget.x, bounds.columns - Math.min(widget.width, bounds.columns)),
      y: Math.min(widget.y, bounds.rows - 1)
    }),
    sanitizeNotesWidget: (widget) => ({ ...widget }),
    gridCanFitTiles: () => canFit,
    normalizeSearchLayout: (tiles, widget) => ({ tiles, searchWidget: layout ? layout(widget) : widget }),
    normalizeNotesLayout: (tiles, widget) => ({ tiles, notesWidget: widget }),
    relocateTilesToNearest: (tiles) => ({ tiles: relocate ? relocate(tiles) : tiles.map((tile) => ({ ...tile })) }),
    searchCellKeys: () => new Set(),
    notesCellKeys: () => new Set()
  });
  return { state, policy: harness.policy };
}

test("dimension candidates are detached and report shortcut and search relocation", () => {
  const { state, policy } = createCandidateHarness({
    layout: (widget) => ({ ...widget, y: 2 }),
    relocate: (tiles) => [{ ...tiles[0], x: 3 }, { ...tiles[1] }]
  });

  const candidate = policy.prepareGridDimensionCandidate("columns", 5);

  assert.equal(candidate.valid, true);
  assert.deepEqual(JSON.parse(JSON.stringify(candidate.bounds)), { columns: 5, rows: 4 });
  assert.deepEqual([...candidate.movedTileIds], ["a"]);
  assert.equal(candidate.searchMoved, true);
  assert.equal(
    policy.gridDimensionPreviewMessage(candidate),
    "Releasing will move 1 shortcut and Search."
  );
  assert.deepEqual(state.settings, { columns: 6, rows: 4 });
  assert.deepEqual(state.tiles[0], { id: "a", x: 5, y: 3 });
  assert.deepEqual(state.searchWidget, { enabled: true, x: 1, y: 0, width: 5 });
});

test("dimension preview warning pluralizes relocated shortcuts", () => {
  const { policy } = createCandidateHarness({
    relocate: (tiles) => [{ ...tiles[0], x: 3 }, { ...tiles[1], x: 2 }]
  });

  const candidate = policy.prepareGridDimensionCandidate("rows", 3);
  assert.equal(
    policy.gridDimensionPreviewMessage(candidate),
    "Releasing will move 2 shortcuts."
  );
});

test("too-narrow and over-capacity candidates are invalid without normalization", () => {
  const tooNarrow = createCandidateHarness();
  const narrowCandidate = tooNarrow.policy.prepareGridDimensionCandidate("columns", 3);
  assert.equal(narrowCandidate.valid, false);
  assert.equal(narrowCandidate.message, "Search needs at least 4 columns.");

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
  // The preview's size label is hidden from assistive technology, because the
  // status line already announces the change.
  assert.match(htmlSource, /id="gridPreview" aria-hidden="true"/);
  assert.match(stylesSource, /\.grid-preview\.is-visible\.is-sizing > \.grid-preview-size/);
  // A shortcut the pending size would move shows the amber moved dot.
  assert.match(
    stylesSource,
    /\.tile:is\(\.is-moved, \.will-move\):not\(\.is-new\) \.tile-title::before[^{]*\{[^}]*var\(--moved-mark\)/s
  );
  // Only the shortcuts whose saved cell changes get it.
  assert.match(appSource, /markedIds: new Set\(candidate\.movedTileIds\)/);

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

function createCommitHarness({ save }) {
  const state = { activeProfileId: 'a',
    activeProfile: { id: 'a', settings: { columns: 11 }, notesWidget: { text: 'new text' } },
    settings: { columns: 11 }, gridDimensionPreviewGeneration: 1 };
  const candidate = { valid: true, requested: 12, settings: { columns: 12 }, tiles: [],
    searchWidget: { enabled: false }, notesWidget: { text: 'old text', x: 0 } };
  const offers = [];
  const { policy } = loadFunctions(['updateGridDimension', 'commitGridDimension'], {
    holdShortcutMovePreview: (operation) => operation(), suppressPositionTransitionsUntilPaint() {},
    prepareGridDimensionCandidate: () => candidate,
    state, takeGridDimensionPreview: () => ({ candidate, generation: 1 }),
    document: { getElementById: () => ({}) }, settingsElement: () => ({}),
    enqueueActiveProfileSave: operation => operation(),
    assertActiveProfileWithinStorageLimit() {}, saveProfileRecord: save,
    updateGridLayout() {}, renderTiles() {}, renderSearchWidget() {}, renderNotesWidget() {},
    syncGridDimensionInputs() {},
    widgetLayoutOf: (profile) => ({ columns: profile.settings.columns }),
    withControlsDisabled: (controls, task) => task(),
    offerLayoutUndo: (...args) => { offers.push(JSON.parse(JSON.stringify(args))); }
  });
  return { state, offers, update: () => policy.updateGridDimension('columns', {}) };
}

test("dimension commit preserves newer Notes text and waits for persistence", async () => {
  let release;
  let written;
  const saved = new Promise(resolve => { release = resolve; });
  const { state, offers, update } = createCommitHarness({
    save: async profile => { written = profile; await saved; }
  });
  const updating = update();
  assert.equal(state.settings.columns, 11);
  assert.equal(written.notesWidget.text, 'new text');
  assert.deepEqual(offers, []);
  release();
  await updating;
  assert.equal(state.settings.columns, 12);
  assert.equal(state.notesWidget.text, 'new text');
  // Undo is offered only after the write, from the layouts on either side of it.
  assert.deepEqual(offers, [['grid', { columns: 11 }, { columns: 12 }, 'a']]);
});

test("a failed dimension save keeps the committed grid and offers no Undo", async () => {
  const { state, offers, update } = createCommitHarness({
    save: async () => { throw new Error('Injected save failure'); }
  });
  await assert.rejects(update(), /Injected save failure/);
  assert.equal(state.settings.columns, 11);
  assert.equal(state.activeProfile.settings.columns, 11);
  assert.deepEqual(offers, []);
});

function createRealPolicyHarness({ columns, rows, tiles, searchWidget, notesWidget }) {
  const search = require("../search-policy.js");
  const notes = require("../widget-layout-policy.js");
  const state = { settings: { columns, rows }, tiles, searchWidget, notesWidget };
  const harness = loadFunctions([
    "prepareGridDimensionCandidate",
    "gridDimensionPreviewMessage",
    "joinNames",
    "gridCanFitTiles",
    "clampInteger",
    "clamp"
  ], {
    state,
    SEARCH_WIDGET_HEIGHT: search.SEARCH_WIDGET_HEIGHT,
    MIN_SEARCH_WIDGET_WIDTH: search.MIN_SEARCH_WIDGET_WIDTH,
    MIN_NOTES_WIDGET_SIZE: notes.MIN_NOTES_WIDGET_SIZE,
    searchWidgetWidth: search.searchWidgetWidth,
    notesWidgetSize: notes.notesWidgetSize,
    sanitizeSearchWidget: search.sanitizeSearchWidget,
    sanitizeNotesWidget: notes.sanitizeNotesWidget,
    normalizeSearchLayout: search.normalizeSearchLayout,
    normalizeNotesLayout: notes.normalizeNotesLayout,
    searchCellKeys: search.searchCellKeys,
    notesCellKeys: notes.notesCellKeys,
    relocateTilesToNearest: notes.relocateTilesToNearest,
    combinedProfileLayoutHasSpace: notes.profileLayoutHasSpace,
    placementBlocker: notes.placementBlocker
  });
  return harness.policy;
}

const hiddenSearch = { enabled: false, x: 0, y: 0 };
const hiddenNotes = { enabled: false, text: "", colorMode: "default", customColor: "#f2e4b8", x: 0, y: 0 };

test("normalizeTilePositions keeps in-bounds shortcuts in place and moves only overflow", () => {
  const { normalizeTilePositions } = loadFunctions([
    "normalizeTilePositions", "findAvailablePositionInSet", "positionKey", "clamp"
  ]).policy;
  const tiles = [{ id: "overflow", x: 7, y: 0 }, { id: "c6", x: 6, y: 0 }];
  for (let x = 0; x < 6; x += 1) tiles.push({ id: `c${x}`, x, y: 0 });

  const result = normalizeTilePositions(tiles, { columns: 7, rows: 4 });

  assert.deepEqual([...result.map((tile) => tile.id)], tiles.map((tile) => tile.id));
  const moved = result.filter((tile, index) => tile.x !== tiles[index].x || tile.y !== tiles[index].y);
  assert.deepEqual([...moved.map((tile) => `${tile.id}@${tile.x},${tile.y}`)], ["overflow@0,1"]);
});

test("normalizeTilePositions keeps the first of duplicate in-bounds tiles", () => {
  const { normalizeTilePositions } = loadFunctions([
    "normalizeTilePositions", "findAvailablePositionInSet", "positionKey", "clamp"
  ]).policy;
  const result = normalizeTilePositions(
    [{ id: "a", x: 0, y: 0 }, { id: "b", x: 0, y: 0 }, { id: "c", x: 1, y: 0 }],
    { columns: 3, rows: 1 }
  );
  assert.deepEqual([...result.map((tile) => `${tile.id}@${tile.x},${tile.y}`)], ["a@0,0", "b@2,0", "c@1,0"]);
});

test("shrinking a full row reports only the overflow shortcut as moved", () => {
  const tiles = [{ id: "overflow", x: 7, y: 0 }, { id: "c6", x: 6, y: 0 }];
  for (let x = 0; x < 6; x += 1) tiles.push({ id: `c${x}`, x, y: 0 });
  const policy = createRealPolicyHarness({
    columns: 8, rows: 4, tiles, searchWidget: hiddenSearch, notesWidget: hiddenNotes
  });

  const candidate = policy.prepareGridDimensionCandidate("columns", 7);

  assert.equal(candidate.valid, true);
  assert.deepEqual([...candidate.movedTileIds], ["overflow"]);
  assert.equal(policy.gridDimensionPreviewMessage(candidate), "Releasing will move 1 shortcut.");
});

// Letters are shortcuts, "." is empty. Returns where each moved shortcut went.
function shrinkMoves({ rows, columns, to, dimension = "columns", searchWidget = hiddenSearch, notesWidget = hiddenNotes }) {
  const tiles = [];
  rows.forEach((row, y) => [...row].forEach((id, x) => { if (id !== ".") tiles.push({ id, x, y }); }));
  const policy = createRealPolicyHarness({ columns, rows: rows.length, tiles, searchWidget, notesWidget });
  const candidate = policy.prepareGridDimensionCandidate(dimension, to);
  assert.equal(candidate.valid, true, candidate.message);
  return Object.fromEntries(candidate.tiles
    .filter((tile, index) => tile.x !== tiles[index].x || tile.y !== tiles[index].y)
    .map((tile) => [tile.id, [tile.x, tile.y]]));
}

test("a shrink moves each shortcut that no longer fits to the nearest free cell", () => {
  // The first free cell in reading order would be D's gap at the top left.
  assert.deepEqual(shrinkMoves({ columns: 7, to: 6, rows: [
    "A.CDEFG",
    "HIJKLMN",
    "OPQ.R.S",
    "TU....."
  ] }), { G: [5, 2], N: [5, 3], S: [4, 3] });
  // Rows shrink the same way, toward the bottom edge.
  assert.deepEqual(shrinkMoves({ columns: 4, to: 3, dimension: "rows", rows: [
    "AB..",
    "CDE.",
    "FG.H",
    "..IJ"
  ] }), { I: [2, 2], J: [3, 1] });
});

test("shortcuts under a widget that a shrink slides inward also take the nearest free cell", () => {
  // Notes at columns 6-8 slides to 5-7 and covers Z; C and L leave the cut
  // column. Moves go in reading order, so C takes the gap beside Z first.
  assert.deepEqual(shrinkMoves({
    columns: 9, to: 8,
    searchWidget: { ...hiddenSearch, enabled: true, x: 3, y: 0, width: 5 },
    notesWidget: { ...hiddenNotes, enabled: true, x: 6, y: 2, width: 3, height: 3 },
    rows: [
      "AB......C",
      "DEFGHIJKL",
      "MNOP.Z...",
      "QR..T....",
      "UV..Y...."
    ]
  }), { C: [4, 2], L: [3, 3], Z: [3, 4] });
});

test("a narrower grid shrinks an oversized widget to fit instead of refusing", () => {
  const policy = createRealPolicyHarness({
    columns: 11,
    rows: 7,
    tiles: [],
    searchWidget: { ...hiddenSearch, enabled: true, x: 4, y: 0, width: 7 },
    notesWidget: { ...hiddenNotes, enabled: true, x: 0, y: 2, width: 3, height: 5 }
  });
  const narrower = policy.prepareGridDimensionCandidate("columns", 6);
  assert.equal(narrower.valid, true, narrower.message);
  assert.equal(narrower.searchWidget.width, 6);
  assert.equal(narrower.searchWidget.x, 0);
  assert.equal(policy.gridDimensionPreviewMessage(narrower), "Releasing will shrink Search.");

  const shorter = policy.prepareGridDimensionCandidate("rows", 4);
  assert.equal(shorter.valid, true);
  assert.deepEqual([shorter.notesWidget.width, shorter.notesWidget.height], [3, 4]);
  assert.equal(policy.gridDimensionPreviewMessage(shorter), "Releasing will shrink Notes.");

  const tooSmall = policy.prepareGridDimensionCandidate("columns", 3);
  assert.equal(tooSmall.message, "Search needs at least 4 columns.");
});

test("refusing a shrink names Search when its row is what blocks Notes", () => {
  // At 8x4 Search at the left of a middle row leaves columns 5-7 for Notes.
  // At 7x4 only 2 columns remain beside it, though Search on row 0 would fit.
  const policy = createRealPolicyHarness({
    columns: 8,
    rows: 4,
    tiles: [],
    searchWidget: { ...hiddenSearch, enabled: true, x: 0, y: 1 },
    notesWidget: { ...hiddenNotes, enabled: true, x: 5, y: 0 }
  });
  const candidate = policy.prepareGridDimensionCandidate("columns", 7);
  assert.equal(candidate.valid, false);
  assert.equal(
    candidate.message,
    "Notes cannot fit in this grid with Search where it is. Move Search first."
  );
});

test("refusing a shrink keeps the plain message when no Search position would help", () => {
  const policy = createRealPolicyHarness({
    columns: 8,
    rows: 3,
    tiles: [],
    searchWidget: { ...hiddenSearch, enabled: true, x: 0, y: 0 },
    notesWidget: { ...hiddenNotes, enabled: true, x: 5, y: 0 }
  });
  const candidate = policy.prepareGridDimensionCandidate("columns", 7);
  assert.equal(candidate.valid, false);
  assert.equal(candidate.message, "Notes cannot fit in this grid.");
});

test("widget visibility messages name the cause that blocks placement", () => {
  const { widgetUnavailableMessage } = loadFunctions(["widgetUnavailableMessage"]).policy;
  assert.equal(
    widgetUnavailableMessage("Notes", "3×3", "Move Search to make room", "peer"),
    "Notes needs an available 3×3 area. Move Search to make room, or increase the grid size."
  );
  assert.equal(
    widgetUnavailableMessage("Search", "5×1", "Move Notes to make room", "peer"),
    "Search needs an available 5×1 area. Move Notes to make room, or increase the grid size."
  );
  assert.equal(
    widgetUnavailableMessage("Notes", "3×3", "Move Search", "shortcuts"),
    "Notes needs an available 3×3 area. Increase the grid size or remove shortcuts before showing it."
  );
  assert.equal(
    widgetUnavailableMessage("Notes", "3×3", "Move Search", "size"),
    "Notes needs an available 3×3 area. Increase the grid size."
  );
});

test("grid Undo messages list moves before shrinks, like the slider preview", () => {
  const { policy } = loadFunctions(["gridUndoMessage", "joinNames", "widgetName"]);
  const message = (shortcutsMoved, movedWidgets = [], shrunkWidgets = []) => (
    policy.gridUndoMessage({ shortcutsMoved, movedWidgets, shrunkWidgets })
  );
  assert.equal(message(1), "Moved 1 shortcut");
  assert.equal(message(3, ["notes"]), "Moved 3 shortcuts and Notes");
  assert.equal(message(2, [], ["notes"]), "Moved 2 shortcuts and shrank Notes");
  assert.equal(message(0, [], ["search", "notes"]), "Shrank Search and Notes");
});

test("Notes that a shrink pushes onto Search counts only shortcuts that still fit", () => {
  // At 4 rows Notes clamps to (4,2) on Search's row and must move. G and J
  // leave the cut row, so they do not count against any Notes position:
  // (2,0) and (3,0) each cover one shortcut, and reading order picks (2,0).
  const rows = ["A.....", ".HC.D.", "......", "..EF..", "..GJ.."];
  const tiles = [];
  rows.forEach((row, y) => [...row].forEach((id, x) => { if (id !== ".") tiles.push({ id, x, y }); }));
  const policy = createRealPolicyHarness({
    columns: 6, rows: 5, tiles,
    searchWidget: { ...hiddenSearch, enabled: true, x: 1, y: 2, width: 4 },
    notesWidget: { ...hiddenNotes, enabled: true, x: 4, y: 3, width: 2, height: 2 }
  });
  const candidate = policy.prepareGridDimensionCandidate("rows", 4);
  assert.equal(candidate.valid, true, candidate.message);
  assert.deepEqual([candidate.notesWidget.x, candidate.notesWidget.y], [2, 0]);
  assert.deepEqual(Object.fromEntries(candidate.tiles
    .filter((tile, index) => tile.x !== tiles[index].x || tile.y !== tiles[index].y)
    .map((tile) => [tile.id, [tile.x, tile.y]])), { C: [1, 0], G: [1, 3], J: [4, 3] });
});

test("a shrink clears shortcuts from visible Search but not from hidden Notes", () => {
  // Search slides from columns 3-6 to 2-5 and covers A. Hidden Notes keeps a
  // stored rectangle over B that clamps inward, but it reserves nothing and
  // the preview does not mention it.
  const rows = ["..A....", "....B..", ".......", "......."];
  const tiles = [];
  rows.forEach((row, y) => [...row].forEach((id, x) => { if (id !== ".") tiles.push({ id, x, y }); }));
  const policy = createRealPolicyHarness({
    columns: 7, rows: 4, tiles,
    searchWidget: { ...hiddenSearch, enabled: true, x: 3, y: 0, width: 4 },
    notesWidget: { ...hiddenNotes, x: 4, y: 1, width: 3, height: 3 }
  });
  const candidate = policy.prepareGridDimensionCandidate("columns", 6);
  assert.equal(candidate.valid, true, candidate.message);
  assert.deepEqual([...candidate.tiles.map(({ id, x, y }) => `${id}@${x},${y}`)], ["A@1,0", "B@4,1"]);
  assert.equal(candidate.notesMoved, false);
  assert.equal(policy.gridDimensionPreviewMessage(candidate), "Releasing will move 1 shortcut and Search.");
});

test("a shrink does not warn that hidden Search will move", () => {
  const policy = createRealPolicyHarness({
    columns: 11, rows: 7, tiles: [],
    searchWidget: { ...hiddenSearch, x: 6, y: 5, width: 5 },
    notesWidget: { ...hiddenNotes, enabled: true, x: 0, y: 0, width: 3, height: 3 }
  });
  const candidate = policy.prepareGridDimensionCandidate("columns", 8);
  assert.equal(candidate.valid, true, candidate.message);
  assert.notEqual(candidate.searchWidget.x, 6);
  assert.equal(candidate.searchMoved, false);
  assert.equal(policy.gridDimensionPreviewMessage(candidate), "");
});
