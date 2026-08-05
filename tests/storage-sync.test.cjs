const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function createHarness() {
  return loadFunctions([
    "deepSortKeys",
    "deepFingerprint",
    "trackExpectedLocalStorageChanges",
    "trackExpectedLocalStorageRemovals",
    "trackExpectedLocalStorageChange",
    "discardExpectedLocalStorageChanges",
    "filterExpectedLocalStorageChanges",
    "storageValueFingerprint"
  ], {
    expectedLocalStorageChanges: new Map(),
    LOCAL_STORAGE_CHANGE_TTL_MS: 10_000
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

test("matching same-page writes are filtered even when Chrome reorders object keys", () => {
  const harness = createHarness();
  harness.policy.trackExpectedLocalStorageChanges({
    // Insertion order (as written by this tab): name, then tiles, settings,
    // searchWidget before id. Chrome's storage.local round-trip alphabetizes
    // object keys, so the change.newValue arrives as id, name, searchWidget,
    // settings, tiles. A naive JSON.stringify fingerprint would mismatch.
    profileRecord: {
      name: "Default",
      tiles: [{ id: "tile-1", name: "GitHub", url: "https://github.com" }],
      settings: { columns: 6, rows: 4, bgType: "url", bgVal: "https://example.com/bg.jpg" },
      searchWidget: { enabled: true, mode: "web-search", engine: "google" },
      id: "profile-1"
    }
  });

  const external = harness.policy.filterExpectedLocalStorageChanges({
    profileRecord: {
      oldValue: null,
      newValue: {
        id: "profile-1",
        name: "Default",
        searchWidget: { enabled: true, mode: "web-search", engine: "google" },
        settings: { columns: 6, rows: 4, bgType: "url", bgVal: "https://example.com/bg.jpg" },
        tiles: [{ id: "tile-1", name: "GitHub", url: "https://github.com" }]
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

test("matching same-page writes are filtered for nested reordered keys", () => {
  const harness = createHarness();
  harness.policy.trackExpectedLocalStorageChanges({
    // Nested objects with insertion order differing from alphabetical order.
    profileIndex: [
      { name: "Default", id: "profile-1", metadataBytes: 128, assetRefs: [] }
    ]
  });

  // Chrome alphabetizes nested keys too: assetRefs, id, metadataBytes, name.
  const external = harness.policy.filterExpectedLocalStorageChanges({
    profileIndex: {
      oldValue: null,
      newValue: [
        { assetRefs: [], id: "profile-1", metadataBytes: 128, name: "Default" }
      ]
    }
  });

  assert.deepEqual(JSON.parse(JSON.stringify(external)), {});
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
  const source = extractFunction("processExternalStorageChanges");
  const needsCommit = source.indexOf("profileViewNeedsCommit");
  const preloadAll = source.indexOf("preloadActiveIcons(destination.tiles)");
  const preloadChanged = source.indexOf("preloadActiveIcons(preloadTiles)");

  assert.notEqual(needsCommit, -1, "should consult the view diff before preloading");
  assert.equal(preloadAll, -1, "should no longer preload every destination tile");
  assert.notEqual(preloadChanged, -1, "should preload only changed tiles");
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
