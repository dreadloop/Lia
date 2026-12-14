const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function createHarness() {
  return loadFunctions([
    "trackExpectedLocalStorageChanges",
    "trackExpectedLocalStorageRemovals",
    "trackExpectedLocalStorageChange",
    "discardExpectedLocalStorageChanges",
    "filterExpectedLocalStorageChanges",
    "storageChangeFingerprint",
    "storageValueFingerprint"
  ], {
    expectedLocalStorageChanges: new Map(),
    LOCAL_STORAGE_CHANGE_TTL_MS: 10_000,
    UNSEEN_SHORTCUTS_KEY: "liaUnseenShortcuts:v1"
  });
}

test("matching same-page storage notifications are consumed, while external changes remain", () => {
  const harness = createHarness();
  harness.policy.trackExpectedLocalStorageChanges({
    profile: { id: "profile-1", name: "Local" }
  });

  const external = harness.policy.filterExpectedLocalStorageChanges({
    profile: {
      oldValue: null,
      newValue: { id: "profile-1", name: "Local" }
    },
    profilesEnabled: {
      oldValue: false,
      newValue: true
    }
  });

  assert.deepEqual(
    JSON.parse(JSON.stringify(external)),
    {
      profilesEnabled: {
        oldValue: false,
        newValue: true
      }
    }
  );
});

test("same-key expectations may arrive out of order without hiding a later external write", () => {
  const harness = createHarness();
  harness.policy.trackExpectedLocalStorageChange("activeProfile", "profile-1");
  harness.policy.trackExpectedLocalStorageChange("activeProfile", "profile-2");

  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.policy.filterExpectedLocalStorageChanges({
      activeProfile: { newValue: "profile-2" }
    }))),
    {}
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.policy.filterExpectedLocalStorageChanges({
      activeProfile: { newValue: "profile-1" }
    }))),
    {}
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.policy.filterExpectedLocalStorageChanges({
      activeProfile: { newValue: "profile-3" }
    }))),
    {
      activeProfile: { newValue: "profile-3" }
    }
  );
});

test("failed writes discard their expectations so a real external change is not filtered", () => {
  const harness = createHarness();
  const records = harness.policy.trackExpectedLocalStorageRemovals(["profile"]);
  harness.policy.discardExpectedLocalStorageChanges(records);

  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.policy.filterExpectedLocalStorageChanges({
      profile: { oldValue: { id: "profile-1" } }
    }))),
    {
      profile: { oldValue: { id: "profile-1" } }
    }
  );
});

test("writes to the unseen-shortcut list record no expectation, since its listener never consumes one", () => {
  const harness = createHarness();
  const records = harness.policy.trackExpectedLocalStorageChanges({
    "liaUnseenShortcuts:v1": ["tile-1"],
    profile: { id: "profile-1" }
  });
  assert.deepEqual([...records.map((record) => record.key)], ["profile"]);
  assert.deepEqual([...harness.expectedLocalStorageChanges.keys()], ["profile"]);
});

test("matching same-page writes are filtered through the JSON round-trip", () => {
  const harness = createHarness();
  harness.policy.trackExpectedLocalStorageChanges({
    profileRecord: {
      id: "profile-1",
      name: "Default",
      tiles: [{ id: "tile-1", name: "GitHub", url: "https://github.com" }],
      settings: { columns: 6, rows: 4, bgType: "url", bgVal: "https://example.com/bg.jpg" },
      searchWidget: { enabled: true, mode: "web-search", engine: "google" }
    }
  });

  const external = harness.policy.filterExpectedLocalStorageChanges({
    profileRecord: {
      oldValue: null,
      newValue: {
        id: "profile-1",
        name: "Default",
        tiles: [{ id: "tile-1", name: "GitHub", url: "https://github.com" }],
        settings: { columns: 6, rows: 4, bgType: "url", bgVal: "https://example.com/bg.jpg" },
        searchWidget: { enabled: true, mode: "web-search", engine: "google" }
      }
    }
  });

  assert.deepEqual(JSON.parse(JSON.stringify(external)), {});
});

