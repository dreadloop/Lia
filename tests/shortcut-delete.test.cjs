const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test("shortcut deletion does not change the rendered grid before persistence succeeds", async () => {
  const tile = {
    id: "shortcut-1",
    title: "Example",
    url: "https://example.test/",
    image: "",
    x: 0,
    y: 0
  };
  const state = {
    activeProfileId: "profile-1",
    tiles: [tile]
  };
  const write = deferred();
  let removed = false;
  let notificationShown = false;
  const savingStates = [];
  const harness = loadFunctions(["handleDelete"], {
    form: { dataset: {} },
    fields: { id: { value: tile.id } },
    state,
    setTileEditorSaving: (saving) => savingStates.push(saving),
    saveTiles: async (tiles) => {
      await write.promise;
      state.tiles = tiles;
    },
    updateGridLayout: () => {},
    removeRenderedTile: () => {
      removed = true;
    },
    closeEditor: () => {},
    showShortcutUndoNotification: () => {
      notificationShown = true;
    },
    isProfileAssetRef: () => false,
    scheduleProfileAssetCleanup: () => {}
  });

  const deletion = harness.policy.handleDelete();
  await Promise.resolve();
  assert.equal(removed, false);
  assert.equal(notificationShown, false);
  assert.equal(state.tiles.length, 1);

  write.resolve();
  await deletion;
  assert.equal(removed, true);
  assert.equal(notificationShown, true);
  assert.equal(state.tiles.length, 0);
  assert.deepEqual(savingStates, [true, false]);
});

test("a failed shortcut deletion leaves the editor and rendered grid unchanged", async () => {
  const failure = new Error("storage unavailable");
  const tile = { id: "shortcut-1", title: "Example", x: 0, y: 0 };
  let removed = false;
  let editorClosed = false;
  let notificationShown = false;
  const savingStates = [];
  const harness = loadFunctions(["handleDelete"], {
    form: { dataset: {} },
    fields: { id: { value: tile.id } },
    state: {
      activeProfileId: "profile-1",
      tiles: [tile]
    },
    setTileEditorSaving: (saving) => savingStates.push(saving),
    saveTiles: async () => {
      throw failure;
    },
    updateGridLayout: () => {},
    removeRenderedTile: () => {
      removed = true;
    },
    closeEditor: () => {
      editorClosed = true;
    },
    showShortcutUndoNotification: () => {
      notificationShown = true;
    },
    isProfileAssetRef: () => false,
    scheduleProfileAssetCleanup: () => {}
  });

  await assert.rejects(harness.policy.handleDelete(), failure);
  assert.equal(removed, false);
  assert.equal(editorClosed, false);
  assert.equal(notificationShown, false);
  assert.deepEqual(savingStates, [true, false]);
});

test("undo merges the deleted shortcut into the latest grid and persists before rendering", async () => {
  const deleted = {
    id: "shortcut-1",
    title: "Deleted",
    url: "https://deleted.test/",
    image: "",
    x: 0,
    y: 0
  };
  const existing = {
    id: "shortcut-2",
    title: "Existing",
    url: "https://existing.test/",
    image: "",
    x: 1,
    y: 0
  };
  const pending = {
    entries: [{ tile: deleted, index: 0 }],
    profileId: "profile-1",
    assetSnapshots: []
  };
  const state = {
    activeProfileId: "profile-1",
    tiles: [existing]
  };
  const write = deferred();
  let rendered = false;
  let dismissedWith = null;
  const harness = loadFunctions(["handleUndoShortcutDeletion", "placeRestoredShortcuts", "deletedShortcutsLabel", "compareTileReadingOrder"], {
    pendingShortcutDeletion: pending,
    shortcutUndoButton: { disabled: false, textContent: "Undo" },
    shortcutUndoMessage: { textContent: "" },
    shortcutUndoStatus: { textContent: "" },
    shortcutUndoFocusMayMove: () => true,
    shortcutUndoShowing: () => true,
    reshowShortcutUndoNotification() {},
    confirmFadedShortcutUndo() {},
    state,
    findTile: (id) => state.tiles.find((tile) => tile.id === id),
    occupiedGridPositions: () => new Set(state.tiles.map((tile) => `${tile.x}:${tile.y}`)),
    positionKey: (x, y) => `${x}:${y}`,
    findAvailablePositionInSet: () => ({ x: 2, y: 0 }),
    saveTiles: async (tiles) => {
      await write.promise;
      state.tiles = tiles;
    },
    pauseShortcutUndoTimer: () => {},
    dismissShortcutUndoNotification: (options) => {
      dismissedWith = options;
    },
    showShortcutUndoFailure: () => {},
    updateGridLayout: () => {},
    renderTiles: () => {
      rendered = true;
    },
    tileElements: new Map(),
    startShortcutUndoTimer: () => {},
    reportStorageError: () => {},
    console
  });

  const restoration = harness.policy.handleUndoShortcutDeletion();
  await Promise.resolve();
  assert.equal(rendered, false);
  assert.deepEqual(state.tiles, [existing]);

  write.resolve();
  await restoration;
  assert.equal(rendered, true);
  assert.deepEqual(
    JSON.parse(JSON.stringify(state.tiles)),
    [deleted, existing]
  );
  assert.deepEqual(JSON.parse(JSON.stringify(dismissedWith)), { cleanup: false });
});

