const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function indexHarness(state = {}) {
  return loadFunctions([
    "indexRemoteIconElement",
    "unindexRemoteIconElement",
    "setRemoteIconUrl",
    "clearRemoteIconUrl",
    "preserveOrRevokeEvictedIconObjectUrl",
    "activeRemoteIconUrls",
    "visibleRemoteIconUrls"
  ], {
    state,
    isHttpUrl: (value) => /^https?:\/\//.test(value),
    URL: {
      revokeObjectURL: (objectUrl) => {
        state.revokedObjectUrls.push(objectUrl);
      }
    }
  });
}

function element(dataset = {}) {
  const el = { dataset: { ...dataset }, isConnected: true };
  el.closest = (selector) => {
    if (selector === "dialog") return el.dialog || null;
    if (selector === ".tile") return el.inTile ? {} : null;
    return null;
  };
  return el;
}

test("setRemoteIconUrl indexes the element under its URL", () => {
  const state = { remoteIconElements: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const icon = element();
  harness.policy.setRemoteIconUrl(icon, "https://a.example/icon.png");

  assert.equal(icon.dataset.remoteIconUrl, "https://a.example/icon.png");
  assert.deepEqual([...state.remoteIconElements.get("https://a.example/icon.png")], [icon]);
});

test("assigning the same URL again is idempotent", () => {
  const state = { remoteIconElements: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const icon = element();
  harness.policy.setRemoteIconUrl(icon, "https://a.example/icon.png");
  harness.policy.setRemoteIconUrl(icon, "https://a.example/icon.png");

  assert.equal(state.remoteIconElements.get("https://a.example/icon.png").size, 1);
});

test("reassigning a URL moves the element between index keys", () => {
  const state = { remoteIconElements: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const icon = element();
  harness.policy.setRemoteIconUrl(icon, "https://a.example/icon.png");
  harness.policy.setRemoteIconUrl(icon, "https://b.example/icon.png");

  assert.equal(state.remoteIconElements.has("https://a.example/icon.png"), false);
  assert.deepEqual([...state.remoteIconElements.get("https://b.example/icon.png")], [icon]);
});

test("clearRemoteIconUrl drops the element and removes the key when it was last", () => {
  const state = { remoteIconElements: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const first = element();
  const second = element();
  harness.policy.setRemoteIconUrl(first, "https://a.example/icon.png");
  harness.policy.setRemoteIconUrl(second, "https://a.example/icon.png");

  harness.policy.clearRemoteIconUrl(first);
  assert.equal(state.remoteIconElements.get("https://a.example/icon.png").size, 1);
  assert.equal(first.dataset.remoteIconUrl, undefined);

  harness.policy.clearRemoteIconUrl(second);
  assert.equal(state.remoteIconElements.has("https://a.example/icon.png"), false);
});

test("a shared URL keeps working for the remaining element after one clears", () => {
  const state = {
    remoteIconElements: new Map(),
    activeIconViewUrls: new Set(),
    iconViewGeneration: 0,
    tiles: [],
    revokedObjectUrls: []
  };
  const harness = indexHarness(state);
  const openPreview = element();
  openPreview.dialog = { open: true };
  const closedPreview = element();
  closedPreview.dialog = { open: false };
  const url = "https://preview.example/icon.png";
  harness.policy.setRemoteIconUrl(openPreview, url);
  harness.policy.setRemoteIconUrl(closedPreview, url);
  harness.policy.clearRemoteIconUrl(closedPreview);

  const visible = harness.policy.visibleRemoteIconUrls();
  assert.ok(visible.has(url));
  assert.deepEqual([...state.remoteIconElements.get(url)], [openPreview]);
});

test("preserveOrRevoke moves a visible URL to transient and revokes an invisible one", () => {
  const state = { remoteIconElements: new Map(), transientIconObjectUrls: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const visibleUrl = "https://visible.example/icon.png";
  const hiddenUrl = "https://hidden.example/icon.png";
  const visibleElement = element();
  visibleElement.dialog = { open: true };
  const stateWithElements = {
    ...state,
    remoteIconElements: (() => {
      const map = new Map();
      map.set(visibleUrl, new Set([visibleElement]));
      return map;
    })(),
    tiles: []
  };
  const visibleHarness = indexHarness(stateWithElements);

  visibleHarness.policy.preserveOrRevokeEvictedIconObjectUrl(visibleUrl, { objectUrl: "blob:visible" });
  assert.equal(stateWithElements.transientIconObjectUrls.get(visibleUrl), "blob:visible");
  assert.deepEqual(stateWithElements.revokedObjectUrls, []);

  visibleHarness.policy.preserveOrRevokeEvictedIconObjectUrl(hiddenUrl, { objectUrl: "blob:hidden" });
  assert.equal(stateWithElements.transientIconObjectUrls.has(hiddenUrl), false);
  assert.deepEqual(stateWithElements.revokedObjectUrls, ["blob:hidden"]);
});

test("preserveOrRevoke honors an explicitly passed visible set without scanning", () => {
  const state = { remoteIconElements: new Map(), transientIconObjectUrls: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const visible = new Set(["https://kept.example/icon.png"]);

  harness.policy.preserveOrRevokeEvictedIconObjectUrl(
    "https://kept.example/icon.png",
    { objectUrl: "blob:kept" },
    visible
  );
  assert.equal(state.transientIconObjectUrls.get("https://kept.example/icon.png"), "blob:kept");
  assert.deepEqual(state.revokedObjectUrls, []);
});

test("preserveOrRevoke is a no-op for entries without an object URL", () => {
  const state = { remoteIconElements: new Map(), transientIconObjectUrls: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  harness.policy.preserveOrRevokeEvictedIconObjectUrl(
    "https://empty.example/icon.png",
    { byteSize: 10 },
    new Set(["https://empty.example/icon.png"])
  );
  assert.equal(state.transientIconObjectUrls.size, 0);
  assert.deepEqual(state.revokedObjectUrls, []);
});

function tileLifecycleHarness() {
  const state = { tiles: [], remoteIconElements: new Map() };
  const tileElements = new Map();
  const renderedTileStates = new Map();
  const tileChildRefs = new WeakMap();
  const harness = loadFunctions([
    "indexRemoteIconElement",
    "unindexRemoteIconElement",
    "setRemoteIconUrl",
    "clearRemoteIconUrl",
    "tileChild",
    "clearTileRemoteIconUrl",
    "removeRenderedTile",
    "renderTiles",
    "compareTileReadingOrder",
    "reconcileTileDomOrder",
    "flushMovedTileStyles"
  ], {
    state,
    tileElements,
    renderedTileStates,
    tileChildRefs,
    renderEmptyProfileHint() {},
    syncSelectionWithTiles() {},
    syncBulkAdd() {},
    syncTour() {},
    syncEditorWithBoard() {},
    stopWatchingNewShortcut() {},
    clearNewShortcuts() {},
    renderedTilesProfileId: null,
    shortcutList: { firstElementChild: null, insertBefore() {}, contains: () => false },
    forgetGridTabStop() {},
    syncGridTabStop() {},
    getComputedStyle: () => ({ transform: "" }),
    document: {
      activeElement: null,
      createDocumentFragment: () => ({ append() {} })
    },
    renderTile: () => { throw new Error("renderTile should not run for an empty view"); }
  });
  return { harness, state, tileElements, renderedTileStates };
}

function indexedTile(harness, url) {
  const icon = { dataset: {}, isConnected: true };
  const tile = {
    removed: false,
    querySelector: (selector) => selector === ".icon-art" ? icon : null,
    remove() {
      this.removed = true;
      icon.isConnected = false;
    }
  };
  harness.policy.setRemoteIconUrl(icon, url);
  return { tile, icon };
}

test("removing a rendered tile unindexes its icon child instead of the tile wrapper", () => {
  const { harness, state, tileElements, renderedTileStates } = tileLifecycleHarness();
  const { tile, icon } = indexedTile(harness, "https://a.example/icon.png");
  tileElements.set("tile-a", tile);
  renderedTileStates.set("tile-a", {});

  harness.policy.removeRenderedTile("tile-a");

  assert.equal(tile.removed, true);
  assert.equal(icon.dataset.remoteIconUrl, undefined);
  assert.equal(state.remoteIconElements.size, 0);
  assert.equal(tileElements.has("tile-a"), false);
  assert.equal(renderedTileStates.has("tile-a"), false);
});

test("full reconciliation unindexes every removed tile icon", () => {
  const { harness, state, tileElements } = tileLifecycleHarness();
  for (let index = 0; index < 20; index += 1) {
    const { tile } = indexedTile(harness, `https://icons.example/${index}.png`);
    tileElements.set(`tile-${index}`, tile);
  }

  harness.policy.renderTiles();

  assert.equal(tileElements.size, 0);
  assert.equal(state.remoteIconElements.size, 0);
});

test("repeated tile creation and removal cannot grow the remote-icon index", () => {
  const { harness, state, tileElements } = tileLifecycleHarness();
  for (let index = 0; index < 100; index += 1) {
    const id = `tile-${index}`;
    const { tile } = indexedTile(harness, `https://icons.example/${index}.png`);
    tileElements.set(id, tile);
    harness.policy.removeRenderedTile(id);
  }

  assert.equal(state.remoteIconElements.size, 0);
});