test("external object writes with reordered keys still surface when not expected", () => {
  const harness = createHarness();

  const external = harness.policy.filterExpectedLocalStorageChanges({
    profileRecord: {
      oldValue: null,
      newValue: { name: "Other", id: "profile-2" }
    }
  });

  assert.deepEqual(JSON.parse(JSON.stringify(external)), {
    profileRecord: { oldValue: null, newValue: { name: "Other", id: "profile-2" } }
  });
});

test("matching same-page writes are filtered for nested objects through the JSON round-trip", () => {
  const harness = createHarness();
  harness.policy.trackExpectedLocalStorageChanges({
    profileIndex: [
      { id: "profile-1", name: "Default", metadataBytes: 128, assetRefs: [] }
    ]
  });

  const external = harness.policy.filterExpectedLocalStorageChanges({
    profileIndex: {
      oldValue: null,
      newValue: [
        { id: "profile-1", name: "Default", metadataBytes: 128, assetRefs: [] }
      ]
    }
  });

  assert.deepEqual(JSON.parse(JSON.stringify(external)), {});
});

test("large same-length values differing only in the middle cannot consume local expectations", () => {
  const harness = createHarness();
  const framing = "x".repeat(2_200);
  const localObject = { prefix: framing, middle: "AAAA", suffix: framing };
  const externalObject = { prefix: framing, middle: "BBBB", suffix: framing };
  const localString = `start:${framing}:AAAA:${framing}:end`;
  const externalString = `start:${framing}:BBBB:${framing}:end`;
  harness.policy.trackExpectedLocalStorageChanges({ profile: localObject, asset: localString });

  const external = harness.policy.filterExpectedLocalStorageChanges({
    profile: { newValue: externalObject },
    asset: { newValue: externalString }
  });

  assert.deepEqual(JSON.parse(JSON.stringify(external)), {
    profile: { newValue: externalObject },
    asset: { newValue: externalString }
  });
});

test("matching large values still consume their exact local expectations", () => {
  const harness = createHarness();
  const value = { content: "large".repeat(1_000), tail: [1, 2, 3] };
  harness.policy.trackExpectedLocalStorageChange("profile", value);

  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.policy.filterExpectedLocalStorageChanges({
      profile: { newValue: JSON.parse(JSON.stringify(value)) }
    }))),
    {}
  );
});

test("expired local expectations cannot hide a later external write", () => {
  const harness = createHarness();
  harness.policy.trackExpectedLocalStorageChange("profile", { id: "local" });
  harness.expectedLocalStorageChanges.get("profile")[0].expiresAt = 0;

  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.policy.filterExpectedLocalStorageChanges({
      profile: { newValue: { id: "local" } }
    }))),
    { profile: { newValue: { id: "local" } } }
  );
});

test("profileViewNeedsCommit returns false when the destination matches live state", () => {
  const { policy } = loadFunctions([
    "profileViewNeedsCommit",
    "settingsEqualForView",
    "searchWidgetEqualForView"
  ]);
  const settings = { columns: 6, rows: 4, bgType: "url", bgVal: "https://example.com/bg.jpg" };
  const tiles = [
    { id: "tile-1", title: "GitHub", url: "https://github.com", image: "https://icons.test/1.png", x: 0, y: 0 }
  ];
  const searchWidget = { enabled: true, x: 3, y: 2, engine: "google" };
  const destination = { settings: { ...settings }, tiles: tiles.map((t) => ({ ...t })), searchWidget: { ...searchWidget } };

  assert.equal(policy.profileViewNeedsCommit("Default", settings, tiles, searchWidget, "Default", destination), false);
});

