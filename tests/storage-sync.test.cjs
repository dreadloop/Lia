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
