const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const { measureNavigation, resetGeneratedCaches, REQUIRED_STARTUP_MARKS } = require("./perf/startup-benchmark.cjs");

function navigationFixture({ measurement, waitError, setupError, pageError, detachError } = {}) {
  const events = [];
  const handlers = {};
  const result = measurement || {
    startupMarks: Object.fromEntries(REQUIRED_STARTUP_MARKS.map((name, index) => [name, index])),
    onboardingVisible: false
  };
  let initScript;
  const page = {
    on: (event, handler) => { handlers[event] = handler; },
    async addInitScript(callback) { initScript = callback; },
    async goto() {
      events.push("navigate");
      if (pageError) handlers.pageerror(new Error(pageError));
    },
    locator: () => ({ async waitFor() { if (waitError) throw waitError; } }),
    async evaluate() { events.push("snapshot"); return result; },
    async close() { events.push("close"); }
  };
  const session = {
    async send(method, params) {
      events.push([method, params.rate]);
      if (setupError) throw setupError;
    },
    async detach() { events.push("detach"); if (detachError) throw detachError; }
  };
  const context = { async newPage() { return page; }, async newCDPSession() { return session; } };
  return { context, events, result, getInitScript: () => initScript };
}

test("benchmark reports missing startup marks when completion times out", async () => {
  const timeout = new Error("Generic Playwright timeout");
  const fixture = navigationFixture({
    measurement: { startupMarks: { "lia:script-start": 1 } },
    waitError: timeout,
    pageError: "Initialization failed"
  });
  await assert.rejects(measureNavigation(fixture.context, "fixture", { cpuThrottle: 1 }), (error) => {
    assert.match(error.message, /^Missing startup marks: lia:init-start/);
    assert.match(error.message, /lia:atomic-view-committed/);
    assert.match(error.message, /Initialization failed/);
    assert.equal(error.cause, timeout);
    return true;
  });
  assert.equal(fixture.events.at(-1), "close");
});

test("benchmark identifies absent scripts without assuming its observer exists", async () => {
  const fixture = navigationFixture({ measurement: {}, waitError: new Error("Timeout") });
  await assert.rejects(measureNavigation(fixture.context, "fixture", { cpuThrottle: 1 }), /Missing startup marks: lia:script-start/);
  assert.equal(fixture.events.at(-1), "close");
});

test("benchmark distinguishes a stalled observation from missing startup marks", async () => {
  const fixture = navigationFixture({ waitError: new Error("Timeout") });
  await assert.rejects(measureNavigation(fixture.context, "fixture", { cpuThrottle: 1 }), /Startup observation did not complete after the atomic view commit/);
});

test("benchmark reports observer failures even when all startup marks exist", async () => {
  const fixture = navigationFixture();
  fixture.result.observationError = "state is not defined";
  await assert.rejects(measureNavigation(fixture.context, "fixture", { cpuThrottle: 1 }), /state is not defined/);
});

test("benchmark keeps CPU throttling attached through the measurement and cleans up afterward", async () => {
  const fixture = navigationFixture();
  assert.equal(await measureNavigation(fixture.context, "fixture", { cpuThrottle: 3 }), fixture.result);
  assert.deepEqual(fixture.events, [
    ["Emulation.setCPUThrottlingRate", 3], "navigate", "snapshot", "detach", "close"
  ]);
});

test("benchmark cleans up CDP sessions and pages when throttle setup fails", async () => {
  const setupError = new Error("Throttle setup failed");
  const fixture = navigationFixture({ setupError });
  await assert.rejects(measureNavigation(fixture.context, "fixture", { cpuThrottle: 3 }), (error) => error === setupError);
  assert.deepEqual(fixture.events, [["Emulation.setCPUThrottlingRate", 3], "detach", "close"]);
});

test("benchmark preserves the measurement failure when its target already detached", async () => {
  const fixture = navigationFixture({
    measurement: {}, waitError: new Error("Timeout"), detachError: new Error("Target closed")
  });
  await assert.rejects(measureNavigation(fixture.context, "fixture", { cpuThrottle: 3 }), /Missing startup marks/);
  assert.deepEqual(fixture.events.slice(-2), ["detach", "close"]);
});

test("benchmark still closes its page if explicit session cleanup fails", async () => {
  const fixture = navigationFixture({ detachError: new Error("Detach failed") });
  await assert.rejects(measureNavigation(fixture.context, "fixture", { cpuThrottle: 3 }), /Detach failed/);
  assert.equal(fixture.events.at(-1), "close");
});

test("in-page benchmark observer exposes snapshot failures without waiting for its timeout", async () => {
  const fixture = navigationFixture();
  await measureNavigation(fixture.context, "fixture", { cpuThrottle: 1 });
  let markObserver;
  const document = {
    documentElement: { dataset: {} },
    querySelectorAll: () => []
  };
  const sandbox = vm.createContext({
    document,
    performance: { now: () => 5 },
    requestAnimationFrame: (callback) => callback(),
    PerformanceObserver: class {
      static supportedEntryTypes = [];
      constructor(callback) { markObserver = callback; }
      observe() {}
    }
  });
  vm.runInContext(`(${fixture.getInitScript()})({ postStartupMs: 500 })`, sandbox);
  markObserver({ getEntries: () => [{ name: "lia:atomic-view-committed", startTime: 4 }] });
  assert.match(sandbox.__liaPerfMeasurement.observationError, /state is not defined/);
  assert.equal(document.documentElement.dataset.liaPerfComplete, "true");
});

test("cold reset removes generated caches without deleting original image bytes", async () => {
  let reset;
  let argumentsForReset;
  await resetGeneratedCaches({
    async evaluate(callback, args) { reset = callback; argumentsForReset = args; }
  });
  const { keys } = argumentsForReset;
  const originals = ["https://example.invalid/icon.png", "https://example.invalid/background.jpg"];
  const entries = new Map([
    [keys.iconCacheName, new Set([originals[0], `${keys.iconAtlasUrlPrefix}v1/atlas`])],
    [keys.backgroundCacheName, new Set([originals[1], `${keys.backgroundDerivativeUrlPrefix}v1/copy`])]
  ]);
  const writes = [];
  const sandbox = vm.createContext({
    caches: {
      async open(name) {
        const urls = entries.get(name);
        assert.ok(urls, `Unexpected cache ${name}`);
        return {
          async keys() { return [...urls].map((url) => ({ url })); },
          async delete(request) { return urls.delete(request.url); }
        };
      }
    },
    chrome: { storage: { local: { async set(value) { writes.push(value); } } } },
    args: { ...argumentsForReset, coldAtlas: true, missingDerivative: true }
  });
  await vm.runInContext(`(${reset})(args)`, sandbox);
  assert.deepEqual([...entries.get(keys.iconCacheName)], [originals[0]]);
  assert.deepEqual([...entries.get(keys.backgroundCacheName)], [originals[1]]);
  assert.equal(writes.length, 1);
  assert.deepEqual(Object.keys(writes[0]), [keys.backgroundDerivativeMetadataKey]);
  assert.equal(Object.keys(writes[0][keys.backgroundDerivativeMetadataKey]).length, 0);
});