test("profileViewNeedsCommit detects tile position, image, and search widget changes", () => {
  const { policy } = loadFunctions([
    "profileViewNeedsCommit",
    "settingsEqualForView",
    "searchWidgetEqualForView"
  ]);
  const settings = { columns: 6, rows: 4, bgType: "url", bgVal: "https://example.com/bg.jpg" };
  const tiles = [
    { id: "tile-1", title: "GitHub", url: "https://github.com", image: "https://icons.test/1.png", x: 0, y: 0 }
  ];
  const searchWidget = { enabled: true, x: 3, y: 2, engine: "google" };

  assert.equal(
    policy.profileViewNeedsCommit(
      "Default",
      settings,
      [{ id: "tile-1", title: "GitHub", url: "https://github.com", image: "https://icons.test/1.png", x: 0, y: 0 }],
      searchWidget,
      "Default",
      { settings: { ...settings }, tiles: [{ ...tiles[0], x: 1 }], searchWidget: { ...searchWidget } }
    ),
    true
  );
  assert.equal(
    policy.profileViewNeedsCommit(
      "Default",
      settings,
      tiles,
      searchWidget,
      "Default",
      { settings: { ...settings }, tiles: [{ ...tiles[0], image: "https://icons.test/2.png" }], searchWidget: { ...searchWidget } }
    ),
    true
  );
  assert.equal(
    policy.profileViewNeedsCommit(
      "Default",
      settings,
      tiles,
      searchWidget,
      "Default",
      { settings: { ...settings }, tiles, searchWidget: { ...searchWidget, x: 4 } }
    ),
    true
  );
});

test("profileViewNeedsCommit detects profile name changes", () => {
  const { policy } = loadFunctions([
    "profileViewNeedsCommit",
    "settingsEqualForView",
    "searchWidgetEqualForView"
  ]);
  const settings = { columns: 6, rows: 4, bgType: "url", bgVal: "https://example.com/bg.jpg" };
  const tiles = [
    { id: "tile-1", title: "GitHub", url: "https://github.com", image: "https://icons.test/1.png", x: 0, y: 0 }
  ];
  const searchWidget = { enabled: true, x: 3, y: 2, engine: "google" };
  const destination = { settings: { ...settings }, tiles: tiles.map((t) => ({ ...t })), searchWidget: { ...searchWidget } };

  assert.equal(
    policy.profileViewNeedsCommit("Default", settings, tiles, searchWidget, "Externally refreshed Default", destination),
    true
  );
});

test("profileViewNeedsCommit detects monogram mode, color, character, and fill changes independently of the image", () => {
  const { policy } = loadFunctions(["profileViewNeedsCommit", "settingsEqualForView", "searchWidgetEqualForView"]);
  const tile = { id: "one", title: "Notes", url: "https://example.test/", image: "", x: 0, y: 0 };
  for (const change of [
    { iconMode: "monogram" }, { monogramColor: "#abcdef" }, { monogramText: "N" }, { monogramFill: false },
    { lastImageUrl: "https://icons.test/a.png" }
  ]) {
    assert.equal(policy.profileViewNeedsCommit("Default", {}, [tile], {}, "Default", {
      settings: {}, searchWidget: {}, tiles: [{ ...tile, ...change }]
    }), true);
  }
});

test("changedIconTiles returns only tiles whose image is new or changed", () => {
  const { policy } = loadFunctions(["changedIconTiles"]);
  const current = [
    { id: "tile-1", image: "https://icons.test/1.png" },
    { id: "tile-2", image: "https://icons.test/2.png" }
  ];
  const destination = [
    { id: "tile-1", image: "https://icons.test/1b.png" },
    { id: "tile-2", image: "https://icons.test/2.png" },
    { id: "tile-3", image: "https://icons.test/3.png" }
  ];

  assert.deepEqual(
    new Set(policy.changedIconTiles(current, destination).map((tile) => tile.id)),
    new Set(["tile-1", "tile-3"])
  );
});

