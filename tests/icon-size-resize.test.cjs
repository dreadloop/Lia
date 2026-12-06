const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

function createHarness() {
  const classes = new Set();
  const frames = new Map();
  const cancelledFrames = [];
  let nextFrame = 1;
  const state = { positionTransitionFrame: 0 };
  const harness = loadFunctions(["suppressPositionTransitionsUntilPaint"], {
    state,
    grid: {
      classList: {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name)
      }
    },
    requestAnimationFrame: (callback) => {
      const id = nextFrame;
      nextFrame += 1;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame: (id) => {
      cancelledFrames.push(id);
      frames.delete(id);
    }
  });

  const runFrame = (id) => {
    const callback = frames.get(id);
    assert.ok(callback, `Expected animation frame ${id}`);
    frames.delete(id);
    callback();
  };

  return { harness, state, classes, frames, cancelledFrames, runFrame };
}

test("live icon resizing suppresses position transitions through the next paint", () => {
  const { harness, state, classes, runFrame } = createHarness();

  harness.policy.suppressPositionTransitionsUntilPaint();
  assert.equal(classes.has("is-repositioning"), true);
  assert.equal(state.positionTransitionFrame, 1);

  runFrame(1);
  assert.equal(classes.has("is-repositioning"), true);
  assert.equal(state.positionTransitionFrame, 2);

  runFrame(2);
  assert.equal(classes.has("is-repositioning"), false);
  assert.equal(state.positionTransitionFrame, 0);
});

test("repeated slider input keeps transitions suppressed until the latest update paints", () => {
  const { harness, state, classes, frames, cancelledFrames, runFrame } = createHarness();

  harness.policy.suppressPositionTransitionsUntilPaint();
  harness.policy.suppressPositionTransitionsUntilPaint();

  assert.deepEqual(cancelledFrames, [1]);
  assert.equal(classes.has("is-repositioning"), true);
  assert.equal(state.positionTransitionFrame, 2);
  assert.deepEqual([...frames.keys()], [2]);

  runFrame(2);
  runFrame(3);
  assert.equal(classes.has("is-repositioning"), false);
});

test("the icon-size input enables the scoped transition suppression", () => {
  const inputHandler = appSource.slice(
    appSource.indexOf('iconSizeSlider.addEventListener("input"'),
    appSource.indexOf('iconSizeSlider.addEventListener("change"')
  );
  assert.ok(inputHandler.includes("suppressPositionTransitionsUntilPaint();"));
  assert.ok(
    inputHandler.indexOf("suppressPositionTransitionsUntilPaint();")
      < inputHandler.indexOf("applyIconSize();")
  );
  assert.match(
    stylesSource,
    /\.grid\.is-repositioning \.tile\s*\{[^}]*transition:\s*box-shadow 140ms ease,\s*opacity 140ms ease;/s
  );
  assert.match(
    stylesSource,
    /\.grid\.is-repositioning \.search-widget\s*\{\s*transition: opacity 140ms ease;\s*\}/
  );
});
