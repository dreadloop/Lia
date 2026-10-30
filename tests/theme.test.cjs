const test = require("node:test");
const assert = require("node:assert/strict");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");
const { sanitizeTheme, resolveEffectiveTheme, DEFAULT_THEME } = require("../theme-policy.js");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createThemeHarness({ sanitizeSettings, write } = {}) {
  const state = {
    settings: { theme: "auto" },
    activeProfile: { id: "profile-1", settings: { theme: "auto" } },
    activeProfileId: "profile-1"
  };
  const inputs = ["auto", "light", "dark"].map((value) => ({
    value,
    checked: value === "auto",
    disabled: false
  }));
  let applied = 0;
  let restores = 0;
  const harness = loadFunctions(["setTheme", "saveSettings"], {
    sanitizeTheme,
    DEFAULT_SETTINGS: { theme: DEFAULT_THEME },
    state,
    themeInputs: inputs,
    storageSet: write,
    applyTheme: () => {
      applied += 1;
      for (const input of inputs) input.checked = input.value === state.settings.theme;
    },
    syncThemeToUI: () => {
      for (const input of inputs) input.checked = input.value === state.settings.theme;
    },
    applyLabelColor: () => {},
    sanitizeSettings: sanitizeSettings || ((settings) => ({ ...settings })),
    enqueueActiveProfileSave: (operation) => operation(),
    assertActiveProfileWithinStorageLimit: () => {},
    backgroundIdentityMatches: () => true,
    settingsSnapshotsMatch: (left, right) => left?.theme === right?.theme,
    saveProfileRecord: write || (async () => {}),
    restoreCommittedSettingsPresentation: () => {
      restores += 1;
      for (const input of inputs) input.checked = input.value === state.settings.theme;
    }
  });
  return { harness, state, inputs, applied: () => applied, restores: () => restores };
}

test("theme radios accept auto, light, and dark and sanitize old or malformed data to auto", () => {
  createThemeHarness({});
  for (const theme of ["auto", "light", "dark"]) {
    assert.equal(sanitizeTheme(theme), theme);
  }
  assert.equal(sanitizeTheme("oled"), "auto");
  assert.equal(sanitizeTheme(null), "auto");
});

test("theme is committed only after the active profile settings write succeeds", async () => {
  const pending = deferred();
  const writes = [];
  const { harness, state, inputs, applied } = createThemeHarness({
    write: async (profile) => {
      writes.push(profile);
      return pending.promise;
    }
  });

  const save = harness.policy.setTheme("dark");
  await Promise.resolve();
  // Live UI is updated immediately for responsiveness, but the active profile
  // record does not reflect the change until its storage write resolves.
  assert.equal(state.settings.theme, "dark");
  assert.equal(state.activeProfile.settings.theme, "auto");
  assert.equal(inputs.every((input) => !input.disabled), true);
  assert.equal(applied(), 1);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].settings.theme, "dark");

  pending.resolve();
  await save;
  assert.equal(state.activeProfile.settings.theme, "dark");
  assert.equal(inputs.find((input) => input.value === "dark").checked, true);
  assert.equal(inputs.every((input) => !input.disabled), true);
});

test("a failed theme write restores the committed selection", async () => {
  const failure = new Error("storage unavailable");
  const { harness, state, inputs, applied, restores } = createThemeHarness({
    write: async () => {
      throw failure;
    }
  });
  inputs.find((input) => input.value === "light").checked = true;
  inputs.find((input) => input.value === "auto").checked = false;
  state.activeProfile.settings = { theme: "auto" };

  await assert.rejects(harness.policy.setTheme("light"), failure);
  assert.equal(state.settings.theme, "auto");
  assert.equal(state.activeProfile.settings.theme, "auto");
  assert.equal(inputs.find((input) => input.value === "auto").checked, true);
  assert.equal(inputs.find((input) => input.value === "light").checked, false);
  assert.equal(inputs.every((input) => !input.disabled), true);
  assert.equal(applied(), 1);
  assert.equal(restores(), 1);
});

test("a no-op theme commit keeps the radios in sync without a storage write", async () => {
  const writes = [];
  const { harness, state, inputs, applied } = createThemeHarness({
    write: async () => {
      writes.push("write");
    }
  });
  state.settings.theme = "light";
  state.activeProfile.settings = { theme: "light" };
  inputs.find((input) => input.value === "auto").checked = true;
  inputs.find((input) => input.value === "light").checked = false;

  await harness.policy.setTheme("light");
  assert.deepEqual(writes, []);
  assert.equal(inputs.find((input) => input.value === "light").checked, true);
  assert.equal(applied(), 0);
});

test("theme lives inside each profile's settings, not the configuration root", () => {
  // The export no longer emits a top-level theme, and configuration import no
  // longer reads one into a global. A valid v2 top-level theme is still honored
  // as a per-profile fallback during import sanitation.
  assert.doesNotMatch(appSource, /theme: state\.theme/);
  assert.doesNotMatch(appSource, /\[THEME_KEY\]: config\.theme/);
  assert.doesNotMatch(appSource, /\[LEGACY_GLOBAL_THEME_KEY\]: config\.theme/);
  assert.match(appSource, /importedRootTheme/);
  assert.match(appSource, /sanitizeTheme\(payload\.theme\)/);
});

test("auto-hide control bar now lives at the configuration root, not per-profile settings", () => {
  assert.match(appSource, /autoHideControlBar: state\.autoHideControlBar,/);
  assert.match(appSource, /\[AUTO_HIDE_CONTROL_BAR_KEY\]: config\.autoHideControlBar/);
  assert.match(appSource, /AUTO_HIDE_CONTROL_BAR_KEY = "liaAutoHideControlBar:v1"/);
  assert.doesNotMatch(appSource, /state\.settings\.autoHideControlBar/);
});

test("label colors resolve against the effective theme, not the raw OS scheme", () => {
  assert.match(appSource, /prefersDark: effectiveThemeIsDark\(\)/);
  assert.doesNotMatch(appSource, /prefersDark: preferredColorScheme\?\.matches === true/);
});

test("external auto-hide storage changes are applied to live state", () => {
  assert.match(appSource, /if \(changes\[AUTO_HIDE_CONTROL_BAR_KEY\]\)/);
  assert.match(
    appSource,
    /state\.autoHideControlBar = sanitizeAutoHideControlBar\(\s+changes\[AUTO_HIDE_CONTROL_BAR_KEY\]\.newValue/
  );
});

test("startup ignores pre-public theme and profile storage keys", () => {
  assert.doesNotMatch(appSource, /liaTheme:v1|liaProfilesList:v1|liaProfilesIndex:v2/);
  assert.doesNotMatch(appSource, /migrateLegacyGlobalThemeIntoProfiles/);
  assert.doesNotMatch(appSource, /seedGlobalAutoHideControlBarFromLegacyProfile/);
});

test("effectiveThemeIsDark honors an explicit theme over the OS scheme", () => {
  assert.equal(resolveEffectiveTheme("dark", false), "dark");
  assert.equal(resolveEffectiveTheme("light", true), "light");
  assert.equal(resolveEffectiveTheme("auto", true), "dark");
  assert.equal(resolveEffectiveTheme("auto", false), "light");
});
