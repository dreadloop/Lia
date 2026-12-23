const test = require("node:test");
const assert = require("node:assert/strict");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");

const CONTROL_BAR_POSITIONS = new Set(["top", "right", "bottom", "left"]);
const DEFAULT_CONTROL_BAR_POSITION = "right";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createPositionHarness(write) {
  const state = { controlBarPosition: "right" };
  const inputs = ["top", "right", "bottom", "left"].map((value) => ({
    value,
    checked: value === "right",
    disabled: false
  }));
  let applied = 0;
  const harness = loadFunctions([
    "sanitizeControlBarPosition",
    "syncControlBarPositionToUI",
    "setControlBarPosition",
    "withControlsDisabled", "focusKeeper"
  ], {
    document: { activeElement: null, body: {} },
    CONTROL_BAR_POSITIONS,
    DEFAULT_CONTROL_BAR_POSITION,
    CONTROL_BAR_POSITION_KEY: "liaControlBarPosition:v1",
    state,
    controlBarPositionInputs: inputs,
    storageSet: write,
    applyControlBarPosition: () => {
      applied += 1;
      for (const input of inputs) input.checked = input.value === state.controlBarPosition;
    }
  });
  return { harness, state, inputs, applied: () => applied };
}

test("control bar positions accept four edges and sanitize old or malformed data to right", () => {
  const { harness } = createPositionHarness(async () => {});
  for (const position of CONTROL_BAR_POSITIONS) {
    assert.equal(harness.policy.sanitizeControlBarPosition(position), position);
  }
  assert.equal(harness.policy.sanitizeControlBarPosition("top-left"), "right");
  assert.equal(harness.policy.sanitizeControlBarPosition(null), "right");
});

test("control bar position is committed only after its global storage write succeeds", async () => {
  const pending = deferred();
  const writes = [];
  const { harness, state, inputs, applied } = createPositionHarness((key, value) => {
    writes.push([key, value]);
    return pending.promise;
  });

  const save = harness.policy.setControlBarPosition("bottom");
  await Promise.resolve();
  assert.equal(state.controlBarPosition, "right");
  assert.equal(inputs.every((input) => input.disabled), true);
  assert.deepEqual(writes, [["liaControlBarPosition:v1", "bottom"]]);

  pending.resolve();
  await save;
  assert.equal(state.controlBarPosition, "bottom");
  assert.equal(inputs.find((input) => input.value === "bottom").checked, true);
  assert.equal(inputs.every((input) => !input.disabled), true);
  assert.equal(applied(), 1);
});

test("a failed control bar position write restores the committed selection", async () => {
  const failure = new Error("storage unavailable");
  const { harness, state, inputs, applied } = createPositionHarness(async () => {
    throw failure;
  });
  inputs.find((input) => input.value === "left").checked = true;
  inputs.find((input) => input.value === "right").checked = false;

  await assert.rejects(harness.policy.setControlBarPosition("left"), failure);
  assert.equal(state.controlBarPosition, "right");
  assert.equal(inputs.find((input) => input.value === "right").checked, true);
  assert.equal(inputs.find((input) => input.value === "left").checked, false);
  assert.equal(inputs.every((input) => !input.disabled), true);
  assert.equal(applied(), 0);
});

test("full configuration transfer includes the global control bar position", () => {
  assert.match(appSource, /controlBarPosition: state\.controlBarPosition/);
  assert.match(
    appSource,
    /\[CONTROL_BAR_POSITION_KEY\]: config\.controlBarPosition/
  );
  assert.match(
    appSource,
    /controlBarPosition: sanitizeControlBarPosition\(payload\.controlBarPosition\)/
  );
});

function createAutoHideHarness(write) {
  const state = { autoHideControlBar: false };
  const toggle = { checked: false, disabled: false };
  const appliedValues = [];
  const harness = loadFunctions([
    "sanitizeAutoHideControlBar",
    "syncAutoHideControlBarToUI",
    "setAutoHideControlBarEnabled",
    "withControlsDisabled", "focusKeeper"
  ], {
    document: { activeElement: null, body: {} },
    AUTO_HIDE_CONTROL_BAR_KEY: "liaAutoHideControlBar:v1",
    state,
    autoHideControlBarToggle: toggle,
    storageSet: write,
    applyControlBarAutoHide: () => {
      appliedValues.push(state.autoHideControlBar);
    }
  });
  return { harness, state, toggle, appliedValues };
}

test("auto-hide previews its value optimistically and commits only after the global write succeeds", async () => {
  const pending = deferred();
  const writes = [];
  const { harness, state, toggle, appliedValues } = createAutoHideHarness((key, value) => {
    writes.push([key, value]);
    return pending.promise;
  });

  const save = harness.policy.setAutoHideControlBarEnabled(true);
  await Promise.resolve();
  // Live state previews the pending value while the write is in flight.
  assert.equal(state.autoHideControlBar, true);
  assert.equal(toggle.disabled, true);
  assert.deepEqual(writes, [["liaAutoHideControlBar:v1", true]]);
  assert.deepEqual(appliedValues, [true]);

  pending.resolve();
  await save;
  assert.equal(state.autoHideControlBar, true);
  assert.equal(toggle.disabled, false);
});

test("a failed auto-hide write rolls the preview back to the committed value", async () => {
  const failure = new Error("storage unavailable");
  const { harness, state, toggle, appliedValues } = createAutoHideHarness(async () => {
    throw failure;
  });
  state.autoHideControlBar = true;
  toggle.checked = true;

  await assert.rejects(harness.policy.setAutoHideControlBarEnabled(false), failure);
  assert.equal(state.autoHideControlBar, true);
  assert.equal(toggle.checked, true);
  assert.equal(toggle.disabled, false);
  // The optimistic preview is applied, then rolled back to the committed value.
  assert.deepEqual(appliedValues, [false, true]);
});

test("a global control-bar position change also repositions the open Widgets menu", () => {
  let positions = 0;
  const bar = { dataset: {} };
  const { policy } = loadFunctions(["applyControlBarPosition"], {
    state: { controlBarPosition: "bottom" }, controlBar: bar,
    settingsMenu: { hidden: true }, profilesMenu: { hidden: true }, widgetsMenu: { hidden: false },
    syncControlBarPositionToUI() {}, positionOpenControlFlyouts: () => positions++
  });
  policy.applyControlBarPosition();
  assert.equal(bar.dataset.position, "bottom");
  assert.equal(positions, 1);
});
