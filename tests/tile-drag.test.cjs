const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function createHarness(tiles) {
  const reverts = [];
  const state = {
    tiles,
    searchWidget: { enabled: false, x: 0, y: 0 },
    layout: { cell: 100, gap: 10 },
    settings: { columns: 3, rows: 2 }
  };
  const harness = loadFunctions(["evaluateTileDrop", "reservedWidgetCells", "prepareTileDrop"], {
    state,
    gridMetrics: () => state.layout,
    gridBounds: () => state.settings,
    searchCellKeys: () => new Set(),
    notesCellKeys: () => new Set(),
    positionKey: (x, y) => `${x}:${y}`,
    renderTile: (tile, options) => reverts.push({ tile, options })
  });
  return { harness, state, reverts };
}

test("an out-of-grid drop is rejected and the original tile is restored", () => {
  const tile = { id: "one", x: 0, y: 0 };
  const { harness, reverts } = createHarness([tile]);

  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.policy.evaluateTileDrop(
      tile,
      { pixelX: 0, pixelY: 0, tileX: 0, tileY: 0, searchCells: new Set() },
      -60,
      0
    ))),
    { valid: false, target: null }
  );

  const result = harness.policy.prepareTileDrop(
    tile,
    { pixelX: 0, pixelY: 0, tileX: 0, tileY: 0, searchCells: new Set() },
    -60,
    0
  );

  assert.equal(result, null);
  assert.deepEqual(JSON.parse(JSON.stringify(reverts)), [{
    tile,
    options: { forcePosition: true }
  }]);
});

test("a drop slightly beyond the left anchor snaps to the left edge cell", () => {
  const tile = { id: "one", x: 1, y: 0 };
  const { harness } = createHarness([tile]);

  const result = harness.policy.prepareTileDrop(
    tile,
    { pixelX: 110, pixelY: 0, tileX: 1, tileY: 0, searchCells: new Set() },
    -130,
    0
  );

  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    tiles: [
      { id: "one", x: 0, y: 0 }
    ],
    changedTiles: [
      { id: "one", x: 0, y: 0 }
    ]
  });
});

test("a drop slightly beyond the right anchor snaps to the right edge cell", () => {
  const tile = { id: "one", x: 1, y: 0 };
  const { harness } = createHarness([tile]);

  const result = harness.policy.prepareTileDrop(
    tile,
    { pixelX: 110, pixelY: 0, tileX: 1, tileY: 0, searchCells: new Set() },
    130,
    0
  );

  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    tiles: [
      { id: "one", x: 2, y: 0 }
    ],
    changedTiles: [
      { id: "one", x: 2, y: 0 }
    ]
  });
});

test("dropping on an empty cell moves only the dragged tile", () => {
  const first = { id: "one", x: 0, y: 0 };
  const second = { id: "two", x: 1, y: 0 };
  const { harness } = createHarness([first, second]);

  const result = harness.policy.prepareTileDrop(
    first,
    { pixelX: 0, pixelY: 0, tileX: 0, tileY: 0, searchCells: new Set() },
    220,
    110
  );

  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    tiles: [
      { id: "one", x: 2, y: 1 },
      { id: "two", x: 1, y: 0 }
    ],
    changedTiles: [
      { id: "one", x: 2, y: 1 }
    ]
  });
});

test("dropping on an occupied cell swaps the two positions", () => {
  const first = { id: "one", x: 0, y: 0 };
  const second = { id: "two", x: 1, y: 0 };
  const { harness } = createHarness([first, second]);

  const result = harness.policy.prepareTileDrop(
    first,
    { pixelX: 0, pixelY: 0, tileX: 0, tileY: 0, searchCells: new Set() },
    110,
    0
  );

  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    tiles: [
      { id: "one", x: 1, y: 0 },
      { id: "two", x: 0, y: 0 }
    ],
    changedTiles: [
      { id: "one", x: 1, y: 0 },
      { id: "two", x: 0, y: 0 }
    ]
  });
});

