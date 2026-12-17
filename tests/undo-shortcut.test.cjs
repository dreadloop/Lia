const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

// A focus target that answers closest() for tag names and contenteditable
// attribute selectors, walking up through its parents.
function element({ tag = "div", type, contenteditable, parent = null } = {}) {
  const node = { tag, type, contenteditable, parent };
  const matches = (current, selector) => selector.split(",").map((part) => part.trim()).some((part) => {
    const attribute = /^\[contenteditable="([^"]*)"\]$/.exec(part);
    return attribute ? current.contenteditable === attribute[1] : part === current.tag;
  });
  node.closest = (selector) => {
    for (let current = node; current; current = current.parent) {
      if (matches(current, selector)) return current;
    }
    return null;
  };
  return node;
}

function keyboardEvent(overrides = {}) {
  return {
    key: "z",
    code: "KeyZ",
    keyCode: 90,
    altKey: false,
    ctrlKey: false,
    metaKey: true,
    shiftKey: false,
    defaultPrevented: false,
    repeat: false,
    isComposing: false,
    target: element({ tag: "body" }),
    getModifierState: () => false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...overrides
  };
}

function createHarness({
  state = {}, notification = {}, button = {}, pending = {}, dialogOpen = false, boardUnchanged = true,
  menus = {}, running = false
} = {}) {
  let undone = 0;
  let dropped = 0;
  const shortcutUndoNotification = {
    hidden: false,
    classList: { contains: (name) => (notification.leaving ? name === "is-leaving" : false) },
    ...notification
  };
  const context = loadFunctions([
    "isTextEntryTarget",
    "isUndoShortcut",
    "shortcutUndoShowing",
    "fadedShortcutUndoCurrent",
    "shortcutUndoAvailable",
    "handleUndoShortcutKeydown",
    "endStaleFadedShortcutUndo"
  ], {
    currentPlatform: () => "macOS",
    document: { querySelector: (selector) => (selector === "dialog[open]" && dialogOpen ? {} : null) },
    state: {
      dragging: null,
      searchDragging: null,
      notesDragging: null,
      selectionGesture: null,
      gridDimensionPreview: null,
      heldGridDimensionPreview: null,
      activeProfileId: "p1",
      activeProfile: { id: "p1" },
      ...state
    },
    pendingLayoutUndo: null,
    pendingShortcutDeletion: { entries: [], profileId: "p1", after: {} },
    ...pending,
    shortcutUndoNotification,
    shortcutUndoButton: { hidden: false, disabled: false, ...button },
    shortcutUndoRunning: running,
    copyToMenu: { hidden: !menus.copyTo },
    searchProviderMenu: { hidden: !menus.searchProvider },
    widgetLayoutOf: () => ({}),
    sameWidgetLayout: () => boardUnchanged,
    dismissShortcutUndoNotification: () => {
      dropped += 1;
    },
    runShortcutUndo: () => {
      undone += 1;
    }
  });
  return { ...context, undone: () => undone, dropped: () => dropped };
}

test("Cmd+Z on macOS and Ctrl+Z elsewhere are the undo shortcut", () => {
  const { policy } = createHarness();
  assert.equal(policy.isUndoShortcut(keyboardEvent(), "macOS"), true);
  assert.equal(policy.isUndoShortcut(keyboardEvent({ metaKey: false, ctrlKey: true }), "Windows"), true);
  assert.equal(policy.isUndoShortcut(keyboardEvent({ metaKey: false, ctrlKey: true }), "Linux"), true);
  // The other platform's key does nothing.
  assert.equal(policy.isUndoShortcut(keyboardEvent({ metaKey: false, ctrlKey: true }), "macOS"), false);
  assert.equal(policy.isUndoShortcut(keyboardEvent(), "Windows"), false);
});

test("the undo shortcut follows the typed Z, and the Z key on layouts without one", () => {
  const { policy } = createHarness();
  // Dvorak puts Z elsewhere; the key that types z is the one that undoes.
  assert.equal(policy.isUndoShortcut(keyboardEvent({ key: "z", code: "Slash" }), "macOS"), true);
  assert.equal(policy.isUndoShortcut(keyboardEvent({ key: ";", code: "KeyZ" }), "macOS"), false);
  // A Cyrillic layout reports another letter on the Z key.
  assert.equal(policy.isUndoShortcut(keyboardEvent({ key: "я", code: "KeyZ" }), "macOS"), true);
});

