const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { extractFunction, loadFunctions } = require("./app-source-helper.cjs");

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function profile(id) {
  return {
    id,
    name: id,
    settings: { columns: 12, rows: 6 },
    tiles: [{ id: `${id}-tile` }]
  };
}

function createSwitchHarness({ loadProfileRecord, saveProfileRecords, storedActiveProfileId = "A" } = {}) {
  const commits = [];
  const saves = [];
  let menuRenders = 0;
  const clearedTokens = [];
  const alerts = [];
  const state = {
    activeProfileId: "A",
    activeProfile: profile("A"),
    profiles: [{ id: "A" }, { id: "B" }, { id: "C" }],
    settings: { columns: 12, rows: 6 },
    tiles: [{ id: "A-tile" }]
  };
  const context = {
    state,
    showProblemNotification: (message) => alerts.push(message),
    releaseIconAtlas() {},
    clearGridDimensionPreview: () => {},
    dismissShortcutUndoNotification: () => {},
    dismissProfileCopyNotification: () => {},
    closeCopyToMenu: () => {},
    flushNotesDraft: async () => true,
    endStaleFadedShortcutUndo: () => {},
    clearStagedIconView: (token) => clearedTokens.push(token),
    loadProfileRecord: loadProfileRecord || (async (id) => profile(id)),
    prepareProfileView: (candidate) => ({
      settings: candidate.settings,
      tiles: candidate.tiles
    }),
    stageIconView: (tiles) => ({ tiles }),
    saveProfileRecords: async (profiles, options) => {
      saves.push({ profiles, options });
      return (saveProfileRecords || (async () => {}))(profiles, options);
    },
    saveProfilesIndex: async () => {},
    ACTIVE_PROFILE_KEY: "active",
    storedActiveProfileId,
    storageGet: async () => context.storedActiveProfileId,
    renderProfilesMenu: () => { menuRenders += 1; },
    preloadActiveIcons: async () => {},
    preloadActiveBackground: async () => {},
    commitProfileView: async (candidate) => {
      commits.push(candidate.id);
      state.activeProfileId = candidate.id;
      state.activeProfile = candidate;
    }
  };
  vm.createContext(context);
  vm.runInContext([
    "let profileSwitchRequestId = 0;",
    "let profileSwitchStorageOperation = Promise.resolve();",
    "let activeProfileSaveOperation = Promise.resolve();",
    "const pendingProfileSwitches = new Set();",
    "this.getRequestId = () => profileSwitchRequestId;",
    extractFunction("enqueueActiveProfileSave"),
    extractFunction("snapshotActiveProfileForSave"),
    extractFunction("reselectActiveProfile"),
    extractFunction("switchProfile"),
    "this.switchProfile = switchProfile;"
  ].join("\n"), context);
  return { context, state, commits, clearedTokens, saves, alerts, menuRenders: () => menuRenders };
}

test("a failed profile-switch write leaves the rendered profile unchanged", async () => {
  const failure = new Error("storage unavailable");
  const { context, state, commits, clearedTokens } = createSwitchHarness({
    saveProfileRecords: async () => {
      throw failure;
    }
  });

  await assert.rejects(context.switchProfile("B"), failure);
  assert.equal(state.activeProfileId, "A");
  assert.deepEqual(commits, []);
  assert.equal(clearedTokens.length, 2);
});

test("an unreadable destination record is reported and leaves the visible profile in place", async () => {
  const { context, state, commits, saves, alerts } = createSwitchHarness({
    loadProfileRecord: async () => null
  });

  assert.equal(await context.switchProfile("B"), false);
  assert.deepEqual(alerts, ["Lia could not open this profile. Its saved data may be damaged."]);
  assert.equal(state.activeProfileId, "A");
  assert.deepEqual(commits, []);
  assert.deepEqual(saves, []);
});

test("a superseded switch stays silent even when its destination record is unreadable", async () => {
  const slowB = deferred();
  const { context, alerts } = createSwitchHarness({
    loadProfileRecord: (id) => id === "B" ? slowB.promise : Promise.resolve(profile(id))
  });

  const switchToB = context.switchProfile("B");
  await Promise.resolve();
  await context.switchProfile("C");
  slowB.resolve(null);
  assert.equal(await switchToB, false);
  assert.deepEqual(alerts, []);
});

