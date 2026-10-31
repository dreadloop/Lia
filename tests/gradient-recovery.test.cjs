const test = require("node:test");
const assert = require("node:assert/strict");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");
const { createGradientRenderer } = require("../gradient-renderer.js");

function createHarness({
  visibility = "visible", lost = true, bgType = "default", switches = 0, rendererCreates = true
} = {}) {
  const log = [];
  const oldCanvas = {
    id: "gradientCanvas", className: "gradient-canvas",
    replaceWith(next) { log.push(["replace", next]); }
  };
  const oldRenderer = { isContextLost: () => lost, release: () => log.push("release-old") };
  const newRenderer = { isContextLost: () => false, release() {} };
  const context = {
    document: { visibilityState: visibility, createElement: () => ({}) },
    pendingProfileSwitches: new Set(Array.from({ length: switches }, (_, index) => index)),
    state: { settings: { bgType } },
    gradientCanvas: oldCanvas,
    gradientRenderer: oldRenderer,
    createGradientRenderer: (canvas, onChange) => {
      log.push(["create", canvas.id, canvas.className, onChange === context.drawGradientBackground]);
      return rendererCreates ? newRenderer : null;
    },
    drawGradientBackground: () => log.push("draw")
  };
  const harness = loadFunctions(["recoverGradientCanvas"], context);
  return { harness, log, oldCanvas, oldRenderer, newRenderer };
}

test("a lost context is replaced with a fresh canvas and redrawn", () => {
  const { harness, log, oldCanvas, newRenderer } = createHarness();
  harness.policy.recoverGradientCanvas();
  assert.deepEqual(log.map((item) => (Array.isArray(item) ? item[0] : item)), ["create", "release-old", "replace", "draw"]);
  assert.deepEqual(log[0], ["create", "gradientCanvas", "gradient-canvas", true]);
  assert.notEqual(harness.gradientCanvas, oldCanvas);
  assert.equal(log[2][1], harness.gradientCanvas);
  assert.equal(harness.gradientRenderer, newRenderer);
});

test("recovery does nothing while hidden, during a profile switch, off a gradient, or with a live context", () => {
  const cases = [
    { visibility: "hidden" },
    { switches: 1 },
    { bgType: "solid" },
    { bgType: "url" },
    { lost: false }
  ];
  for (const options of cases) {
    const { harness, log, oldCanvas, oldRenderer } = createHarness(options);
    harness.policy.recoverGradientCanvas();
    assert.deepEqual(log, [], JSON.stringify(options));
    assert.equal(harness.gradientCanvas, oldCanvas);
    assert.equal(harness.gradientRenderer, oldRenderer);
  }
});

test("recovery does nothing without a WebGL renderer", () => {
  for (const gradientRenderer of [null, false]) {
    const { harness, log } = createHarness();
    harness.gradientRenderer = gradientRenderer;
    harness.policy.recoverGradientCanvas();
    assert.deepEqual(log, []);
  }
});

test("a failed WebGL setup leaves the old canvas and the CSS fallback in place", () => {
  const { harness, log, oldCanvas, oldRenderer } = createHarness({ rendererCreates: false });
  harness.policy.recoverGradientCanvas();
  assert.deepEqual(log.map((item) => (Array.isArray(item) ? item[0] : item)), ["create"]);
  assert.equal(harness.gradientCanvas, oldCanvas);
  assert.equal(harness.gradientRenderer, oldRenderer);
});

test("recovery runs once per visibility change and only from that event", () => {
  assert.match(appSource, /document\.addEventListener\("visibilitychange", recoverGradientCanvas\);/);
  assert.equal(appSource.match(/recoverGradientCanvas\(/g).length, 1, "only the event listener and the definition call it");
});

function webglStub({ lostByBrowser = false } = {}) {
  const listeners = {};
  const gl = {
    isContextLost: () => lostByBrowser,
    createShader: () => ({}), shaderSource() {}, compileShader() {}, getShaderParameter: () => true,
    deleteShader() {}, createProgram: () => ({}), attachShader() {}, linkProgram() {},
    getProgramParameter: () => true, deleteProgram() {}, useProgram() {}, createBuffer: () => ({}),
    bindBuffer() {}, bufferData() {}, getAttribLocation: () => 0, enableVertexAttribArray() {},
    vertexAttribPointer() {}, getUniformLocation: () => ({})
  };
  const canvas = {
    getContext: () => gl,
    addEventListener: (name, handler) => { listeners[name] = handler; }
  };
  return { canvas, listeners, gl };
}

test("the renderer reports a context the browser dropped, with or without the lost event", () => {
  const dropped = webglStub({ lostByBrowser: true });
  assert.equal(createGradientRenderer(dropped.canvas).isContextLost(), true);

  const { canvas, listeners } = webglStub();
  let notifications = 0;
  const renderer = createGradientRenderer(canvas, () => { notifications += 1; });
  assert.equal(renderer.isContextLost(), false);
  listeners.webglcontextlost({ preventDefault() {} });
  assert.equal(renderer.isContextLost(), true);
  assert.equal(notifications, 1);
  listeners.webglcontextrestored();
  assert.equal(renderer.isContextLost(), false, "a natural restore still works");
  assert.equal(notifications, 2);
});
