const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const layoutPolicy = require("../widget-layout-policy.js");

const { movedShortcutIds, widgetLayoutSnapshot } = layoutPolicy;

function snapshot(tiles, extra = {}) {
  return widgetLayoutSnapshot({
    tiles,
    searchWidget: { enabled: false, x: 0, y: 0, width: 5 },
    notesWidget: { enabled: false, x: 0, y: 0, width: 3, height: 3 },
    ...extra
  }, { columns: 6, rows: 4 });
}

function fakeElement(id) {
  const classes = new Set();
  const attributes = new Map();
  return {
    dataset: { id },
    classList: {
      contains: (name) => classes.has(name),
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name))
    },
    link: {
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: (name) => attributes.delete(name)
    },
    classes,
    describedBy: () => attributes.get("aria-describedby")
  };
}

test("only shortcuts whose cell changed count as moved, minus the dragged ones", () => {
  const before = snapshot([
    { id: "dragged", x: 0, y: 0 },
    { id: "pushed", x: 1, y: 0 },
    { id: "still", x: 2, y: 0 },
    { id: "deleted", x: 3, y: 0 }
  ]);
  const after = snapshot([
    { id: "dragged", x: 1, y: 0 },
    { id: "pushed", x: 0, y: 0 },
    { id: "still", x: 2, y: 0 },
    { id: "added", x: 4, y: 0 }
  ]);
  assert.deepEqual(movedShortcutIds(before, after, ["dragged"]), ["pushed"]);
  assert.deepEqual(movedShortcutIds(before, after).sort(), ["dragged", "pushed"]);
  assert.deepEqual(movedShortcutIds(before, before), []);
});

// Loads the real mark, render and description code over fake tiles.
function createMarkHarness({ newIds = [] } = {}) {
  const tileElements = new Map(["a", "b", "c"].map((id) => [id, fakeElement(id)]));
  const context = {
    tileElements,
    movedShortcutMarks: new Set(),
    newShortcutIds: new Set(newIds),
    seenNewShortcutIds: new Set(),
    storedUnseenShortcutIds: new Set(),
    pendingUnseenShortcutChanges: new Map(),
    clearedNewShortcutIds: new Set(),
    visibleNewShortcutIds: new Set(),
    newShortcutObserver: null,
    observeNewShortcut() {},
    cancelNewShortcutSeenTimer() {},
    queueUnseenShortcutChange() {},
    tileChild: (element) => element.link
  };
  const sandbox = loadFunctions(
    ["markMovedShortcuts", "clearMovedShortcuts", "syncMovedShortcutMark", "syncNewShortcutMark",
      "clearNewShortcuts", "syncTileDescription"],
    context
  );
  return { ...sandbox, tileElements, context };
}

test("marking returns only shortcuts that were not marked already", () => {
  const { policy, tileElements } = createMarkHarness();
  assert.deepEqual([...policy.markMovedShortcuts(["a", "b"])], ["a", "b"]);
  assert.deepEqual([...policy.markMovedShortcuts(["b", "c"])], ["c"]);
  for (const id of ["a", "b", "c"]) assert.ok(tileElements.get(id).classes.has("is-moved"));
  assert.equal(tileElements.get("a").describedBy(), "tileMovedDescription");
  policy.clearMovedShortcuts(["a"]);
  assert.equal(tileElements.get("a").classes.has("is-moved"), false);
  assert.equal(tileElements.get("a").describedBy(), undefined);
  assert.ok(tileElements.get("b").classes.has("is-moved"));
});

test("a new mark outranks a moved mark on the same shortcut", () => {
  const { policy, tileElements, context } = createMarkHarness();
  const element = tileElements.get("a");
  policy.markMovedShortcuts(["a"]);
  context.newShortcutIds.add("a");
  policy.syncNewShortcutMark(element, "a");
  assert.ok(element.classes.has("is-new"));
  assert.equal(element.classes.has("is-moved"), false);
  assert.equal(element.describedBy(), "tileNewDescription");
});

test("a re-rendered tile gets its moved mark back", () => {
  const { policy, context } = createMarkHarness();
  policy.markMovedShortcuts(["a"]);
  // renderTiles builds a new element, for example after a profile switch.
  const fresh = fakeElement("a");
  context.tileElements.set("a", fresh);
  policy.syncNewShortcutMark(fresh, "a");
  assert.ok(fresh.classes.has("is-moved"));
  assert.equal(fresh.describedBy(), "tileMovedDescription");
});