test("a failed Notes flush stays silent", async () => {
  const { context, alerts } = createSwitchHarness({ loadProfileRecord: async () => null });
  context.flushNotesDraft = async () => false;
  assert.equal(await context.switchProfile("B"), false);
  assert.deepEqual(alerts, []);
});

test("a slow superseded profile load cannot overwrite a newer switch", async () => {
  const slowB = deferred();
  const { context, state, commits } = createSwitchHarness({
    loadProfileRecord: (id) => id === "B" ? slowB.promise : Promise.resolve(profile(id))
  });

  const switchToB = context.switchProfile("B");
  await Promise.resolve();
  const switchToC = context.switchProfile("C");
  await switchToC;
  slowB.resolve(profile("B"));
  await switchToB;

  assert.equal(state.activeProfileId, "C");
  assert.deepEqual(commits, ["C"]);
});

test("an ordinary existing-profile switch persists the destination as the hot record", async () => {
  let saved = null;
  const { context } = createSwitchHarness({
    saveProfileRecords: async (profiles, options) => {
      saved = { profiles, options };
    }
  });

  await context.switchProfile("B");

  assert.equal(saved.options.activeProfileId, "B");
  assert.equal(saved.options.hotProfileRecord.id, "B");
  assert.equal(saved.profiles.map((entry) => entry.id).join(","), "A");
});

test("saveProfileRecords mirrors a separate destination without rewriting its canonical record", async () => {
  const writes = [];
  const state = { profiles: [{ id: "A", name: "A", metadataBytes: 1, assetRefs: [] }] };
  const harness = loadFunctions(["saveProfileRecords"], {
    state,
    PROFILES_INDEX_KEY: "index",
    ACTIVE_PROFILE_KEY: "active",
    HOT_PROFILE_RECORD_KEY: "hot",
    profileRecordKey: (id) => `profile:${id}`,
    profileSummariesWithRecords: (_profiles, summaries) => summaries,
    profileIndexValue: (summaries) => summaries,
    assertProfileHasNoInlineAssets() {},
    assertProfileSummariesWithinStorageLimit() {},
    persistProfileStorage: async (items) => writes.push(items),
    persistThenCommit: async (candidate, persist, commit) => {
      await persist(candidate);
      commit(candidate);
    }
  });
  const current = profile("A");
  const destination = profile("B");

  await harness.policy.saveProfileRecords([current], {
    includeActiveProfile: true,
    activeProfileId: "B",
    summaries: state.profiles,
    hotProfileRecord: destination
  });

  const items = JSON.parse(JSON.stringify(writes[0]));
  assert.equal(items.active, "B");
  assert.equal(items.hot.id, "B");
  assert.equal(items["profile:A"].id, "A");
  assert.equal(Object.hasOwn(items, "profile:B"), false);
});

test("a profile view changes live state only inside one animation frame", async () => {
  let frame;
  const events = [];
  const state = {
    activeProfileId: "A",
    activeProfile: profile("A"),
    settings: { profile: "A" },
    tiles: [{ id: "A-tile" }]
  };
  const harness = loadFunctions(["commitProfileView", "scheduleProfileViewCommit"], {
    clearSelection() {},
    clearSeenShortcutMarks: () => events.push("marks"),
    suppressPositionTransitionsUntilPaint() {},
    document: { visibilityState: "visible", addEventListener() {}, removeEventListener() {} },
    cancelAnimationFrame() {},
    editorSessionId: 0,
    state,
    requestAnimationFrame: (callback) => {
      frame = callback;
    },
    activateIconView: () => events.push("icons"),
    replaceActiveIconAtlas: () => {},
    releaseIconAtlas: () => {},
    scheduleActiveIconAtlasBuild: () => {},
    releaseInactiveProfileAssetObjectUrls: () => events.push("assets"),
    releaseInactiveIconObjectUrls: () => events.push("icon-urls"),
    syncSettingsToUI: () => events.push("settings-ui"),
    updateBackgroundSettingsUI: () => events.push("background-ui"),
    hideGridPreviewNow: () => events.push("hide-grid-preview"),
    updateGridLayout: () => events.push("layout"),
    renderBackground: () => events.push("background"),
    renderTiles: () => events.push("tiles"),
    renderSearchWidget: () => events.push("search"),
    renderNotesWidget: () => events.push("notes"),
    renderProfilesMenu: () => events.push("profiles"),
    closeProfilesMenu: () => events.push("close"),
    dialog: { open: false },
    dismissShortcutUndoNotification: () => {},
    searchInput: { value: "" },
    closeSearchProviderMenu: () => {},
    closeCopyToMenu: () => {},
    notesConfigDialog: { open: false },
    searchConfigDialog: { open: false }
  });
  const next = profile("B");
  const view = {
    settings: { profile: "B" },
    tiles: [{ id: "B-tile" }],
    searchWidget: { enabled: true, x: 3, y: 2 }
  };

  const commit = harness.policy.commitProfileView(next, view, { closeMenu: true });
  assert.equal(state.activeProfileId, "A");
  assert.deepEqual(events, []);

  frame();
  await commit;
  assert.equal(state.activeProfileId, "B");
  assert.equal(state.settings.profile, "B");
  assert.equal(state.tiles[0].id, "B-tile");
  assert.deepEqual(events, [
    "marks",
    "icons",
    "assets",
    "icon-urls",
    "settings-ui",
    "background-ui",
    "hide-grid-preview",
    "layout",
    "background",
    "tiles",
    "search",
    "notes",
    "profiles",
    "close"
  ]);
});