test("undo moves a shortcut to an open cell when its original position was reused", async () => {
  const deleted = {
    id: "shortcut-1",
    title: "Deleted",
    url: "https://deleted.test/",
    image: "",
    x: 0,
    y: 0
  };
  const replacement = {
    id: "shortcut-2",
    title: "Replacement",
    url: "https://replacement.test/",
    image: "",
    x: 0,
    y: 0
  };
  const state = {
    activeProfileId: "profile-1",
    tiles: [replacement]
  };
  const harness = loadFunctions(["handleUndoShortcutDeletion", "placeRestoredShortcuts", "deletedShortcutsLabel", "compareTileReadingOrder"], {
    pendingShortcutDeletion: {
      entries: [{ tile: deleted, index: 0 }],
      profileId: "profile-1",
      assetSnapshots: []
    },
    shortcutUndoButton: { disabled: false, textContent: "Undo" },
    shortcutUndoMessage: { textContent: "" },
    shortcutUndoStatus: { textContent: "" },
    shortcutUndoFocusMayMove: () => true,
    shortcutUndoShowing: () => true,
    reshowShortcutUndoNotification() {},
    confirmFadedShortcutUndo() {},
    state,
    findTile: (id) => state.tiles.find((tile) => tile.id === id),
    occupiedGridPositions: () => new Set(state.tiles.map((tile) => `${tile.x}:${tile.y}`)),
    positionKey: (x, y) => `${x}:${y}`,
    findAvailablePositionInSet: () => ({ x: 1, y: 0 }),
    saveTiles: async (tiles) => {
      state.tiles = tiles;
    },
    pauseShortcutUndoTimer: () => {},
    dismissShortcutUndoNotification: () => {},
    showShortcutUndoFailure: () => {},
    updateGridLayout: () => {},
    renderTiles: () => {},
    tileElements: new Map(),
    startShortcutUndoTimer: () => {},
    reportStorageError: () => {},
    console
  });

  await harness.policy.handleUndoShortcutDeletion();
  assert.deepEqual(
    JSON.parse(JSON.stringify(state.tiles)),
    [
      { ...deleted, x: 1, y: 0 },
      replacement
    ]
  );
});

test("a failed undo write does not restore the rendered shortcut and remains retryable", async () => {
  const failure = new Error("storage unavailable");
  failure.name = "StorageError";
  const deleted = {
    id: "shortcut-1",
    title: "Deleted",
    url: "https://deleted.test/",
    image: "",
    x: 0,
    y: 0
  };
  const pending = {
    entries: [{ tile: deleted, index: 0 }],
    profileId: "profile-1",
    assetSnapshots: []
  };
  let rendered = false;
  let storageErrors = 0;
  const shortcutUndoButton = { disabled: false, textContent: "Undo" };
  const shortcutUndoMessage = { textContent: "" };
  const shortcutUndoStatus = { textContent: "" };
  const harness = loadFunctions(["handleUndoShortcutDeletion", "placeRestoredShortcuts", "deletedShortcutsLabel", "compareTileReadingOrder"], {
    pendingShortcutDeletion: pending,
    shortcutUndoButton,
    shortcutUndoMessage,
    shortcutUndoStatus,
    shortcutUndoFocusMayMove: () => true,
    shortcutUndoShowing: () => true,
    reshowShortcutUndoNotification() {},
    confirmFadedShortcutUndo() {},
    labelShortcutUndoButton: (text) => {
      shortcutUndoButton.textContent = text;
    },
    state: {
      activeProfileId: "profile-1",
      tiles: []
    },
    findTile: () => null,
    occupiedGridPositions: () => new Set(),
    positionKey: (x, y) => `${x}:${y}`,
    findAvailablePositionInSet: () => ({ x: 0, y: 0 }),
    saveTiles: async () => {
      throw failure;
    },
    pauseShortcutUndoTimer: () => {},
    dismissShortcutUndoNotification: () => {},
    showShortcutUndoFailure: () => {},
    updateGridLayout: () => {},
    renderTiles: () => {
      rendered = true;
    },
    tileElements: new Map(),
    startShortcutUndoTimer: () => {},
    reportStorageError: () => {
      storageErrors += 1;
    },
    console
  });

  await harness.policy.handleUndoShortcutDeletion();
  assert.equal(rendered, false);
  assert.equal(shortcutUndoButton.disabled, false);
  assert.equal(shortcutUndoButton.textContent, "Try again");
  assert.equal(shortcutUndoMessage.textContent, "Could not restore \"Deleted\"");
  assert.equal(storageErrors, 1);
});
