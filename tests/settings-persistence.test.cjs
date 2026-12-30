const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const themePolicy = require("../theme-policy.js");
const gradientPolicy = require("../gradient-policy.js");
const glassPolicy = require("../glass-policy.js");
const labelPolicy = require("../label-color-policy.js");
const { DEFAULT_THEME } = themePolicy;

const DEFAULT_SETTINGS = Object.freeze({
  showLabels: true,
  columns: 12,
  rows: 6,
  bgType: "default",
  bgVal: "",
  bgColorHint: "",
  bgTexture: "none",
  defaultBgTexture: "none",
  iconSize: 64,
  labelSize: 12,
  theme: DEFAULT_THEME,
  glassMode: "opaque",
  lastSolidColor: "",
  lastBgUrl: "",
  lastGradient: "",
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

function createHarness({ write, validate = () => {}, enqueue } = {}) {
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
    "sanitizeSettings", "clampInteger", "clamp", "isHexColor", "isHttpUrl",
    "backgroundIdentityMatches",
    "settingsSnapshotsMatch"
  ], {
    DEFAULT_SETTINGS,
    syncTour() {},
    state,
    URL,
    ...themePolicy, ...gradientPolicy, ...glassPolicy, ...labelPolicy,
    ICON_SIZE_MIN: 50, ICON_SIZE_MAX: 200,
    MAX_URL_LENGTH: 8192,
    BACKGROUND_TYPES: new Set(["default", "solid", "url", "upload"]),
    BACKGROUND_TEXTURES: new Set(["none", "grid", "dots", "hstripes", "vstripes", "diagonal", "diamonds", "triangles", "rings", "starfield"]),
    isProfileAssetRef: () => false,
    isSafeImageDataUrl: () => false,
    enqueueActiveProfileSave: enqueue || ((operation) => operation()),
    assertActiveProfileWithinStorageLimit: validate,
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


test("sanitation reflects input mutations and never shares returned settings", () => {
  const { harness } = createHarness();
  const input = { ...DEFAULT_SETTINGS };
  const first = harness.policy.sanitizeSettings(input);
  input.columns = 8;
  input.theme = "dark";
  const second = harness.policy.sanitizeSettings(input);
  assert.equal(second.columns, 8);
  assert.equal(second.theme, "dark");
  second.columns = 4;
  assert.equal(harness.policy.sanitizeSettings(input).columns, 8);
  assert.equal(first.columns, 12);
});

test("size-limit rejection restores the current preview without writing", async () => {
  const failure = Object.assign(new Error("limit"), { name: "DataLimitError" });
  const { harness, state, restoreCount } = createHarness({
    validate: () => { throw failure; },
    write: async () => assert.fail("must not write an oversized candidate")
  });
  await assert.rejects(harness.policy.saveSettings(), failure);
  assert.equal(state.settings.columns, 12);
  assert.equal(state.activeProfile.settings.columns, 12);
  assert.equal(restoreCount(), 1);
});

test("a queued size-limit rejection preserves a newer preview", async () => {
  let queued;
  const failure = Object.assign(new Error("limit"), { name: "DataLimitError" });
  const { harness, state, restoreCount } = createHarness({
    enqueue: (operation) => { queued = operation; },
    validate: () => { throw failure; }
  });
  await harness.policy.saveSettings();
  state.settings.columns = 10;
  await assert.rejects(queued(), failure);
  assert.equal(state.settings.columns, 10);
  assert.equal(state.activeProfile.settings.columns, 12);
  assert.equal(restoreCount(), 0);
});

test("a queued settings save cannot write into a different active profile", async () => {
  let queued;
  const { harness, state } = createHarness({
    enqueue: (operation) => { queued = operation; },
    write: async () => assert.fail("must not write the old candidate into the destination")
  });
  await harness.policy.saveSettings();
  state.activeProfileId = "profile-2";
  state.activeProfile = { id: "profile-2", settings: { ...DEFAULT_SETTINGS } };
  state.settings = { ...DEFAULT_SETTINGS };
  await queued();
  assert.equal(state.activeProfile.id, "profile-2");
  assert.equal(state.activeProfile.settings.columns, 12);
});

test("debounced settings failures report once for timer and explicit flush", async () => {
  for (const flush of [false, true]) {
    const timers = new Map();
    const errors = [];
    let timerId = 0;
    let writes = 0;
    const failure = Object.assign(new Error("storage failed"), { name: "StorageError" });
    const { policy } = loadFunctions(["debounceSettingsUpdate", "debounce"], {
      setTimeout: (callback, delay) => {
        assert.equal(delay, 200);
        timers.set(++timerId, callback);
        return timerId;
      },
      clearTimeout: (id) => timers.delete(id),
      reportStorageChangeError: (error) => errors.push(error)
    });
    const save = policy.debounceSettingsUpdate(async () => { writes += 1; throw failure; }, 200);
    save();
    save();
    assert.equal(timers.size, 1);
    if (flush) await save.flush();
    else await [...timers.values()][0]();
    await save.flush();
    assert.equal(writes, 1);
    assert.deepEqual(errors, [failure]);
  }
});
