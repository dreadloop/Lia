const test = require("node:test");
const assert = require("node:assert/strict");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");
const { sanitizeTheme, resolveEffectiveTheme } = require("../theme-policy.js");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createThemeHarness(write) {
  const state = { theme: "auto" };
  const inputs = ["auto", "light", "dark"].map((value) => ({
    value,
    checked: value === "auto",
    disabled: false
  }));
  let applied = 0;
  const harness = loadFunctions(["syncThemeToUI", "setTheme"], {
    sanitizeTheme,
    THEME_KEY: "liaTheme:v1",
    state,
    themeInputs: inputs,
    storageSet: write,
    applyTheme: () => {
      applied += 1;
      for (const input of inputs) input.checked = input.value === state.theme;
    }
  });
  return { harness, state, inputs, applied: () => applied };
}

test("theme radios accept auto, light, and dark and sanitize old or malformed data to auto", () => {
  createThemeHarness(async () => {});
  for (const theme of ["auto", "light", "dark"]) {
    assert.equal(sanitizeTheme(theme), theme);
  }
  assert.equal(sanitizeTheme("oled"), "auto");
  assert.equal(sanitizeTheme(null), "auto");
});

test("theme is committed only after its global storage write succeeds", async () => {
  const pending = deferred();
  const writes = [];
  const { harness, state, inputs, applied } = createThemeHarness((key, value) => {
    writes.push([key, value]);
    return pending.promise;
  });

  const save = harness.policy.setTheme("dark");
  await Promise.resolve();
  assert.equal(state.theme, "auto");
  assert.equal(inputs.every((input) => input.disabled), true);
  assert.deepEqual(writes, [["liaTheme:v1", "dark"]]);

  pending.resolve();
  await save;
  assert.equal(state.theme, "dark");
  assert.equal(inputs.find((input) => input.value === "dark").checked, true);
  assert.equal(inputs.every((input) => !input.disabled), true);
  assert.equal(applied(), 1);
});

test("a failed theme write restores the committed selection", async () => {
  const failure = new Error("storage unavailable");
  const { harness, state, inputs, applied } = createThemeHarness(async () => {
    throw failure;
  });
  inputs.find((input) => input.value === "light").checked = true;
  inputs.find((input) => input.value === "auto").checked = false;

  await assert.rejects(harness.policy.setTheme("light"), failure);
  assert.equal(state.theme, "auto");
  assert.equal(inputs.find((input) => input.value === "auto").checked, true);
  assert.equal(inputs.find((input) => input.value === "light").checked, false);
  assert.equal(inputs.every((input) => !input.disabled), true);
  assert.equal(applied(), 0);
});

test("a no-op theme commit keeps the radios in sync without a storage write", async () => {
  const writes = [];
  const { harness, state, inputs, applied } = createThemeHarness((key, value) => {
    writes.push([key, value]);
    return Promise.resolve();
  });
  state.theme = "light";
  inputs.find((input) => input.value === "auto").checked = true;
  inputs.find((input) => input.value === "light").checked = false;

  await harness.policy.setTheme("light");
  assert.deepEqual(writes, []);
  assert.equal(inputs.find((input) => input.value === "light").checked, true);
  assert.equal(applied(), 0);
});

test("full configuration transfer includes the global theme", () => {
  assert.match(appSource, /theme: state\.theme/);
  assert.match(appSource, /\[THEME_KEY\]: config\.theme/);
  assert.match(appSource, /theme: sanitizeTheme\(payload\.theme\)/);
});

test("label colors resolve against the effective theme, not the raw OS scheme", () => {
  assert.match(appSource, /prefersDark: effectiveThemeIsDark\(\)/);
  assert.doesNotMatch(appSource, /prefersDark: preferredColorScheme\?\.matches === true/);
});

test("external theme storage changes are applied to live state", () => {
  assert.match(appSource, /if \(changes\[THEME_KEY\]\)/);
  assert.match(appSource, /state\.theme = sanitizeTheme\(changes\[THEME_KEY\]\.newValue\);/);
});

test("effectiveThemeIsDark honors an explicit theme over the OS scheme", () => {
  assert.equal(resolveEffectiveTheme("dark", false), "dark");
  assert.equal(resolveEffectiveTheme("light", true), "light");
  assert.equal(resolveEffectiveTheme("auto", true), "dark");
  assert.equal(resolveEffectiveTheme("auto", false), "light");
});