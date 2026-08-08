const test = require("node:test");
const assert = require("node:assert/strict");
const { extractFunction, loadFunctions } = require("./app-source-helper.cjs");

function migrationHarness({ failSave = false } = {}) {
  const state = { autoHideControlBar: false, activeProfileId: null, activeProfile: null, profiles: [] };
  const events = [];
  const harness = loadFunctions([
    "resolveLegacyAutoHideControlBar",
    "prepareLegacyProfileMigration",
    "migrateProfilesToLightweightIndex"
  ], {
    state,
    DEFAULT_THEME: "auto",
    AUTO_HIDE_CONTROL_BAR_KEY: "globalAutoHide",
    LEGACY_GLOBAL_THEME_KEY: "legacyTheme",
    recoverStoredProfiles: (profiles, activeProfileId) => ({
      profiles,
      activeProfileId,
      repaired: false
    }),
    preserveCorruptProfilesBackup: async () => ({ backupPreserved: true }),
    externalizeProfilesAssets: async () => {},
    profileSummaryFromRecord: (profile) => ({ id: profile.id, name: profile.name }),
    saveAllProfileRecords: async (profiles, options) => {
      events.push(["save", profiles, options]);
      if (failSave) throw new Error("write failed");
    },
    storageSetItems: async (items) => events.push(["set", items]),
    storageRemove: async (key) => events.push(["remove", key]),
    reportProfileRecovery() {}
  });
  return { harness, state, events };
}

test("legacy preferences are captured before profile sanitation", () => {
  const { harness } = migrationHarness();
  const rawProfiles = [
    { id: "a", name: "A", settings: { autoHideControlBar: true } },
    { id: "b", name: "B", settings: { theme: "light", autoHideControlBar: false } }
  ];

  const migration = harness.policy.prepareLegacyProfileMigration(rawProfiles, "a", {
    legacyTheme: "dark",
    applyLegacyTheme: true,
    seedGlobalAutoHide: true
  });

  assert.equal(migration.profiles[0].settings.theme, "dark");
  assert.equal(migration.profiles[1].settings.theme, "light");
  assert.equal(migration.autoHideControlBar, true);
  assert.equal(rawProfiles[0].settings.theme, undefined, "raw recovery input must not be mutated");
});

test("legacy profile migration writes recovered profiles and global auto-hide before removing theme", async () => {
  const { harness, state, events } = migrationHarness();
  const rawProfiles = [
    { id: "a", name: "A", settings: { autoHideControlBar: true } },
    { id: "b", name: "B", settings: { theme: "light" } }
  ];

  await harness.policy.migrateProfilesToLightweightIndex(rawProfiles, "a", {
    legacyTheme: "dark",
    applyLegacyTheme: true,
    seedGlobalAutoHide: true
  });

  assert.equal(events[0][0], "save");
  assert.equal(events[0][1][0].settings.theme, "dark");
  assert.equal(events[0][1][1].settings.theme, "light");
  assert.deepEqual(JSON.parse(JSON.stringify(events[0][2].additionalItems)), {
    globalAutoHide: true
  });
  assert.deepEqual(events[1], ["remove", "legacyTheme"]);
  assert.equal(state.autoHideControlBar, true);
});

test("a failed recovery write leaves legacy migration markers available for retry", async () => {
  const { harness, state, events } = migrationHarness({ failSave: true });

  await assert.rejects(
    harness.policy.migrateProfilesToLightweightIndex(
      [{ id: "a", name: "A", settings: { autoHideControlBar: true } }],
      "a",
      { legacyTheme: "dark", applyLegacyTheme: true, seedGlobalAutoHide: true }
    ),
    /write failed/
  );

  assert.equal(events.some(([event]) => event === "remove"), false);
  assert.equal(state.autoHideControlBar, false);
});

test("legacy list, legacy index, and incomplete-v3 paths forward pre-sanitization preferences", () => {
  const source = extractFunction("loadProfilesState");

  assert.match(source, /recoverIndexedProfiles\(index, rawActiveProfileId, legacyMigrationOptions\)/);
  assert.equal(
    [...source.matchAll(/migrateProfilesToLightweightIndex\([\s\S]*?legacyMigrationOptions[\s\S]*?\)/g)].length,
    2
  );
  assert.match(source, /seedGlobalAutoHide:[\s\S]*!Object\.prototype\.hasOwnProperty\.call\(base, AUTO_HIDE_CONTROL_BAR_KEY\)/);
});
