const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

test("native Escape dismisses widget settings only when a save is not in progress", () => {
  const { policy } = loadFunctions(["preventConfigDialogCloseWhileSaving"]);
  for (const saving of ["true", "false", undefined]) {
    let prevented = false;
    policy.preventConfigDialogCloseWhileSaving({
      currentTarget: { querySelector: () => ({ dataset: { saving } }) },
      preventDefault: () => { prevented = true; }
    });
    assert.equal(prevented, saving === "true");
  }
});

test("dialog dismissal requires both press and click outside its bounds", () => {
  const listeners = {};
  const modal = {
    addEventListener: (name, handler) => { listeners[name] = handler; },
    getBoundingClientRect: () => ({ left: 100, right: 400, top: 100, bottom: 300 })
  };
  let closes = 0;
  const { policy } = loadFunctions(["bindDialogBackdropDismiss"]);
  policy.bindDialogBackdropDismiss(modal, () => closes++);
  const inside = { target: modal, clientX: 250, clientY: 290 };
  const outside = { target: modal, clientX: 50, clientY: 200 };
  for (const [down, click] of [
    [inside, inside], [inside, outside], [outside, inside],
    [{ target: {}, clientX: 200, clientY: 200 }, outside],
    [{ target: modal, clientX: 100, clientY: 300 }, outside]
  ]) {
    listeners.mousedown(down);
    listeners.click(click);
    assert.equal(closes, 0);
  }
  for (const [clientX, clientY] of [[99, 200], [401, 200], [250, 99], [250, 301]]) {
    const event = { target: modal, clientX, clientY };
    listeners.mousedown(event);
    listeners.click(event);
  }
  assert.equal(closes, 4);
  listeners.click(outside);
  assert.equal(closes, 4);
});
