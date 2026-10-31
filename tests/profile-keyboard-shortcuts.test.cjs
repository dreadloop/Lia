const test = require("node:test");
const assert = require("node:assert/strict");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");

function keyboardEvent(overrides = {}) {
  return {
    code: "Digit2",
    altKey: true,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    defaultPrevented: false,
    repeat: false,
    isComposing: false,
    target: { closest: () => null },
    getModifierState: () => false,
    ...overrides
  };
}

function createRoutingHarness() {
  return loadFunctions([
    "isEditableKeyboardTarget",
    "profileIdForKeyboardShortcut"
  ]);
}

test("Option or Alt plus a physical number key selects the matching profile position", () => {
  const { policy } = createRoutingHarness();
  const profiles = Array.from({ length: 5 }, (_, index) => ({ id: `profile-${index + 1}` }));

  for (let position = 1; position <= 5; position += 1) {
    assert.equal(
      policy.profileIdForKeyboardShortcut(
        keyboardEvent({ code: `Digit${position}` }),
        profiles
      ),
      `profile-${position}`
    );
  }
  assert.equal(
    policy.profileIdForKeyboardShortcut(keyboardEvent({ code: "Digit5" }), profiles.slice(0, 4)),
    null
  );
  assert.equal(
    policy.profileIdForKeyboardShortcut(keyboardEvent({ code: "Numpad2" }), profiles),
    null
  );
});

test("profile shortcuts reject modified, repeated, composing, and editable input", () => {
  const { policy } = createRoutingHarness();
  const profiles = [{ id: "profile-1" }, { id: "profile-2" }];
  const ignored = [
    { altKey: false },
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { defaultPrevented: true },
    { repeat: true },
    { isComposing: true },
    { getModifierState: (modifier) => modifier === "AltGraph" },
    { target: { closest: () => ({ tagName: "INPUT" }) } }
  ];

  for (const overrides of ignored) {
    assert.equal(
      policy.profileIdForKeyboardShortcut(keyboardEvent(overrides), profiles),
      null
    );
  }
});

const shortcutToggleFunctions = [
  "setProfileKeyboardShortcutsEnabled",
  "syncProfileKeyboardShortcutsAvailability"
];

function rowStub() {
  const classes = new Set();
  return {
    classes,
    classList: { toggle: (name, force) => (force ? classes.add(name) : classes.delete(name)) }
  };
}

test("the shortcut toggle is unavailable while profiles are off and keeps its value", () => {
  const toggle = { checked: true, disabled: false };
  const row = rowStub();
  const state = { profileKeyboardShortcutsEnabled: true, profilesEnabled: false };
  const harness = loadFunctions(shortcutToggleFunctions, {
    state,
    profileKeyboardShortcutsToggle: toggle,
    profileKeyboardShortcutsRow: row
  });

  harness.policy.syncProfileKeyboardShortcutsAvailability();
  assert.equal(toggle.disabled, true);
  assert.equal(toggle.checked, true);
  assert.equal(row.classes.has("is-unavailable"), true);

  state.profilesEnabled = true;
  harness.policy.syncProfileKeyboardShortcutsAvailability();
  assert.equal(toggle.disabled, false);
  assert.equal(row.classes.has("is-unavailable"), false);
});

