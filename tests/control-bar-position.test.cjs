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
    "setControlBarPosition"
  ], {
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