test("redo, other modifiers, composition, and handled events are not the undo shortcut", () => {
  const { policy } = createHarness();
  const ignored = [
    { shiftKey: true, key: "Z" },
    { altKey: true },
    { ctrlKey: true },
    { metaKey: false },
    { getModifierState: (modifier) => modifier === "AltGraph" },
    { isComposing: true },
    { keyCode: 229 },
    { defaultPrevented: true },
    { key: "y", code: "KeyY" }
  ];
  for (const overrides of ignored) {
    assert.equal(policy.isUndoShortcut(keyboardEvent(overrides), "macOS"), false, JSON.stringify(overrides));
  }
});

test("text fields keep their own undo; sliders, checkboxes, selects, and buttons do not have one", () => {
  const { policy } = createHarness();
  const notes = element({ tag: "textarea" });
  const search = element({ tag: "input", type: "search" });
  const untyped = element({ tag: "input" });
  const editable = element({ tag: "div", contenteditable: "true" });
  const insideEditable = element({ tag: "span", parent: element({ tag: "div", contenteditable: "plaintext-only" }) });
  for (const target of [notes, search, untyped, editable, insideEditable]) {
    assert.equal(policy.isTextEntryTarget(target), true);
    assert.equal(policy.isUndoShortcut(keyboardEvent({ target }), "macOS"), false);
  }
  for (const target of [
    element({ tag: "input", type: "range" }),
    element({ tag: "input", type: "checkbox" }),
    element({ tag: "select" }),
    element({ tag: "button" }),
    element({ tag: "body" }),
    null
  ]) {
    assert.equal(policy.isTextEntryTarget(target), false);
    assert.equal(policy.isUndoShortcut(keyboardEvent({ target }), "macOS"), true);
  }
});

test("the undo shortcut presses Undo while the notification offers it", () => {
  for (const pending of [
    { pendingShortcutDeletion: { entries: [] } },
    { pendingShortcutDeletion: null, pendingLayoutUndo: { kind: "grid", profileId: "p1", after: {} } }
  ]) {
    const harness = createHarness({ pending });
    const event = keyboardEvent();
    harness.policy.handleUndoShortcutKeydown(event);
    assert.equal(event.defaultPrevented, true);
    assert.equal(harness.undone(), 1);
  }
});

test("the undo shortcut leaves the key alone when there is nothing to undo", () => {
  const cases = [
    { pending: { pendingShortcutDeletion: null, pendingLayoutUndo: null } },
    // A failure message hides the button.
    { button: { hidden: true } },
    // An Undo is already saving.
    { button: { disabled: true } },
    { notification: { hidden: true }, button: { disabled: true } },
    // A pressed Undo whose notification finished leaving is still saving.
    { notification: { hidden: true }, running: true },
    { running: true }
  ];
  for (const options of cases) {
    const harness = createHarness(options);
    const event = keyboardEvent();
    harness.policy.handleUndoShortcutKeydown(event);
    assert.equal(event.defaultPrevented, false, JSON.stringify(options));
    assert.equal(harness.undone(), 0, JSON.stringify(options));
  }
});

test("the undo shortcut waits out dialogs, drags, selection boxes, held sliders, and key repeat", () => {
  const cases = [
    { dialogOpen: true },
    // Menus that take the keyboard: the selection bar's Copy to and the
    // search engine menu.
    { menus: { copyTo: true } },
    { menus: { searchProvider: true } },
    { state: { dragging: {} } },
    { state: { searchDragging: {} } },
    { state: { notesDragging: {} } },
    { state: { selectionGesture: {} } },
    { state: { gridDimensionPreview: {} } },
    { state: { heldGridDimensionPreview: {} } }
  ];
  for (const options of cases) {
    const harness = createHarness(options);
    harness.policy.handleUndoShortcutKeydown(keyboardEvent());
    assert.equal(harness.undone(), 0, JSON.stringify(options));
  }
  const harness = createHarness();
  const repeated = keyboardEvent({ repeat: true });
  harness.policy.handleUndoShortcutKeydown(repeated);
  assert.equal(harness.undone(), 0);
  assert.equal(repeated.defaultPrevented, false);
});

