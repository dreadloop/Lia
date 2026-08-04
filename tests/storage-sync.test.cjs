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