test("dropping a shortcut onto the search widget is rejected", () => {
  const tile = { id: "tile-a", x: 0, y: 0 };
  const rendered = [];
  const state = {
    tiles: [tile],
    searchWidget: { enabled: true, x: 2, y: 0 }
  };
  const harness = loadFunctions(["evaluateTileDrop", "reservedWidgetCells", "prepareTileDrop"], {
    state,
    gridMetrics: () => ({ cell: 92, gap: 8 }),
    gridBounds: () => ({ columns: 12, rows: 6 }),
    searchCellKeys: () => new Set(["2:0", "3:0", "4:0", "5:0", "6:0"]),
    notesCellKeys: () => new Set(),
    positionKey: (x, y) => `${x}:${y}`,
    renderTile: (...args) => rendered.push(args)
  });

  const result = harness.policy.prepareTileDrop(
    tile,
    { tileX: 0, tileY: 0, pixelX: 0, pixelY: 0, searchCells: new Set(["2:0", "3:0", "4:0", "5:0", "6:0"]) },
    200,
    0
  );

  assert.equal(result, null);
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.policy.evaluateTileDrop(
      tile,
      { tileX: 0, tileY: 0, pixelX: 0, pixelY: 0, searchCells: new Set(["2:0", "3:0", "4:0", "5:0", "6:0"]) },
      200,
      0
    ))),
    { valid: false, target: { x: 2, y: 0 } }
  );
  assert.equal(rendered.length, 1);
  assert.equal(rendered[0][0], tile);
});

test("a drop is re-validated against the live search widget at commit time", () => {
  const tile = { id: "tile-a", x: 0, y: 0 };
  const state = {
    tiles: [tile],
    searchWidget: { enabled: true, x: 2, y: 0 }
  };
  const harness = loadFunctions(["evaluateTileDrop", "reservedWidgetCells", "prepareTileDrop"], {
    state,
    gridMetrics: () => ({ cell: 92, gap: 8 }),
    gridBounds: () => ({ columns: 12, rows: 6 }),
    searchCellKeys: () => new Set(["2:0", "3:0", "4:0", "5:0", "6:0"]),
    notesCellKeys: () => new Set(),
    positionKey: (x, y) => `${x}:${y}`,
    renderTile: () => {}
  });

  // The drag snapshot predates a widget move to (2,0) and is stale, but the
  // commit-time evaluation must still reject the drop onto the widget.
  const result = harness.policy.prepareTileDrop(
    tile,
    { tileX: 0, tileY: 0, pixelX: 0, pixelY: 0, searchCells: new Set() },
    200,
    0
  );

  assert.equal(result, null);
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.policy.evaluateTileDrop(
      tile,
      { tileX: 0, tileY: 0, pixelX: 0, pixelY: 0, searchCells: new Set() },
      200,
      0
    ))),
    { valid: true, target: { x: 2, y: 0 } }
  );
});

test("a persistence failure after dragging restores the original rendered position", async () => {
  const tile = { id: "one", x: 0, y: 0 };
  const failure = new Error("storage unavailable");
  const reverts = [];
  let renderedChanges = false;
  const state = {
    dragging: {
      tile,
      start: {
        moved: true,
        pointerX: 0,
        pointerY: 0,
        scrollLeft: 0,
        scrollTop: 0,
        pixelX: 0,
        pixelY: 0,
        tileX: 0,
        tileY: 0
      }
    },
    suppressNextClick: false
  };
  const harness = loadFunctions(["handlePointerUp", "finishTileDrag", "dropHeldTiles", "boardDragOffset"], {
    state,
    boardWrap: { scrollLeft: 0, scrollTop: 0 },
    holdShortcutMovePreview: (operation) => operation(),
    setTimeout: () => 1,
    stopTileDrag: () => {},
    prepareTileDrop: () => ({
      tiles: [{ ...tile, x: 1 }],
      changedTiles: [{ ...tile, x: 1 }]
    }),
    saveTiles: async () => {
      throw failure;
    },
    renderChangedTiles: () => {
      renderedChanges = true;
    },
    renderTile: (candidate, options) => reverts.push({ candidate, options })
  });
  let prevented = false;

  await assert.rejects(harness.policy.handlePointerUp({
    clientX: 110,
    clientY: 0,
    preventDefault: () => {
      prevented = true;
    }
  }), failure);

  assert.equal(prevented, true);
  assert.equal(state.suppressNextClick, true);
  assert.equal(renderedChanges, false);
  assert.deepEqual(JSON.parse(JSON.stringify(reverts)), [{
    candidate: tile,
    options: { forcePosition: true }
  }]);
});

test("an outside-grid release suppresses its click but permits the next intentional click", async () => {
  const state = { dragging: { pointerId: 1, tile: {}, start: { moved: true, pointerX: 0, pointerY: 0, scrollLeft: 0, scrollTop: 0 } } };
  let expire;
  const { policy } = loadFunctions(["handlePointerUp", "finishTileDrag", "dropHeldTiles", "handleGridClick", "boardDragOffset"], {
    state, boardWrap: { scrollLeft: 0, scrollTop: 0 },
    holdShortcutMovePreview: (operation) => operation(),
    stopTileDrag: () => { state.dragging = null; },
    setTimeout: (callback, delay) => { assert.equal(delay, 0); expire = callback; },
    prepareTileDrop: () => null
  });
  let prevented = 0;
  await policy.handlePointerUp({ pointerId: 1, clientX: -100, clientY: 0, preventDefault: () => prevented++ });
  policy.handleGridClick({ preventDefault: () => prevented++ });
  assert.equal(prevented, 2);
  expire();
  policy.handleGridClick({ target: { closest: () => null }, preventDefault: () => assert.fail("Click must remain usable") });
  assert.equal(state.suppressNextClick, false);
});

