const test = require("node:test");
const assert = require("node:assert/strict");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");

function recoveryHarness({ saveAllProfileRecords }) {
  const state = {
    profiles: [{ id: "old", name: "Old" }],
    activeProfileId: "old",
    activeProfile: { id: "old", name: "Old" }
  };
  const recoveredProfile = { id: "current", name: "Current", settings: {}, tiles: [] };
  return loadFunctions(["recoverCurrentIndexedProfiles"], {
    state,
    profileRecordKey: (id) => `profile:${id}`,
    storageGetItems: async () => ({ "profile:current": recoveredProfile }),
    recoverStoredProfiles: () => ({
      profiles: [recoveredProfile],
      activeProfileId: "current",
      repaired: false
    }),
    preserveCorruptProfilesBackup: async () => null,
    externalizeProfilesAssets: async () => {},
    saveAllProfileRecords,
    reportProfileRecovery: () => {}
  });
}

test("startup contains no pre-public storage keys or migration functions", () => {
  assert.doesNotMatch(
    appSource,
    /liaTheme:v1|liaProfilesList:v1|liaProfilesIndex:v2|liaIconCache:v1|liaBackgroundCache:v1/
  );
  assert.doesNotMatch(appSource, /migrateLegacy|PROFILE_ASSET_DURABILITY_KEY/);
});

test("failed current-index recovery does not commit active live state", async () => {
  const failure = new Error("storage failed");
  const harness = recoveryHarness({
    saveAllProfileRecords: async () => { throw failure; }
  });

  await assert.rejects(
    harness.policy.recoverCurrentIndexedProfiles([{ id: "current" }], "current"),
    failure
  );
  assert.equal(harness.state.activeProfileId, "old");
  assert.equal(harness.state.activeProfile.id, "old");
  assert.deepEqual(harness.state.profiles, [{ id: "old", name: "Old" }]);
});

test("successful current-index recovery commits the active record after persistence", async () => {
  let persisted = false;
  const harness = recoveryHarness({
    saveAllProfileRecords: async () => { persisted = true; }
  });

  await harness.policy.recoverCurrentIndexedProfiles([{ id: "current" }], "current");
  assert.equal(persisted, true);
  assert.equal(harness.state.activeProfileId, "current");
  assert.equal(harness.state.activeProfile.id, "current");
});