test("touching a shortcut clears both marks, also when the IDs come as an iterator", () => {
  const { policy, tileElements, context } = createMarkHarness();
  policy.markMovedShortcuts(["a", "b"]);
  context.newShortcutIds.add("c");
  policy.syncNewShortcutMark(tileElements.get("c"), "c");
  policy.clearNewShortcuts(new Map([["a", 0], ["c", 0]]).keys());
  assert.equal(tileElements.get("a").classes.has("is-moved"), false);
  assert.equal(tileElements.get("c").classes.has("is-new"), false);
  assert.ok(tileElements.get("b").classes.has("is-moved"));
  assert.deepEqual([...context.movedShortcutMarks], ["b"]);
});

function createUndoOfferHarness({ showing = true } = {}) {
  const harness = createMarkHarness();
  let sandbox = null;
  sandbox = loadFunctions(["offerLayoutUndo"], {
    markMovedShortcuts: harness.policy.markMovedShortcuts,
    movedShortcutIds,
    sameWidgetLayout: layoutPolicy.sameWidgetLayout,
    gridResizeSideEffects: layoutPolicy.gridResizeSideEffects,
    widgetLayoutSideEffects: layoutPolicy.widgetLayoutSideEffects,
    gridUndoMessage: () => "Moved",
    layoutUndoMessage: () => "Moved",
    pendingLayoutUndo: null,
    clearMovedShortcuts: harness.policy.clearMovedShortcuts,
    dismissShortcutUndoNotification() {
      sandbox.pendingLayoutUndo = null;
    },
    showStackedNotification() {},
    startShortcutUndoTimer() {},
    shortcutUndoMessage: {},
    shortcutUndoStatus: {},
    shortcutUndoButton: {},
    labelShortcutUndoButton() {},
    shortcutUndoShowing: () => showing,
    shortcutUndoNotification: {}
  });
  return { ...harness, offer: sandbox.policy.offerLayoutUndo, sandbox };
}

test("dragging one selected shortcut onto another is a swap and marks nothing", () => {
  const { offer, context } = createUndoOfferHarness();
  const before = snapshot([{ id: "a", x: 0, y: 0 }, { id: "b", x: 1, y: 0 }]);
  const after = snapshot([{ id: "a", x: 1, y: 0 }, { id: "b", x: 0, y: 0 }]);
  offer("shortcuts", before, after, "p", { groupIds: ["a"] });
  assert.equal(context.movedShortcutMarks.size, 0);
});

test("a group drop marks the shortcuts it displaced, not the group", () => {
  const { offer, sandbox, tileElements } = createUndoOfferHarness();
  const before = snapshot([{ id: "a", x: 0, y: 0 }, { id: "b", x: 1, y: 0 }, { id: "c", x: 2, y: 0 }]);
  const after = snapshot([{ id: "a", x: 1, y: 0 }, { id: "b", x: 2, y: 0 }, { id: "c", x: 0, y: 0 }]);
  offer("shortcuts", before, after, "p", { groupIds: ["a", "b"] });
  assert.ok(tileElements.get("c").classes.has("is-moved"));
  assert.equal(tileElements.get("a").classes.has("is-moved"), false);
  assert.equal(tileElements.get("b").classes.has("is-moved"), false);
  assert.deepEqual([...sandbox.pendingLayoutUndo.markedIds], ["c"]);
});

test("a keyboard move marks nothing but still offers Undo", () => {
  const { offer, sandbox, context } = createUndoOfferHarness();
  const before = snapshot([{ id: "a", x: 0, y: 0 }, { id: "b", x: 1, y: 0 }, { id: "c", x: 2, y: 0 }]);
  const after = snapshot([{ id: "a", x: 1, y: 0 }, { id: "b", x: 2, y: 0 }, { id: "c", x: 0, y: 0 }]);
  offer("shortcuts", before, after, "p", { groupIds: ["a", "b"], keyboard: true });
  assert.equal(context.movedShortcutMarks.size, 0);
  assert.deepEqual([...sandbox.pendingLayoutUndo.markedIds], []);
});

