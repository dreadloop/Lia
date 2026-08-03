const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const { DEFAULT_THEME } = require("../theme-policy.js");

const DEFAULT_SETTINGS = Object.freeze({
  showLabels: true,
  columns: 12,
  rows: 6,
  bgType: "default",
  bgVal: "",
  bgColorHint: "",
  bgTexture: "none",
  iconSize: 64,
  labelSize: 12,
  theme: DEFAULT_THEME,
  labelColorMode: "auto",
  labelCustomColor: "",
  labelCustomColorSet: false
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createHarness({ write } = {}) {
  const state = {
    activeProfileId: "profile-1",
    activeProfile: {
      id: "profile-1",
      name: "Default",
      settings: { ...DEFAULT_SETTINGS },
      tiles: []
    },
    settings: { ...DEFAULT_SETTINGS, columns: 8 }
  };
  let restores = 0;
  const harness = loadFunctions([
    "saveSettings",
    "backgroundIdentityMatches",
    "settingsSnapshotsMatch"
  ], {
    DEFAULT_SETTINGS,
    state,
    sanitizeSettings: (settings) => ({ ...settings }),
    enqueueActiveProfileSave: (operation) => operation(),
    assertActiveProfileWithinStorageLimit: () => {},
    saveProfileRecord: write || (async () => {}),
    restoreCommittedSettingsPresentation: () => {
      restores += 1;
    }
  });
  return {
    harness,
    state,
    restoreCount: () => restores
  };
}

test("settings remain uncommitted until their storage write succeeds", async () => {
  const pending = deferred();
  const { harness, state } = createHarness({
    write: () => pending.promise
  });

  const save = harness.policy.saveSettings();
  await Promise.resolve();
  assert.equal(state.activeProfile.settings.columns, 12);

  pending.resolve();
  await save;
  assert.equal(state.activeProfile.settings.columns, 8);
});

test("a failed settings write restores the last committed settings and presentation", async () => {
  const failure = new Error("storage unavailable");
  const { harness, state, restoreCount } = createHarness({
    write: async () => {
      throw failure;
    }
  });

  await assert.rejects(harness.policy.saveSettings(), failure);
  assert.equal(state.settings.columns, 12);
  assert.equal(state.activeProfile.settings.columns, 12);
  assert.equal(restoreCount(), 1);
});

test("a failed older write does not overwrite a newer settings preview", async () => {
  const pending = deferred();
  const failure = new Error("storage unavailable");
  const { harness, state, restoreCount } = createHarness({
    write: () => pending.promise
  });

  const save = harness.policy.saveSettings();
  await Promise.resolve();
  state.settings = { ...state.settings, columns: 10 };
  pending.reject(failure);

  await assert.rejects(save, failure);
  assert.equal(state.settings.columns, 10);
  assert.equal(state.activeProfile.settings.columns, 12);
  assert.equal(restoreCount(), 0);
});

test("label color mode and retained custom color commit with the profile settings", async () => {
  const { harness, state } = createHarness();
  state.settings = {
    ...state.settings,
    labelColorMode: "custom",
    labelCustomColor: "#336699",
    labelCustomColorSet: true
  };

  await harness.policy.saveSettings();

  assert.equal(state.activeProfile.settings.labelColorMode, "custom");
  assert.equal(state.activeProfile.settings.labelCustomColor, "#336699");
  assert.equal(state.activeProfile.settings.labelCustomColorSet, true);
});
