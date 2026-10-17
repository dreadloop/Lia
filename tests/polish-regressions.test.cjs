const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const {
  resolveLabelColor, higherContrastLabelColor, DARK_LABEL_COLOR, LIGHT_LABEL_COLOR
} = require("../label-color-policy.js");

test("shortcut edit controls retain automatic contrast independently of a chosen label color", () => {
  for (const [background, expected] of [["#ffffff", DARK_LABEL_COLOR], ["#000000", LIGHT_LABEL_COLOR]]) {
    const properties = new Map();
    const { policy } = loadFunctions(["applyTileLabelColor", "applyLabelColor"], {
      state: { settings: { bgType: "solid", bgVal: background, labelColorMode: "custom",
        labelCustomColorSet: true, labelCustomColor: "#ff0000" } }, resolveLabelColor,
      higherContrastLabelColor, LIGHT_LABEL_COLOR,
      effectiveThemeIsDark: () => false,
      document: { documentElement: { dataset: {},
        style: { setProperty: (name, value) => properties.set(name, value) } } }
    });
    policy.applyLabelColor();
    assert.equal(properties.get("--tile-label-color"), "#ff0000");
    assert.equal(properties.get("--tile-edit-color"), expected);
  }
});

test("the label shadow tone follows the applied label color, not the page background", () => {
  const cases = [
    [{ labelColorMode: "white" }, "light"],
    [{ labelColorMode: "black" }, "dark"],
    [{ labelColorMode: "custom", labelCustomColorSet: true, labelCustomColor: "#ffe08a" }, "light"],
    [{ labelColorMode: "custom", labelCustomColorSet: true, labelCustomColor: "#3b1d6e" }, "dark"],
    [{ labelColorMode: "auto", bgType: "solid", bgVal: "#101010" }, "light"],
    [{ labelColorMode: "auto", bgType: "solid", bgVal: "#f4f4f4" }, "dark"]
  ];
  for (const [settings, tone] of cases) {
    const documentElement = { dataset: {}, style: { setProperty() {} } };
    const { policy } = loadFunctions(["applyTileLabelColor", "applyLabelColor"], {
      state: { settings }, resolveLabelColor, higherContrastLabelColor, LIGHT_LABEL_COLOR,
      effectiveThemeIsDark: () => false,
      document: { documentElement }
    });
    policy.applyLabelColor();
    assert.equal(documentElement.dataset.labelTone, tone, JSON.stringify(settings));
  }
});

test("the shortcut editor shows only the field for the selected icon source", () => {
  const elements = {
    imageInputUrlContainer: { hidden: false }, imageInputUploadContainer: { hidden: false },
    tileImage: { disabled: false }, tileFile: { disabled: false }
  };
  let selected = "none";
  const { policy } = loadFunctions(["updateImageSourceUI"], {
    document: {
      querySelector: () => ({ value: selected }),
      getElementById: (id) => elements[id]
    }
  });
  const snapshot = () => [
    elements.imageInputUrlContainer.hidden, elements.tileImage.disabled,
    elements.imageInputUploadContainer.hidden, elements.tileFile.disabled
  ];
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [true, true, true, true]);
  selected = "url";
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [false, false, true, true]);
  selected = "upload";
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [true, true, false, false]);
});