test("the global shortcut toggle commits only after storage succeeds and restores on failure", async () => {
  let resolveWrite;
  const pendingWrite = new Promise((resolve) => {
    resolveWrite = resolve;
  });
  const toggle = { checked: true, disabled: false };
  const state = { profileKeyboardShortcutsEnabled: false, profilesEnabled: true };
  const writes = [];
  const harness = loadFunctions(shortcutToggleFunctions, {
    PROFILE_KEYBOARD_SHORTCUTS_KEY: "liaProfileKeyboardShortcuts:v1",
    state,
    profileKeyboardShortcutsToggle: toggle,
    profileKeyboardShortcutsRow: rowStub(),
    storageSet: (key, value) => {
      writes.push([key, value]);
      return pendingWrite;
    }
  });

  const save = harness.policy.setProfileKeyboardShortcutsEnabled(true);
  await Promise.resolve();
  assert.equal(state.profileKeyboardShortcutsEnabled, false);
  assert.equal(toggle.disabled, true);
  assert.deepEqual(writes, [["liaProfileKeyboardShortcuts:v1", true]]);

  resolveWrite();
  await save;
  assert.equal(state.profileKeyboardShortcutsEnabled, true);
  assert.equal(toggle.checked, true);
  assert.equal(toggle.disabled, false);

  const failure = new Error("storage unavailable");
  const failedToggle = { checked: false, disabled: false };
  const failedState = { profileKeyboardShortcutsEnabled: true, profilesEnabled: true };
  const failedHarness = loadFunctions(shortcutToggleFunctions, {
    PROFILE_KEYBOARD_SHORTCUTS_KEY: "liaProfileKeyboardShortcuts:v1",
    state: failedState,
    profileKeyboardShortcutsToggle: failedToggle,
    profileKeyboardShortcutsRow: rowStub(),
    storageSet: async () => {
      throw failure;
    }
  });

  await assert.rejects(
    failedHarness.policy.setProfileKeyboardShortcutsEnabled(false),
    failure
  );
  assert.equal(failedState.profileKeyboardShortcutsEnabled, true);
  assert.equal(failedToggle.checked, true);
  assert.equal(failedToggle.disabled, false);
});

test("full configuration transfer includes the global profile shortcut preference", () => {
  assert.match(
    appSource,
    /profileKeyboardShortcutsEnabled: state\.profileKeyboardShortcutsEnabled/
  );
  assert.match(
    appSource,
    /\[PROFILE_KEYBOARD_SHORTCUTS_KEY\]: config\.profileKeyboardShortcutsEnabled/
  );
  assert.match(
    appSource,
    /profileKeyboardShortcutsEnabled: payload\.profileKeyboardShortcutsEnabled !== false/
  );
});

function createHandlerHarness(stateOverrides = {}) {
  const calls = { switched: [], prevented: 0 };
  const state = {
    profilesEnabled: true,
    profileKeyboardShortcutsEnabled: true,
    profiles: [{ id: "profile-1" }, { id: "profile-2" }],
    activeProfileId: "profile-1",
    dragging: false,
    searchDragging: false,
    notesDragging: false,
    ...stateOverrides
  };
  const harness = loadFunctions([
    "isEditableKeyboardTarget",
    "profileIdForKeyboardShortcut",
    "handleProfileKeyboardShortcut"
  ], {
    state,
    document: { querySelector: () => null },
    switchProfile: async (profileId) => { calls.switched.push(profileId); return true; },
    reportStorageChangeError: () => {}
  });
  const press = () => harness.policy.handleProfileKeyboardShortcut(
    keyboardEvent({ preventDefault: () => { calls.prevented += 1; } })
  );
  return { calls, state, press };
}

test("Alt plus a number switches profiles only while profiles are on", () => {
  const on = createHandlerHarness();
  on.press();
  assert.deepEqual(on.calls.switched, ["profile-2"]);
  assert.equal(on.calls.prevented, 1);

  // Option plus a digit types a character on macOS, so the key must stay unclaimed.
  const off = createHandlerHarness({ profilesEnabled: false });
  off.press();
  assert.deepEqual(off.calls.switched, []);
  assert.equal(off.calls.prevented, 0);
});

for (const kind of ["dragging", "searchDragging", "notesDragging"]) {
  test(`profile hotkeys stay inactive during ${kind}`, () => {
    const state = { profileKeyboardShortcutsEnabled: true, [kind]: {} };
    const { policy } = loadFunctions(["handleProfileKeyboardShortcut"], {
      state, document: { querySelector: () => null },
      profileIdForKeyboardShortcut: () => assert.fail("An active drag must block profile switching")
    });
    policy.handleProfileKeyboardShortcut({});
  });
}