test("the undo shortcut still undoes after the notification fades, while the board is unchanged", () => {
  for (const notification of [{ hidden: true }, { leaving: true }]) {
    for (const pending of [
      { pendingShortcutDeletion: { entries: [], profileId: "p1", after: {} } },
      { pendingShortcutDeletion: null, pendingLayoutUndo: { kind: "notes", profileId: "p1", after: {} } }
    ]) {
      const harness = createHarness({ notification, pending });
      const event = keyboardEvent();
      harness.policy.handleUndoShortcutKeydown(event);
      assert.equal(event.defaultPrevented, true, JSON.stringify({ notification, pending }));
      assert.equal(harness.undone(), 1);
      assert.equal(harness.dropped(), 0);
    }
  }
});

test("a faded Undo ends once the board changes or the profile switches", () => {
  const cases = [
    { boardUnchanged: false },
    { state: { activeProfileId: "p2", activeProfile: { id: "p2" } } },
    // A deletion made in a profile that was not showing has no board to match.
    { pending: { pendingShortcutDeletion: { entries: [], profileId: "p1", after: null } } }
  ];
  for (const options of cases) {
    const harness = createHarness({ ...options, notification: { hidden: true } });
    const event = keyboardEvent();
    harness.policy.handleUndoShortcutKeydown(event);
    assert.equal(event.defaultPrevented, false, JSON.stringify(options));
    assert.equal(harness.undone(), 0);
    assert.equal(harness.dropped(), 1, JSON.stringify(options));
  }
  // While the notification shows, its own Undo reports a changed layout.
  const showing = createHarness({ boardUnchanged: false });
  showing.policy.handleUndoShortcutKeydown(keyboardEvent());
  assert.equal(showing.undone(), 1);
});

test("a saved change that moves the board past a faded Undo ends it, even if reversed later", () => {
  // Every committed save and batch of changes from another tab runs this check.
  const moved = createHarness({ notification: { hidden: true }, boardUnchanged: false });
  moved.policy.endStaleFadedShortcutUndo();
  assert.equal(moved.dropped(), 1);
  // A save that leaves the layout as the action left it, such as a rename, keeps it.
  const renamed = createHarness({ notification: { hidden: true } });
  renamed.policy.endStaleFadedShortcutUndo();
  assert.equal(renamed.dropped(), 0);
  // While the notification shows, its own Undo handles a changed layout, and an
  // Undo that is saving changes the layout itself.
  for (const options of [
    { boardUnchanged: false },
    { notification: { hidden: true }, boardUnchanged: false, running: true },
    { notification: { hidden: true }, boardUnchanged: false, button: { disabled: true } }
  ]) {
    const harness = createHarness(options);
    harness.policy.endStaleFadedShortcutUndo();
    assert.equal(harness.dropped(), 0, JSON.stringify(options));
  }
});

test("one Undo saves at a time, and a press during the exit animation finishes it first", async () => {
  let release;
  let runs = 0;
  let finished = 0;
  const classes = new Set(["is-leaving"]);
  const context = loadFunctions(["runShortcutUndo"], {
    shortcutUndoRunning: false,
    pendingLayoutUndo: null,
    shortcutUndoNotification: { classList: { contains: (name) => classes.has(name) } },
    finishShortcutUndoDismissal: () => {
      finished += 1;
      classes.delete("is-leaving");
    },
    handleUndoShortcutDeletion: () => {
      runs += 1;
      return new Promise((resolve) => { release = resolve; });
    },
    handleUndoWidgetLayout: () => assert.fail("no layout Undo is pending")
  });
  const first = context.policy.runShortcutUndo();
  assert.equal(finished, 1);
  assert.equal(context.shortcutUndoRunning, true);
  await context.policy.runShortcutUndo();
  assert.equal(runs, 1);
  release();
  await first;
  assert.equal(context.shortcutUndoRunning, false);
  const second = context.policy.runShortcutUndo();
  assert.equal(runs, 2);
  release();
  await second;
});