test("backgroundConfigEqualForView compares only the image config", () => {
  const { policy } = loadFunctions(["backgroundConfigEqualForView"]);
  assert.equal(
    policy.backgroundConfigEqualForView(
      { bgType: "url", bgVal: "https://example.com/bg.jpg", columns: 12 },
      { bgType: "url", bgVal: "https://example.com/bg.jpg", columns: 6 }
    ),
    true
  );
  assert.equal(
    policy.backgroundConfigEqualForView(
      { bgType: "url", bgVal: "https://example.com/bg.jpg" },
      { bgType: "url", bgVal: "https://example.com/other.jpg" }
    ),
    false
  );
  assert.equal(
    policy.backgroundConfigEqualForView(
      { bgType: "url", bgVal: "https://example.com/bg.jpg" },
      { bgType: "upload", bgVal: "https://example.com/bg.jpg" }
    ),
    false
  );
});

test("processExternalStorageChanges skips preload and commit when the destination matches live state", () => {
  const { extractFunction } = require("./app-source-helper.cjs");
  const source = extractFunction("synchronizeExternalStorageChanges");
  const needsCommit = source.indexOf("profileViewNeedsCommit");
  const preloadAll = source.indexOf("preloadActiveIcons(destination.tiles)");
  const preloadChanged = source.indexOf("preloadActiveIcons(preloadTiles, {");

  assert.notEqual(needsCommit, -1, "should consult the view diff before preloading");
  assert.equal(preloadAll, -1, "should no longer preload every destination tile");
  assert.notEqual(preloadChanged, -1, "should preload only changed tiles");
});