test("a superseded profile view cannot commit inside its animation frame", async () => {
  let frame;
  const events = [];
  const state = {
    activeProfileId: "B",
    activeProfile: profile("B"),
    settings: { profile: "B" },
    tiles: [{ id: "B-tile" }]
  };
  const harness = loadFunctions(["commitProfileView", "scheduleProfileViewCommit"], {
    clearSelection() {},
    clearSeenShortcutMarks: () => events.push("marks"),
    suppressPositionTransitionsUntilPaint() {},
    document: { visibilityState: "visible", addEventListener() {}, removeEventListener() {} },
    cancelAnimationFrame() {},
    editorSessionId: 0,
    state,
    requestAnimationFrame: (callback) => {
      frame = callback;
    },
    activateIconView: () => events.push("icons"),
    replaceActiveIconAtlas: () => {},
    releaseIconAtlas: () => {},
    scheduleActiveIconAtlasBuild: () => {},
    releaseInactiveProfileAssetObjectUrls: () => events.push("assets"),
    releaseInactiveIconObjectUrls: () => events.push("icon-urls"),
    syncSettingsToUI: () => events.push("settings-ui"),
    updateBackgroundSettingsUI: () => events.push("background-ui"),
    hideGridPreviewNow: () => events.push("hide-grid-preview"),
    updateGridLayout: () => events.push("layout"),
    renderBackground: () => events.push("background"),
    renderTiles: () => events.push("tiles"),
    renderSearchWidget: () => events.push("search"),
    renderProfilesMenu: () => events.push("profiles"),
    closeProfilesMenu: () => events.push("close")
  });

  const commit = harness.policy.commitProfileView(profile("A"), {
    settings: { profile: "A" },
    tiles: [{ id: "A-tile" }],
    searchWidget: { enabled: true, x: 3, y: 2 }
  }, {
    retainIf: () => false
  });
  frame();

  assert.equal(await commit, false);
  assert.equal(state.activeProfileId, "B");
  assert.equal(state.tiles[0].id, "B-tile");
  assert.deepEqual(events, []);
});

