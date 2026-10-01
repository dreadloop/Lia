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

function createSwitchHarness({ loadProfileRecord, saveProfileRecords } = {}) {
  const commits = [];
  const clearedTokens = [];
  const state = {
    activeProfileId: "A",
    activeProfile: profile("A"),
    profiles: [{ id: "A" }, { id: "B" }, { id: "C" }],
    settings: { columns: 12, rows: 6 },
    tiles: [{ id: "A-tile" }]
  };
  const context = {
    state,
    releaseIconAtlas() {},
    clearGridDimensionPreview: () => {},
    dismissShortcutUndoNotification: () => {},
    dismissProfileCopyNotification: () => {},
    clearStagedIconView: (token) => clearedTokens.push(token),
    loadProfileRecord: loadProfileRecord || (async (id) => profile(id)),
    prepareProfileView: (candidate) => ({
      settings: candidate.settings,
      tiles: candidate.tiles
    }),
    stageIconView: (tiles) => ({ tiles }),
    saveProfileRecords: saveProfileRecords || (async () => {}),
    saveProfilesIndex: async () => {},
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
    extractFunction("enqueueActiveProfileSave"),
    extractFunction("switchProfile"),
    "this.switchProfile = switchProfile;"
  ].join("\n"), context);
  return { context, state, commits, clearedTokens };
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
    updateGridLayout: () => events.push("layout"),
    renderBackground: () => events.push("background"),
    renderTiles: () => events.push("tiles"),
    renderSearchWidget: () => events.push("search"),
    renderProfilesMenu: () => events.push("profiles"),
    closeProfilesMenu: () => events.push("close")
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
    "icons",
    "assets",
    "icon-urls",
    "settings-ui",
    "background-ui",
    "layout",
    "background",
    "tiles",
    "search",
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
  assert.match(source, /if \(profileId === state\.activeProfileId\) return true;/);
  assert.match(source, /if \(switchRequestId !== profileSwitchRequestId\) return false;/);
  assert.match(source, /return await commitProfileView\(newProfile, destination/);
});

test("a successful profile view commit clears the transient search draft atomically", async () => {
  let frame;
  const state = {
    activeProfileId: "A",
    activeProfile: profile("A"),
    settings: { profile: "A" },
    tiles: [{ id: "A-tile" }]
  };
  const searchInput = { value: "keep this draft" };
  let menuClosed = 0;
  const harness = loadFunctions(["commitProfileView", "scheduleProfileViewCommit"], {
    document: { visibilityState: "visible", addEventListener() {}, removeEventListener() {} },
    cancelAnimationFrame() {},
    editorSessionId: 0,
    state,
    searchInput,
    closeSearchProviderMenu: () => { menuClosed += 1; },
    requestAnimationFrame: (callback) => { frame = callback; },
    activateIconView: () => {},
    replaceActiveIconAtlas: () => {},
    releaseIconAtlas: () => {},
    scheduleActiveIconAtlasBuild: () => {},
    releaseInactiveProfileAssetObjectUrls: () => {},
    releaseInactiveIconObjectUrls: () => {},
    syncSettingsToUI: () => {},
    updateBackgroundSettingsUI: () => {},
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
  assert.equal(state.activeProfileId, "A");

  frame();
  assert.equal(await commit, true);
  assert.equal(searchInput.value, "");
  assert.equal(menuClosed, 1);
  assert.equal(state.activeProfileId, "B");
});

test("a superseded profile view leaves the transient search draft untouched", async () => {
  let frame;
  const state = {
    activeProfileId: "B",
    activeProfile: profile("B"),
    settings: { profile: "B" },
    tiles: [{ id: "B-tile" }]
  };
  const searchInput = { value: "keep this draft" };
  let menuClosed = 0;
  const harness = loadFunctions(["commitProfileView", "scheduleProfileViewCommit"], {
    document: { visibilityState: "visible", addEventListener() {}, removeEventListener() {} },
    cancelAnimationFrame() {},
    editorSessionId: 0,
    state,
    searchInput,
    closeSearchProviderMenu: () => { menuClosed += 1; },
    requestAnimationFrame: (callback) => { frame = callback; },
    activateIconView: () => {},
    replaceActiveIconAtlas: () => {},
    releaseIconAtlas: () => {},
    scheduleActiveIconAtlasBuild: () => {},
    releaseInactiveProfileAssetObjectUrls: () => {},
    releaseInactiveIconObjectUrls: () => {},
    syncSettingsToUI: () => {},
    updateBackgroundSettingsUI: () => {},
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