test("an external active-profile refresh keeps committed identity and view coherent during preload", async () => {
  let releasePreload;
  let preloadEntered = false;
  const preloadGate = new Promise((resolve) => { releasePreload = resolve; });
  const profileA = { id: "a", name: "A" };
  const profileB = { id: "b", name: "B" };
  const settingsA = { columns: 6, rows: 4, bgType: "default", bgVal: "" };
  const tilesA = [{ id: "a-tile", image: "", x: 0, y: 0 }];
  const searchA = { enabled: true, x: 0, y: 3 };
  const summariesA = [{ id: "a", name: "A" }];
  const summariesB = [{ id: "b", name: "B" }];
  const state = {
    activeProfileId: "a",
    activeProfile: profileA,
    profiles: summariesA,
    settings: settingsA,
    tiles: tilesA,
    searchWidget: searchA,
    notesWidget: { enabled: false, text: "", x: 0, y: 0 },
    notesDraft: ""
  };
  const commits = [];
  let storedActiveProfileId = "b";
  const { policy } = loadFunctions(["processExternalStorageChanges", "synchronizeExternalStorageChanges"], {
    enqueueActiveProfileSave: operation => operation(),
    state,
    clearGridDimensionPreview: () => {},
    flushNotesDraft: async () => true,
    PROFILES_ENABLED_KEY: "profilesEnabled",
    CONTROL_BAR_POSITION_KEY: "controlPosition",
    EMPTY_PROFILE_HINT_DISMISSED_KEY: "emptyHint",
    AUTO_HIDE_CONTROL_BAR_KEY: "autoHide",
    PROFILE_KEYBOARD_SHORTCUTS_KEY: "keyboardShortcuts",
    ACTIVE_PROFILE_KEY: "activeProfile",
    PROFILES_INDEX_KEY: "profilesIndex",
    PENDING_ADD_REQUESTS_KEY: "pendingAdds",
    profileRecordKey: (id) => `profile:${id}`,
    loadExternalProfileStateCandidate: async () => ({
      profiles: summariesB,
      activeProfileId: "b",
      activeProfile: profileB
    }),
    prepareProfileView: () => ({
      settings: { columns: 8, rows: 5, bgType: "default", bgVal: "" },
      tiles: [],
      searchWidget: { enabled: false, x: 0, y: 0 },
      notesWidget: { enabled: false, text: "", x: 0, y: 0 }
    }),
    profileSummaryListsMatch: () => false,
    profileViewNeedsCommit: () => true,
    stageIconView: () => "stage",
    clearStagedIconView() {},
    releaseIconAtlas() {},
    changedIconTiles: () => [],
    backgroundConfigEqualForView: () => true,
    preloadActiveIcons: async () => {
      preloadEntered = true;
      await preloadGate;
    },
    preloadActiveBackground: async () => {},
    storageGet: async () => storedActiveProfileId,
    commitProfileView: async (...args) => { commits.push(args); },
    commitExternalProfileSummaries: async () => {},
    processPendingAddRequests: async () => {}
  });

  const refresh = policy.processExternalStorageChanges({ profilesIndex: { newValue: summariesB } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(preloadEntered, true);
  assert.equal(state.activeProfileId, "a");
  assert.equal(state.activeProfile, profileA);
  assert.equal(state.settings, settingsA);
  assert.equal(state.tiles, tilesA);
  assert.equal(state.searchWidget, searchA);

  // Simulate a user switch winning while the external destination is staged.
  state.activeProfileId = "c";
  storedActiveProfileId = "c";
  releasePreload();
  await refresh;
  assert.deepEqual(commits, []);
});

test("a coherent external refresh passes identity, view, and summaries to one guarded commit", async () => {
  const profileA = { id: "a", name: "A" };
  const profileB = { id: "b", name: "B" };
  const summariesA = [{ id: "a", name: "A" }];
  const summariesB = [{ id: "b", name: "B" }];
  const state = {
    activeProfileId: "a",
    activeProfile: profileA,
    profiles: summariesA,
    settings: { bgType: "default", bgVal: "" },
    tiles: [],
    searchWidget: { enabled: true },
    notesWidget: { enabled: false, text: "" },
    notesDraft: ""
  };
  let committed = null;
  const destination = {
    settings: { bgType: "solid", bgVal: "#123456" },
    tiles: [{ id: "b-tile", image: "", x: 0, y: 0 }],
    searchWidget: { enabled: false },
    notesWidget: { enabled: false, text: "" }
  };
  const { policy } = loadFunctions(["processExternalStorageChanges", "synchronizeExternalStorageChanges"], {
    enqueueActiveProfileSave: operation => operation(),
    state,
    clearGridDimensionPreview: () => {},
    flushNotesDraft: async () => true,
    PROFILES_ENABLED_KEY: "profilesEnabled",
    CONTROL_BAR_POSITION_KEY: "controlPosition",
    EMPTY_PROFILE_HINT_DISMISSED_KEY: "emptyHint",
    AUTO_HIDE_CONTROL_BAR_KEY: "autoHide",
    PROFILE_KEYBOARD_SHORTCUTS_KEY: "keyboardShortcuts",
    ACTIVE_PROFILE_KEY: "activeProfile",
    PROFILES_INDEX_KEY: "profilesIndex",
    PENDING_ADD_REQUESTS_KEY: "pendingAdds",
    profileRecordKey: (id) => `profile:${id}`,
    loadExternalProfileStateCandidate: async () => ({
      profiles: summariesB,
      activeProfileId: "b",
      activeProfile: profileB
    }),
    prepareProfileView: () => destination,
    profileSummaryListsMatch: () => false,
    profileViewNeedsCommit: () => true,
    stageIconView: () => "stage",
    clearStagedIconView() {},
    releaseIconAtlas() {},
    changedIconTiles: () => destination.tiles,
    backgroundConfigEqualForView: () => false,
    preloadActiveIcons: async () => {},
    preloadActiveBackground: async () => {},
    storageGet: async () => "b",
    commitProfileView: async (profile, view, options) => {
      committed = { profile, view, summaries: options.summaries, retained: options.retainIf() };
    },
    commitExternalProfileSummaries: async () => {},
    processPendingAddRequests: async () => {}
  });

  await policy.processExternalStorageChanges({ activeProfile: { newValue: "b" } });
  assert.deepEqual(committed, {
    profile: profileB,
    view: destination,
    summaries: summariesB,
    retained: true
  });
});

test("a same-profile external refresh preserves and rebases an unsaved Notes draft", async () => {
  const committedNotes = { enabled: true, text: "committed", x: 0, y: 2 };
  const externalNotes = { enabled: true, text: "external", x: 0, y: 2 };
  const profile = { id: "a", name: "A", notesWidget: committedNotes };
  const externalProfile = { id: "a", name: "External A", notesWidget: externalNotes };
  const summaries = [{ id: "a", name: "A" }];
  const externalSummaries = [{ id: "a", name: "External A" }];
  const state = {
    activeProfileId: "a",
    activeProfile: profile,
    profiles: summaries,
    settings: { bgType: "default", bgVal: "" },
    tiles: [],
    searchWidget: { enabled: false },
    notesWidget: committedNotes,
    notesDraft: "local draft"
  };
  const destination = {
    settings: { bgType: "solid", bgVal: "#123456" },
    tiles: [],
    searchWidget: { enabled: false },
    notesWidget: externalNotes
  };
  let preserveNotesDraft = false;
  let flushes = 0;
  const { policy } = loadFunctions(["processExternalStorageChanges", "synchronizeExternalStorageChanges"], {
    enqueueActiveProfileSave: operation => operation(),
    state,
    clearGridDimensionPreview: () => {},
    flushNotesDraft: async () => { flushes += 1; return true; },
    PROFILES_ENABLED_KEY: "profilesEnabled",
    CONTROL_BAR_POSITION_KEY: "controlPosition",
    EMPTY_PROFILE_HINT_DISMISSED_KEY: "emptyHint",
    AUTO_HIDE_CONTROL_BAR_KEY: "autoHide",
    PROFILE_KEYBOARD_SHORTCUTS_KEY: "keyboardShortcuts",
    ACTIVE_PROFILE_KEY: "activeProfile",
    PROFILES_INDEX_KEY: "profilesIndex",
    PENDING_ADD_REQUESTS_KEY: "pendingAdds",
    profileRecordKey: (id) => `profile:${id}`,
    loadExternalProfileStateCandidate: async () => ({
      profiles: externalSummaries,
      activeProfileId: "a",
      activeProfile: externalProfile
    }),
    prepareProfileView: () => destination,
    profileSummaryListsMatch: () => false,
    profileViewNeedsCommit: () => true,
    stageIconView: () => "stage",
    clearStagedIconView: () => {},
    releaseIconAtlas: () => {},
    changedIconTiles: () => [],
    backgroundConfigEqualForView: () => false,
    preloadActiveIcons: async () => {},
    preloadActiveBackground: async () => {},
    storageGet: async () => "a",
    commitProfileView: async (_profile, view, options) => {
      preserveNotesDraft = options.preserveNotesDraft;
      state.activeProfile = externalProfile;
      state.notesWidget = view.notesWidget;
      return true;
    },
    commitExternalProfileSummaries: async () => {},
    processPendingAddRequests: async () => {}
  });

  await policy.processExternalStorageChanges({ "profile:a": { newValue: externalProfile } });
  assert.equal(preserveNotesDraft, true);
  assert.equal(flushes, 1);
  assert.equal(state.notesDraft, "local draft");
  assert.equal(state.notesWidget.text, "external");
});

test("renderBackground reuses the existing decoded background when the config is unchanged", () => {
  const { extractFunction } = require("./app-source-helper.cjs");
  const source = extractFunction("renderBackground");
  const reuseCheck = source.indexOf("state.displayedBackgroundKey === bgKey");
  const releaseCall = source.indexOf("releaseBackgroundObjectUrl()");

  assert.notEqual(reuseCheck, -1, "should short-circuit when the image config is unchanged");
  assert.ok(releaseCall > reuseCheck, "release should only happen outside the reuse branch");
});

test("reportStorageChangeError surfaces data-limit and storage errors like the global handler", () => {
  const alerts = [];
  const reported = [];
  const logged = [];
  const harness = loadFunctions(["reportStorageChangeError"], {
    alert: (message) => alerts.push(message),
    reportStorageError: (error) => reported.push(error),
    console: {
      error: (message, error) => logged.push([message, error])
    }
  });

  const dataLimit = new Error("limit message");
  dataLimit.name = "DataLimitError";
  harness.policy.reportStorageChangeError(dataLimit);
  assert.deepEqual(alerts, ["limit message"]);

  const storage = new Error("storage failed");
  storage.name = "StorageError";
  harness.policy.reportStorageChangeError(storage);
  assert.deepEqual(reported, [storage]);

  const other = new Error("boom");
  harness.policy.reportStorageChangeError(other);
  assert.equal(logged.length, 1);
  assert.equal(logged[0][0], "Failed to synchronize Lia storage changes");
  assert.equal(logged[0][1], other);
});

test('same-page notifications ignore nested object key order but retain array order', () => {
  const h = createHarness();
  h.policy.trackExpectedLocalStorageChange('record', { settings: { theme: 'dark', columns: 11 }, tiles: ['a', 'b'] });
  assert.equal(Object.keys(h.policy.filterExpectedLocalStorageChanges({ record: {
    newValue: { tiles: ['a', 'b'], settings: { columns: 11, theme: 'dark' } }
  } })).length, 0);
  h.policy.trackExpectedLocalStorageChange('record', { tiles: ['a', 'b'] });
  assert.equal(Object.keys(h.policy.filterExpectedLocalStorageChanges({ record: { newValue: { tiles: ['b', 'a'] } } })).length, 1);
});

test("an identical profile write registers no expectation, so an external A to B to A change reaches the page", async () => {
  const index = (name) => [{ id: "a", name, metadataBytes: 10, assetRefs: [] }];
  const active = { id: "a", name: "Default", tiles: [], settings: {} };
  const stored = { index: index("Default"), active: "a", hot: active, "profile:a": active };
  const state = {
    activeProfile: active, profiles: index("Default"), profileStorageReady: true,
    profileStorageInitializing: false, profileIndexBaseline: null
  };
  const harness = loadFunctions([
    "persistProfileStorage", "profileRecordMatchesCommitted", "storageValueFingerprint",
    "sanitizeProfileRecord", "profileStorageFingerprint", "profileIndexFingerprint",
    "trackExpectedLocalStorageChanges", "trackExpectedLocalStorageChange",
    "filterExpectedLocalStorageChanges", "storageChangeFingerprint"
  ], {
    state, PROFILES_INDEX_KEY: "index", ACTIVE_PROFILE_KEY: "active", HOT_PROFILE_RECORD_KEY: "hot",
    PROFILE_RECORD_KEY_PREFIX: "profile:", MAX_TOTAL_UPLOADED_ASSET_BYTES: 75_000_000,
    expectedLocalStorageChanges: new Map(), LOCAL_STORAGE_CHANGE_TTL_MS: 10_000,
    profileRecordKey: (id) => `profile:${id}`, profileIndexValue: (value) => value,
    normalizeProfilesIndex: (value) => value || [], withProfileStorageLock: (operation) => operation(),
    sanitizeStoredProfile: (value) => value && structuredClone(value),
    storageGetItems: async (keys) => Object.fromEntries(keys.map((key) => [key, stored[key]])),
    // Mirrors storageSetItems: every written key registers an expectation.
    storageSetItems: async (items) => {
      harness.policy.trackExpectedLocalStorageChanges(items);
      Object.assign(stored, structuredClone(items));
    },
    storageChangeProcessing: Promise.resolve(), processExternalStorageChanges: async () => {},
    reportStorageChangeError() {}, namedError: (name, message) => Object.assign(new Error(message), { name })
  });
  state.profileIndexBaseline = harness.policy.profileIndexFingerprint(state.profiles);

  // Storage already holds the index and the record: nothing is written or expected.
  await harness.policy.persistProfileStorage({
    index: index("Default"), "profile:a": structuredClone(active)
  });
  assert.equal(harness.expectedLocalStorageChanges.size, 0);

  // Another tab renames the profile and renames it back.
  const forward = harness.policy.filterExpectedLocalStorageChanges({
    index: { oldValue: index("Default"), newValue: index("Other") }
  });
  const back = harness.policy.filterExpectedLocalStorageChanges({
    index: { oldValue: index("Other"), newValue: index("Default") }
  });
  assert.deepEqual(Object.keys(forward), ["index"]);
  assert.deepEqual(Object.keys(back), ["index"]);
});

test('failed Notes save retains external refresh and retries after successful draft persistence', async () => {
  const state = { notesDraft: 'draft', notesWidget: { text: '' }, notesSaveFailed: true };
  let attempts = 0;
  const failure = new Error('Synthetic save failure');
  const sandbox = loadFunctions(['processExternalStorageChanges', 'retainExternalStorageChanges', 'flushNotesDraft'], {
    state, clearTimeout, PROFILES_INDEX_KEY: 'index', PENDING_ADD_REQUESTS_KEY: 'pending', storageChangeProcessing: Promise.resolve(),
    synchronizeExternalStorageChanges: async () => { if (++attempts === 1) throw failure; },
    reportStorageChangeError() {}, renderNotesSaveStatus() {},
    saveNotesDraftWithRetry: async () => { state.notesSaveFailed = false; return true; }
  });
  await sandbox.policy.processExternalStorageChanges({ active: { newValue: 'B' } });
  assert.equal(attempts, 1);
  await sandbox.policy.flushNotesDraft();
  await sandbox.storageChangeProcessing;
  assert.equal(attempts, 2);
  assert.equal(state.deferredExternalStorageChanges, null);
});

test("unsupported notification values remain external without stopping other notifications", () => {
  const { policy } = loadFunctions([
    "trackExpectedLocalStorageChange", "filterExpectedLocalStorageChanges",
    "storageChangeFingerprint", "storageValueFingerprint"
  ], { expectedLocalStorageChanges: new Map(), LOCAL_STORAGE_CHANGE_TTL_MS: 1000 });
  const circular = {};
  circular.self = circular;
  policy.trackExpectedLocalStorageChange("circular", circular);
  policy.trackExpectedLocalStorageChange("bigint", 1n);
  policy.trackExpectedLocalStorageChange("valid", { name: "Saved" });
  const changes = {
    circular: { newValue: circular }, bigint: { newValue: 1n },
    valid: { newValue: { name: "Saved" } }, external: { newValue: true }
  };
  const external = policy.filterExpectedLocalStorageChanges(changes);
  assert.deepEqual(Object.keys(external), ["circular", "bigint", "external"]);
  assert.equal(external.circular, changes.circular);
  assert.equal(external.bigint, changes.bigint);
});

test("an external candidate holds the shared storage lock across its index and canonical record reads", async () => {
  let locked = false;
  const reads = [];
  const profile = { id: "active", name: "Current" };
  const { policy } = loadFunctions(["loadExternalProfileStateCandidate"], {
    PROFILES_INDEX_KEY: "index", ACTIVE_PROFILE_KEY: "active",
    withProfileStorageLock: async operation => {
      assert.equal(locked, false);
      locked = true;
      try { return await operation(); } finally { locked = false; }
    },
    storageGetItems: async keys => {
      assert.equal(locked, true);
      reads.push([...keys]);
      return { index: [{ id: "active", name: "Current" }], active: "active" };
    },
    storageGet: async key => { assert.equal(locked, true); reads.push(key); return profile; },
    profileRecordKey: id => `profile:${id}`,
    normalizeProfilesIndex: index => index,
    profilesIndexIsComplete: () => true,
    profileIndexFingerprint: () => "index-baseline",
    sanitizeProfileRecord: raw => raw,
    profileSummaryFromRecord: raw => ({ id: raw.id, name: raw.name })
  });
  const candidate = await policy.loadExternalProfileStateCandidate();
  assert.equal(candidate.activeProfile, profile);
  assert.equal(candidate.indexBaseline, "index-baseline");
  assert.deepEqual(reads, [["index", "active"], "profile:active"]);
  assert.equal(locked, false);
});