test("an outside-grid release without a generated click expires its suppression", async () => {
  const state = { dragging: { tile: {}, start: { moved: true, pointerX: 0, pointerY: 0, scrollLeft: 0, scrollTop: 0 } } };
  let expire;
  const { policy } = loadFunctions(["handlePointerUp", "finishTileDrag", "dropHeldTiles", "handleGridClick", "boardDragOffset"], {
    state, boardWrap: { scrollLeft: 0, scrollTop: 0 }, holdShortcutMovePreview: (operation) => operation(), stopTileDrag: () => { state.dragging = null; },
    setTimeout: callback => { expire = callback; }, prepareTileDrop: () => null
  });
  await policy.handlePointerUp({ clientX: -100, clientY: 0, preventDefault() {} });
  expire();
  policy.handleGridClick({ target: { closest: () => null }, preventDefault: () => assert.fail() });
  assert.equal(state.suppressNextClick, false);
});

test("Escape restores all active grid drags without persisting a drop", () => {
  const state = { dragging: {}, searchDragging: {}, notesDragging: {}, widgetResizing: {} };
  const restored = [];
  const { policy } = loadFunctions(["handleGridDragEscape", "cancelGridDrags"], {
    state,
    handlePointerCancel: () => { restored.push("tile"); state.dragging = null; },
    handleSearchPointerCancel: () => { restored.push("search"); state.searchDragging = null; },
    handleNotesPointerCancel: () => { restored.push("notes"); state.notesDragging = null; },
    handleWidgetResizePointerCancel: () => { restored.push("resize"); state.widgetResizing = null; },
    cancelSelectionGesture() {},
    keyboardDrag: () => null
  });
  let prevented = false;
  policy.handleGridDragEscape({ key: "Escape", preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(restored, ["tile", "search", "notes", "resize"]);
});

test("forced cancellation suppresses only the cancelled pointer's terminal click", () => {
  const handlers = new Map();
  const state = {};
  let expire;
  const { policy } = loadFunctions(["suppressCancelledDragClick"], {
    state,
    document: { addEventListener: (name, handler) => handlers.set(name, handler),
      removeEventListener: name => handlers.delete(name) },
    setTimeout: callback => { expire = callback; return 1; }, clearTimeout() {}
  });
  policy.suppressCancelledDragClick(1);
  handlers.get("pointerup")({ type: "pointerup", pointerId: 2 });
  handlers.get("click")({ preventDefault: () => assert.fail("An unrelated click must remain usable") });
  assert.equal(expire, undefined, "The guard must survive until the original pointer ends");
  handlers.get("pointerup")({ type: "pointerup", pointerId: 1 });
  let prevented = false, stopped = false;
  handlers.get("click")({ preventDefault: () => { prevented = true; }, stopImmediatePropagation: () => { stopped = true; } });
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.equal(handlers.size, 0);
  assert.equal(state.cancelledDragCleanup, null);
  policy.suppressCancelledDragClick(1);
  handlers.get("pointerdown")({ pointerId: 1 });
  assert.equal(handlers.size, 0, "A fresh press must recover from a release outside the document");
});

for (const kind of ["dragging", "searchDragging", "notesDragging"]) {
  test(`a second pointer cannot replace or finish ${kind}`, async () => {
    const drag = { pointerId: 1 };
    const state = { [kind]: drag, searchWidget: { enabled: true }, notesWidget: { enabled: true } };
    const { policy } = loadFunctions([
      "handlePointerDown", "handleSearchPointerDown", "handleNotesPointerDown",
      "handlePointerUp", "handleSearchPointerUp", "handleNotesPointerUp"
    ], { state });
    const event = { button: 0, pointerId: 2 };
    policy.handlePointerDown(event);
    policy.handleSearchPointerDown(event);
    policy.handleNotesPointerDown(event);
    await policy.handlePointerUp(event);
    await policy.handleSearchPointerUp(event);
    await policy.handleNotesPointerUp(event);
    assert.equal(state[kind], drag);
  });
}