test("an outside-grid release suppresses its click but permits the next intentional click", async () => {
  const state = { dragging: { pointerId: 1, tile: {}, start: { moved: true, pointerX: 0, pointerY: 0 } } };
  let expire;
  const { policy } = loadFunctions(["handlePointerUp", "handleGridClick"], {
    state,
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
  const state = { dragging: { tile: {}, start: { moved: true, pointerX: 0, pointerY: 0 } } };
  let expire;
  const { policy } = loadFunctions(["handlePointerUp", "handleGridClick"], {
    state, stopTileDrag: () => { state.dragging = null; },
    setTimeout: callback => { expire = callback; }, prepareTileDrop: () => null
  });
  await policy.handlePointerUp({ clientX: -100, clientY: 0, preventDefault() {} });
  expire();
  policy.handleGridClick({ target: { closest: () => null }, preventDefault: () => assert.fail() });
  assert.equal(state.suppressNextClick, false);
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

  test(`profile hotkeys stay inactive during ${kind}`, () => {
    const state = { profileKeyboardShortcutsEnabled: true, [kind]: {} };
    const { policy } = loadFunctions(["handleProfileKeyboardShortcut"], {
      state, document: { querySelector: () => null },
      profileIdForKeyboardShortcut: () => assert.fail("An active drag must block profile switching")
    });
    policy.handleProfileKeyboardShortcut({});
  });
}

test("Escape restores all active grid drags without persisting a drop", () => {
  const state = { dragging: {}, searchDragging: {}, notesDragging: {} };
  const restored = [];
  const { policy } = loadFunctions(["handleGridDragEscape", "cancelGridDrags"], {
    state,
    handlePointerCancel: () => { restored.push("tile"); state.dragging = null; },
    handleSearchPointerCancel: () => { restored.push("search"); state.searchDragging = null; },
    handleNotesPointerCancel: () => { restored.push("notes"); state.notesDragging = null; }
  });
  let prevented = false;
  policy.handleGridDragEscape({ key: "Escape", preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(restored, ["tile", "search", "notes"]);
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

test("both same-profile refreshes and switches cancel a drag before committing the new view", async () => {
  for (const nextId of ["A", "B"]) {
    const state = { activeProfileId: "A", dragging: {} };
    const { policy } = loadFunctions(["commitProfileView"], {
      state, editorSessionId: 0,
      scheduleProfileViewCommit: async callback => callback(),
      cancelGridDrags: () => { assert.equal(state.activeProfileId, "A"); state.dragging = null; },
      activateIconView() {}, replaceActiveIconAtlas() {}, releaseInactiveProfileAssetObjectUrls() {},
      releaseInactiveIconObjectUrls() {}, syncSettingsToUI() {}, updateBackgroundSettingsUI() {},
      updateGridLayout() {}, renderBackground() {}, renderTiles: () => assert.equal(state.dragging, null),
      renderSearchWidget() {}, renderProfilesMenu() {}, scheduleActiveIconAtlasBuild() {}
    });
    assert.equal(await policy.commitProfileView({ id: nextId }, { settings: {}, tiles: [], searchWidget: {} }), true);
    assert.equal(state.activeProfileId, nextId);
  }
});

test("a configuration import cancelled by Notes cannot announce success or advance onboarding", async () => {
  const alerts = [];
  const input = { value: "selected file" };
  const { policy } = loadFunctions(["handleImportFile"], {
    importKind: "config", importReturnToOnboarding: true,
    MAX_IMPORT_FILE_BYTES: 1000, LARGE_TRANSFER_INDICATOR_BYTES: 1000,
    importFileInput: input, confirm: () => true, alert: message => alerts.push(message),
    runDataTransfer: async (_message, operation) => operation(),
    validateConfigExport: payload => payload, applyImportedConfig: async () => false,
    closeImportDialog: () => assert.fail("A cancelled import must stay open"),
    showOnboardingStep: () => assert.fail("A cancelled import cannot advance onboarding")
  });
  await policy.handleImportFile({ size: 2, text: async () => "{}" });
  assert.deepEqual(alerts, []);
  assert.equal(input.value, "");
});

test("a blocked Notes flush cancels configuration replacement before entering its save queue", async () => {
  const { policy } = loadFunctions(["applyImportedConfig"], {
    editorSessionId: 0, flushNotesDraft: async () => false,
    enqueueActiveProfileSave: () => assert.fail("Replacement must not be queued")
  });
  assert.equal(await policy.applyImportedConfig({}), false);
});

test("native Escape dismisses widget settings only when a save is not in progress", () => {
  const { policy } = loadFunctions(["preventConfigDialogCloseWhileSaving"]);
  for (const saving of ["true", "false", undefined]) {
    let prevented = false;
    policy.preventConfigDialogCloseWhileSaving({
      currentTarget: { querySelector: () => ({ dataset: { saving } }) },
      preventDefault: () => { prevented = true; }
    });
    assert.equal(prevented, saving === "true");
  }
});

test("dialog dismissal requires both press and click outside its bounds", () => {
  const listeners = {};
  const modal = {
    addEventListener: (name, handler) => { listeners[name] = handler; },
    getBoundingClientRect: () => ({ left: 100, right: 400, top: 100, bottom: 300 })
  };
  let closes = 0;
  const { policy } = loadFunctions(["bindDialogBackdropDismiss"]);
  policy.bindDialogBackdropDismiss(modal, () => closes++);
  const inside = { target: modal, clientX: 250, clientY: 290 };
  const outside = { target: modal, clientX: 50, clientY: 200 };
  for (const [down, click] of [
    [inside, inside], [inside, outside], [outside, inside],
    [{ target: {}, clientX: 200, clientY: 200 }, outside],
    [{ target: modal, clientX: 100, clientY: 300 }, outside]
  ]) {
    listeners.mousedown(down);
    listeners.click(click);
    assert.equal(closes, 0);
  }
  for (const [clientX, clientY] of [[99, 200], [401, 200], [250, 99], [250, 301]]) {
    const event = { target: modal, clientX, clientY };
    listeners.mousedown(event);
    listeners.click(event);
  }
  assert.equal(closes, 4);
  listeners.click(outside);
  assert.equal(closes, 4);
});

test("a global control-bar position change also repositions the open Widgets menu", () => {
  let positions = 0;
  const bar = { dataset: {} };
  const { policy } = loadFunctions(["applyControlBarPosition"], {
    state: { controlBarPosition: "bottom" }, controlBar: bar,
    settingsMenu: { hidden: true }, profilesMenu: { hidden: true }, widgetsMenu: { hidden: false },
    syncControlBarPositionToUI() {}, positionOpenControlFlyouts: () => positions++
  });
  policy.applyControlBarPosition();
  assert.equal(bar.dataset.position, "bottom");
  assert.equal(positions, 1);
});

test("an immediate transfer can complete in a hidden document without an animation frame", async () => {
  const controls = Array.from({ length: 5 }, () => ({ disabled: false }));
  const status = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  const { policy } = loadFunctions(["runDataTransfer", "scheduleProfileViewCommit"], {
    dataTransferInProgress: false,
    exportConfigButton: controls[0], exportProfileButton: controls[1], importConfigButton: controls[2],
    importProfileButton: controls[3], importDropzone: controls[4], dataTransferStatus: status,
    dataTransferStatusMessage: {},
    document: { visibilityState: "hidden", querySelectorAll: () => [], removeEventListener() {},
      body: { setAttribute() {}, removeAttribute() {} } },
    requestAnimationFrame: () => assert.fail("Hidden transfers cannot wait for a frame")
  });
  assert.equal(await policy.runDataTransfer("Importing", async () => "complete", { showImmediately: true }), "complete");
  assert.equal(status.open, false);
  assert.equal(controls.every(control => !control.disabled), true);
});