test("a widget move into empty cells marks nothing and offers no Undo", () => {
  const { offer, sandbox, context } = createUndoOfferHarness();
  const tiles = [{ id: "a", x: 0, y: 0 }];
  offer("search", snapshot(tiles), snapshot(tiles, {
    searchWidget: { enabled: true, x: 0, y: 2, width: 5 }
  }), "p");
  assert.equal(context.movedShortcutMarks.size, 0);
  assert.equal(sandbox.pendingLayoutUndo, null);
});

test("merged grid resizes keep every mark they made for one Undo to take back", () => {
  const { offer, sandbox } = createUndoOfferHarness();
  const first = snapshot([{ id: "a", x: 5, y: 0 }, { id: "b", x: 4, y: 0 }]);
  const second = { ...snapshot([{ id: "a", x: 0, y: 1 }, { id: "b", x: 4, y: 0 }]), columns: 5 };
  const third = { ...snapshot([{ id: "a", x: 0, y: 1 }, { id: "b", x: 1, y: 1 }]), columns: 4 };
  offer("grid", first, second, "p");
  offer("grid", second, third, "p");
  assert.deepEqual([...sandbox.pendingLayoutUndo.markedIds], ["a", "b"]);
});

test("a grid step after the notification fades offers its own Undo instead of merging", () => {
  const { offer, sandbox } = createUndoOfferHarness({ showing: false });
  const first = snapshot([{ id: "a", x: 5, y: 0 }, { id: "b", x: 4, y: 0 }]);
  const second = { ...snapshot([{ id: "a", x: 0, y: 1 }, { id: "b", x: 4, y: 0 }]), columns: 5 };
  const third = { ...snapshot([{ id: "a", x: 0, y: 1 }, { id: "b", x: 1, y: 1 }]), columns: 4 };
  offer("grid", first, second, "p");
  offer("grid", second, third, "p");
  assert.equal(sandbox.pendingLayoutUndo.before, second);
  assert.deepEqual([...sandbox.pendingLayoutUndo.markedIds], ["b"]);
});

test("merged grid steps that put every shortcut back drop their marks", () => {
  const { offer, sandbox, context } = createUndoOfferHarness();
  const first = snapshot([{ id: "a", x: 5, y: 0 }]);
  const second = { ...snapshot([{ id: "a", x: 0, y: 1 }]), columns: 5 };
  offer("grid", first, second, "p");
  assert.deepEqual([...context.movedShortcutMarks], ["a"]);
  offer("grid", second, first, "p");
  assert.equal(sandbox.pendingLayoutUndo, null);
  assert.equal(context.movedShortcutMarks.size, 0);
});

test("a shortcut already marked by an earlier move is not Undo's to take back", () => {
  const { offer, sandbox, policy } = createUndoOfferHarness();
  policy.markMovedShortcuts(["b"]);
  const before = snapshot([{ id: "a", x: 0, y: 0 }, { id: "b", x: 1, y: 0 }, { id: "c", x: 2, y: 0 }]);
  const after = snapshot([{ id: "a", x: 0, y: 0 }, { id: "b", x: 3, y: 0 }, { id: "c", x: 4, y: 0 }]);
  offer("notes", before, after, "p");
  assert.deepEqual([...sandbox.pendingLayoutUndo.markedIds], ["c"]);
});

test("showing a widget marks what it moved only in the profile it moved them in", () => {
  const marked = [];
  const state = { activeProfileId: "p", activeProfile: { id: "p" } };
  const after = snapshot([{ id: "a", x: 2, y: 2 }]);
  const { policy } = loadFunctions(["markShortcutsMovedSince"], {
    state,
    movedShortcutIds,
    widgetLayoutOf: () => after,
    markMovedShortcuts: (ids) => marked.push(...ids)
  });
  const before = snapshot([{ id: "a", x: 0, y: 0 }]);
  policy.markShortcutsMovedSince(null, "p");
  assert.deepEqual(marked, []);
  state.activeProfileId = "q";
  policy.markShortcutsMovedSince(before, "p");
  assert.deepEqual(marked, []);
  state.activeProfileId = "p";
  policy.markShortcutsMovedSince(before, "p");
  assert.deepEqual(marked, ["a"]);
});
