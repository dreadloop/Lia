const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function keyboardEvent(overrides = {}) {
  return {
    key: "/",
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    defaultPrevented: false,
    repeat: false,
    isComposing: false,
    target: { closest: () => null },
    getModifierState: () => false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...overrides
  };
}

function createHarness(overrides = {}) {
  const searchInput = overrides.searchInput || {
    focusOptions: null,
    focus(options) {
      this.focusOptions = options;
    }
  };
  const document = overrides.document || {
    activeElement: null,
    querySelector: () => null
  };
  const context = loadFunctions([
    "isEditableKeyboardTarget",
    "isSearchFocusShortcut",
    "handleSearchFocusShortcut"
  ], {
    state: {
      searchWidget: { enabled: true },
      dragging: null,
      searchDragging: null,
      ...overrides.state
    },
    searchWidgetElement: { hidden: false, ...overrides.searchWidgetElement },
    searchInput,
    document,
    settingsMenu: { hidden: true, ...overrides.settingsMenu },
    profilesMenu: { hidden: true, ...overrides.profilesMenu },
    widgetsMenu: { hidden: true, ...overrides.widgetsMenu },
    searchProviderMenu: { hidden: true, ...overrides.searchProviderMenu },
    copyToMenu: { hidden: true, ...overrides.copyToMenu }
  });
  return { ...context, searchInput, document };
}

test("slash focuses visible search without inserting the shortcut character", () => {
  const harness = createHarness();
  const event = keyboardEvent();

  harness.policy.handleSearchFocusShortcut(event);

  assert.equal(event.defaultPrevented, true);
  assert.equal(harness.searchInput.focusOptions?.preventScroll, true);
});

test("search focus shortcut rejects handled, repeated, composing, modified, and editable input", () => {
  const ignored = [
    { key: "?" },
    { defaultPrevented: true },
    { repeat: true },
    { isComposing: true },
    { altKey: true },
    { ctrlKey: true },
    { metaKey: true },
    { getModifierState: (modifier) => modifier === "AltGraph" },
    { target: { closest: () => ({ tagName: "INPUT" }) } }
  ];

  for (const overrides of ignored) {
    const harness = createHarness();
    const event = keyboardEvent(overrides);
    harness.policy.handleSearchFocusShortcut(event);
    assert.equal(event.defaultPrevented, Boolean(overrides.defaultPrevented));
    assert.equal(harness.searchInput.focusOptions, null);
  }
});

test("search focus shortcut is inactive when search cannot safely receive focus", () => {
  const cases = [
    { state: { searchWidget: { enabled: false } } },
    { searchWidgetElement: { hidden: true } },
    { document: { activeElement: null, querySelector: () => ({ open: true }) } },
    { settingsMenu: { hidden: false } },
    { profilesMenu: { hidden: false } },
    { widgetsMenu: { hidden: false } },
    { searchProviderMenu: { hidden: false } },
    { copyToMenu: { hidden: false } },
    { state: { dragging: {} } },
    { state: { searchDragging: {} } }
  ];

  for (const overrides of cases) {
    const harness = createHarness(overrides);
    const event = keyboardEvent();
    harness.policy.handleSearchFocusShortcut(event);
    assert.equal(event.defaultPrevented, false);
    assert.equal(harness.searchInput.focusOptions, null);
  }
});

test("slash remains ordinary input when search already has focus", () => {
  const searchInput = {
    focusOptions: null,
    focus(options) {
      this.focusOptions = options;
    }
  };
  const harness = createHarness({
    searchInput,
    document: { activeElement: searchInput, querySelector: () => null }
  });
  const event = keyboardEvent({ target: searchInput });

  harness.policy.handleSearchFocusShortcut(event);

  assert.equal(event.defaultPrevented, false);
  assert.equal(searchInput.focusOptions, null);
});
