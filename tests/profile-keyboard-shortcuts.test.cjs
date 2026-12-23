const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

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

function createHandlerHarness(stateOverrides = {}) {
  const calls = { switched: [], prevented: 0 };
  const state = {
    profilesEnabled: true,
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
    "handleProfileKeyboardShortcut",
    "profileRowHeld"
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

for (const kind of ["dragging", "searchDragging", "notesDragging", "profileDragging"]) {
  test(`profile hotkeys stay inactive during ${kind}`, () => {
    const state = { profilesEnabled: true, [kind]: { lifted: true } };
    const { policy } = loadFunctions(["handleProfileKeyboardShortcut", "profileRowHeld"], {
      state, document: { querySelector: () => null },
      profileIdForKeyboardShortcut: () => assert.fail("An active drag must block profile switching")
    });
    policy.handleProfileKeyboardShortcut({});
  });
}