test("switchProfile reports whether the requested profile actually committed", () => {
  const source = extractFunction("switchProfile");
  assert.match(source, /if \(switchRequestId !== profileSwitchRequestId\) return false;/);
  assert.match(source, /return await commitProfileView\(newProfile, destination/);
});

test("a successful profile view commit clears the search draft and departing controls atomically", async () => {
  let frame;
  const state = {
    activeProfileId: "A",
    activeProfile: profile("A"),
    settings: { profile: "A" },
    tiles: [{ id: "A-tile" }]
  };
  const searchInput = { value: "keep this draft" };
  let menuClosed = 0;
  const closed = [];
  const harness = loadFunctions(["commitProfileView", "scheduleProfileViewCommit"], {
    clearSelection() {},
    clearSeenShortcutMarks() {},
    suppressPositionTransitionsUntilPaint() {},
    document: { visibilityState: "visible", addEventListener() {}, removeEventListener() {} },
    cancelAnimationFrame() {},
    editorSessionId: 0,
    state,
    searchInput,
    closeSearchProviderMenu: () => { menuClosed += 1; },
    dialog: { open: true },
    closeEditor: () => closed.push("editor"),
    dismissShortcutUndoNotification: ({ immediate }) => closed.push(immediate ? "undo" : "undo-fade"),
    closeCopyToMenu: () => closed.push("copy-menu"),
    notesConfigDialog: { open: true, close: () => closed.push("notes-settings") },
    searchConfigDialog: { open: true, close: () => closed.push("search-settings") },
    renderNotesWidget: () => {},
    requestAnimationFrame: (callback) => { frame = callback; },
    activateIconView: () => {},
    replaceActiveIconAtlas: () => {},
    releaseIconAtlas: () => {},
    scheduleActiveIconAtlasBuild: () => {},
    releaseInactiveProfileAssetObjectUrls: () => {},
    releaseInactiveIconObjectUrls: () => {},
    syncSettingsToUI: () => {},
    updateBackgroundSettingsUI: () => {},
    hideGridPreviewNow: () => {},
    updateGridLayout: () => {},
    renderBackground: () => {},
    renderTiles: () => {},
    renderSearchWidget: () => {},
    renderProfilesMenu: () => {},
    closeProfilesMenu: () => {}
  });
  const view = {
    settings: { profile: "B" },
    tiles: [{ id: "B-tile" }],
    searchWidget: { enabled: true, x: 3, y: 2 },
    notesWidget: { text: "notes" }
  };

  const commit = harness.policy.commitProfileView(profile("B"), view, {});
  assert.equal(searchInput.value, "keep this draft");
  assert.equal(menuClosed, 0);
  assert.deepEqual(closed, []);
  assert.equal(state.activeProfileId, "A");

  frame();
  assert.equal(await commit, true);
  assert.equal(searchInput.value, "");
  assert.equal(menuClosed, 1);
  assert.deepEqual(closed, ["editor", "undo", "copy-menu", "notes-settings", "search-settings"]);
  assert.equal(state.activeProfileId, "B");
});

test("a superseded profile view leaves the search draft and open controls untouched", async () => {
  let frame;
  const state = {
    activeProfileId: "B",
    activeProfile: profile("B"),
    settings: { profile: "B" },
    tiles: [{ id: "B-tile" }]
  };
  const searchInput = { value: "keep this draft" };
  let menuClosed = 0;
  const closed = [];
  const harness = loadFunctions(["commitProfileView", "scheduleProfileViewCommit"], {
    clearSelection() {},
    clearSeenShortcutMarks() {},
    suppressPositionTransitionsUntilPaint() {},
    document: { visibilityState: "visible", addEventListener() {}, removeEventListener() {} },
    cancelAnimationFrame() {},
    editorSessionId: 0,
    state,
    searchInput,
    closeSearchProviderMenu: () => { menuClosed += 1; },
    dialog: { open: true },
    closeEditor: () => closed.push("editor"),
    dismissShortcutUndoNotification: ({ immediate }) => closed.push(immediate ? "undo" : "undo-fade"),
    closeCopyToMenu: () => closed.push("copy-menu"),
    notesConfigDialog: { open: true, close: () => closed.push("notes-settings") },
    searchConfigDialog: { open: true, close: () => closed.push("search-settings") },
    renderNotesWidget: () => {},
    requestAnimationFrame: (callback) => { frame = callback; },
    activateIconView: () => {},
    replaceActiveIconAtlas: () => {},
    releaseIconAtlas: () => {},
    scheduleActiveIconAtlasBuild: () => {},
    releaseInactiveProfileAssetObjectUrls: () => {},
    releaseInactiveIconObjectUrls: () => {},
    syncSettingsToUI: () => {},
    updateBackgroundSettingsUI: () => {},
    hideGridPreviewNow: () => {},
    updateGridLayout: () => {},
    renderBackground: () => {},
    renderTiles: () => {},
    renderSearchWidget: () => {},
    renderProfilesMenu: () => {},
    closeProfilesMenu: () => {}
  });

  const commit = harness.policy.commitProfileView(profile("A"), {
    settings: { profile: "A" },
    tiles: [{ id: "A-tile" }],
    searchWidget: { enabled: true, x: 3, y: 2 },
    notesWidget: { text: "notes" }
  }, { retainIf: () => false });

  frame();
  assert.equal(await commit, false);
  assert.equal(searchInput.value, "keep this draft");
  assert.equal(menuClosed, 0);
  assert.deepEqual(closed, []);
  assert.equal(state.activeProfileId, "B");
});

test('new profile placement preserves index changes made during preload', async () => {
  let written;
  const { context, state } = createSwitchHarness({
    saveProfileRecords: async (_records, options) => { written = options.summaries; }
  });
  context.MAX_PROFILES = 5;
  context.profileSummaryFromRecord = record => ({ id: record.id, name: record.name });
  context.assertProfileSummariesWithinStorageLimit = () => {};
  context.preloadActiveBackground = async () => {
    state.profiles = [{ id: 'C' }, { id: 'A', name: 'Renamed' }, { id: 'B' }];
  };
  await context.switchProfile('D', { persistProfiles: [profile('D')], insertAfterProfileId: 'A' });
  assert.deepEqual(Array.from(written, p => p.id), ['C', 'A', 'D', 'B']);
  assert.equal(written[1].name, 'Renamed');
});

test('new profile creation rechecks the limit after preload', async () => {
  const { context, state, commits } = createSwitchHarness({
    saveProfileRecords: async () => assert.fail('Must not exceed profile limit')
  });
  context.MAX_PROFILES = 3;
  assert.equal(await context.switchProfile('D', { persistProfiles: [profile('D')] }), false);
  assert.equal(state.profiles.length, 3);
  assert.deepEqual(commits, []);
});

test('a superseded Notes flush cancels the old switch without loading or persisting its destination', async () => {
  const { context, state, commits } = createSwitchHarness({
    loadProfileRecord: async () => assert.fail('Superseded destination must not load'),
    saveProfileRecords: async () => assert.fail('Superseded destination must not persist')
  });
  const flush = deferred();
  context.flushNotesDraft = () => flush.promise;
  const switching = context.switchProfile('B');
  const imported = profile('imported');
  state.activeProfileId = imported.id;
  state.activeProfile = imported;
  flush.resolve(false);
  assert.equal(await switching, false);
  assert.equal(state.activeProfile, imported);
  assert.deepEqual(commits, []);
});

test("re-selecting the visible profile with no pending switch changes nothing", async () => {
  const { context, saves, clearedTokens } = createSwitchHarness({ storedActiveProfileId: "B" });
  context.flushNotesDraft = async () => assert.fail("A no-op re-select must not flush Notes");
  const requestId = context.getRequestId();

  assert.equal(await context.switchProfile("A"), true);
  assert.equal(context.getRequestId(), requestId);
  assert.deepEqual(saves, []);
  assert.deepEqual(clearedTokens, []);
});

test("re-selecting the visible profile cancels a switch still preloading", async () => {
  const preload = deferred();
  const { context, state, commits, saves, clearedTokens } = createSwitchHarness();
  context.preloadActiveIcons = () => preload.promise;
  const switching = context.switchProfile("B");
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(await context.switchProfile("A"), true);
  assert.equal(clearedTokens.length, 2, "re-select releases the staged destination view");
  preload.resolve("atlas");
  assert.equal(await switching, false);
  assert.equal(state.activeProfileId, "A");
  assert.deepEqual(commits, []);
  assert.deepEqual(saves, [], "stored state already names A, so nothing is rewritten");
});

test("re-selecting during the Notes flush stops the switch before it loads or persists", async () => {
  const flush = deferred();
  const { context, state, commits } = createSwitchHarness({
    loadProfileRecord: async () => assert.fail("A cancelled switch must not load its destination"),
    saveProfileRecords: async () => assert.fail("A cancelled switch must not persist")
  });
  context.flushNotesDraft = () => flush.promise;
  const switching = context.switchProfile("B");

  assert.equal(await context.switchProfile("A"), true);
  flush.resolve(true);
  assert.equal(await switching, false);
  assert.equal(state.activeProfileId, "A");
  assert.deepEqual(commits, []);
});

test("re-selecting after a switch wrote its selection restores the visible profile as stored active", async () => {
  const commitStarted = deferred();
  const commitGate = deferred();
  const { context, state, commits, saves, menuRenders } = createSwitchHarness({ storedActiveProfileId: "A" });
  context.commitProfileView = async (candidate, view, { retainIf }) => {
    commitStarted.resolve();
    await commitGate.promise;
    if (!retainIf()) return false;
    commits.push(candidate.id);
    return true;
  };
  context.saveProfilesIndex = async () => assert.fail("The visible record is rewritten with its index baseline");
  state.profileIndexBaseline = "index-after-switch";
  const switching = context.switchProfile("B");
  await commitStarted.promise;
  // The switch's write names B as the stored selection.
  context.storedActiveProfileId = "B";
  assert.equal(saves.length, 1);
  assert.equal(saves[0].options.activeProfileId, "B");

  const reselecting = context.switchProfile("A");
  commitGate.resolve();
  assert.equal(await switching, false);
  assert.equal(await reselecting, true);

  assert.equal(saves.length, 2);
  const restore = saves[1];
  assert.equal(restore.options.activeProfileId, "A");
  assert.equal(restore.options.includeActiveProfile, true);
  assert.equal(restore.options.hotProfileRecord, state.activeProfile);
  assert.equal(restore.options.baselineIndex, "index-after-switch");
  assert.equal(restore.options.baselineProfiles.length, 1);
  assert.equal(restore.options.baselineProfiles[0], state.activeProfile);
  assert.equal(restore.profiles[0].id, "A");
  assert.deepEqual(commits, []);
  assert.equal(state.activeProfileId, "A");
  assert.equal(menuRenders(), 1);
});

test("a failed restore write is reported to the caller", async () => {
  const failure = new Error("storage unavailable");
  const { context, state } = createSwitchHarness({ storedActiveProfileId: "B" });
  const preload = deferred();
  context.preloadActiveIcons = () => preload.promise;
  const switching = context.switchProfile("B");
  await new Promise((resolve) => setImmediate(resolve));
  context.saveProfileRecords = async () => { throw failure; };

  await assert.rejects(context.switchProfile("A"), failure);
  preload.resolve();
  assert.equal(await switching, false);
  assert.equal(state.activeProfileId, "A");
});

test('commit scheduling rejects callback errors and removes its visibility listener', async () => {
  let frame, listener, removed = 0;
  const { policy } = loadFunctions(['scheduleProfileViewCommit'], {
    document: { visibilityState: 'visible', addEventListener: (_name, fn) => { listener = fn; },
      removeEventListener: (_name, fn) => { assert.equal(fn, listener); removed++; } },
    requestAnimationFrame: fn => { frame = fn; return 1; }, cancelAnimationFrame() {}
  });
  const result = policy.scheduleProfileViewCommit(() => { throw new Error('render failure'); });
  frame();
  await assert.rejects(result, /render failure/);
  frame();
  assert.equal(removed, 1);
});

test("both same-profile refreshes and switches cancel a drag before committing the new view", async () => {
  for (const nextId of ["A", "B"]) {
    const state = { activeProfileId: "A", dragging: {} };
    const { policy } = loadFunctions(["commitProfileView"], {
      state, editorSessionId: 0, clearSelection() {}, clearSeenShortcutMarks() {}, suppressPositionTransitionsUntilPaint() {},
      scheduleProfileViewCommit: async callback => callback(),
      cancelGridDrags: () => { assert.equal(state.activeProfileId, "A"); state.dragging = null; },
      activateIconView() {}, replaceActiveIconAtlas() {}, releaseInactiveProfileAssetObjectUrls() {},
      releaseInactiveIconObjectUrls() {}, syncSettingsToUI() {}, updateBackgroundSettingsUI() {}, hideGridPreviewNow() {},
      updateGridLayout() {}, renderBackground() {}, renderTiles: () => assert.equal(state.dragging, null),
      renderSearchWidget() {}, renderNotesWidget() {}, renderProfilesMenu() {}, scheduleActiveIconAtlasBuild() {},
      dialog: { open: false }, dismissShortcutUndoNotification() {}, searchInput: { value: "" },
      closeSearchProviderMenu() {}, closeCopyToMenu() {},
      notesConfigDialog: { open: false }, searchConfigDialog: { open: false }
    });
    assert.equal(await policy.commitProfileView({ id: nextId }, { settings: {}, tiles: [], searchWidget: {} }), true);
    assert.equal(state.activeProfileId, nextId);
  }
});
