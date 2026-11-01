const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function createReconcileHarness({ derivativeCachedAt, cachedUrls }) {
  const state = {
    backgroundCache: {
      "https://example.com/source.png": {
        cachedAt: 1,
        byteSize: 10,
        contentType: "image/png"
      }
    },
    backgroundDerivatives: {
      "url:https://example.com/source.png": {
        cacheKey: "https://lia-background-derivatives.invalid/v1/test",
        cachedAt: derivativeCachedAt,
        byteSize: 5,
        contentType: "image/webp",
        width: 1280,
        height: 768
      }
    }
  };
  const deleted = [];
  const saves = [];
  const cache = {
    keys: async () => cachedUrls.map((url) => ({ url })),
    delete: async (request) => { deleted.push(request.url); }
  };
  const harness = loadFunctions(["reconcileBackgroundCache"], {
    state,
    Date: { now: () => 100 },
    storedBackgroundMetadataKnows: async () => false,
    getBackgroundResponseCache: async () => cache,
    scheduleBackgroundCacheSave: () => saves.push("source"),
    scheduleBackgroundDerivativeSave: () => saves.push("derivative")
  });
  return { harness, state, deleted, saves };
}

test("background reconciliation cannot delete a derivative created after its cache snapshot", async () => {
  const sourceUrl = "https://example.com/source.png";
  const { harness, state, deleted, saves } = createReconcileHarness({
    derivativeCachedAt: 101,
    cachedUrls: [sourceUrl]
  });

  await harness.policy.reconcileBackgroundCache();

  assert.ok(state.backgroundDerivatives[`url:${sourceUrl}`]);
  assert.deepEqual(deleted, []);
  assert.deepEqual(saves, []);
});

test("background reconciliation retains a derivative committed at its cache snapshot boundary", async () => {
  const sourceUrl = "https://example.com/source.png";
  const { harness, state, deleted, saves } = createReconcileHarness({
    derivativeCachedAt: 100,
    cachedUrls: [sourceUrl]
  });

  await harness.policy.reconcileBackgroundCache();

  assert.ok(state.backgroundDerivatives[`url:${sourceUrl}`]);
  assert.deepEqual(deleted, []);
  assert.deepEqual(saves, []);
});

test("background reconciliation drops genuinely missing derivative metadata", async () => {
  const sourceUrl = "https://example.com/source.png";
  const { harness, state, saves } = createReconcileHarness({
    derivativeCachedAt: 1,
    cachedUrls: [sourceUrl]
  });

  await harness.policy.reconcileBackgroundCache();

  assert.deepEqual(state.backgroundDerivatives, {});
  assert.deepEqual(saves, ["source", "derivative"]);
});

test("background derivatives count toward the shared byte ceiling and evict first within a reference tier", async () => {
  const state = {
    backgroundCache: {
      "https://example.com/source.png": { cachedAt: 2, byteSize: 8 }
    },
    backgroundDerivatives: {
      "asset:lia-asset:v1:test:8": {
        cacheKey: "https://lia-background-derivatives.invalid/v1/test",
        cachedAt: 1,
        byteSize: 5
      }
    }
  };
  const harness = loadFunctions(
    ["backgroundEntryByteSize", "enforceBackgroundCacheLimit"],
    {
      state,
      loadAllProfileRecords: async () => [],
      backgroundSourceIdentity: () => "",
      MAX_BACKGROUND_CACHE_ENTRIES: 5,
      MAX_BACKGROUND_CACHE_BYTES: 10
    }
  );

  assert.deepEqual([...await harness.policy.enforceBackgroundCacheLimit()], [
    "https://lia-background-derivatives.invalid/v1/test"
  ]);
  assert.deepEqual(state.backgroundDerivatives, {});
  assert.ok(state.backgroundCache["https://example.com/source.png"]);
});

function createDerivativeHarness({ previous = null, encode, put } = {}) {
  const identity = "asset:lia-asset:v1:synthetic:100";
  const state = {
    backgroundCache: { "https://example.invalid/original.jpg": { byteSize: 100 } },
    backgroundDerivatives: previous ? { [identity]: previous } : {}
  };
  const encodedTypes = [];
  const encodedQualities = [], warnings = [];
  const stored = new Map(previous ? [[previous.cacheKey, { type: previous.contentType }]] : []);
  const deleted = [];
  const saves = [];
  const cache = {
    async keys() { return [...stored.keys()].map(url => ({ url })); },
    async put(key, response) {
      if (put) await put(key, response);
      stored.set(key, response);
    },
    async delete(key) { deleted.push(key); stored.delete(key); }
  };
  let keyIndex = 0;
  const harness = loadFunctions(["createBackgroundDerivative", "reconcileBackgroundCache"], {
    state,
    Blob,
    Response,
    Date,
    console: { warn: (...args) => warnings.push(args) },
    BACKGROUND_UPLOAD_TYPES: new Set(["image/jpeg", "image/png", "image/webp"]),
    MAX_REMOTE_BACKGROUND_BYTES: 1000,
    document: {
      createElement: () => ({ getContext: () => ({ drawImage() {} }) })
    },
    backgroundDerivativeDimensions: () => ({ width: 1280, height: 720 }),
    backgroundDerivativeCovers: (entry) => Boolean(entry && entry.width >= 1280 && entry.height >= 720),
    canvasToBlob: async (_canvas, type, quality) => {
      encodedTypes.push(type);
      encodedQualities.push(quality);
      return encode ? encode(type, quality) : new Blob(["synthetic"], { type });
    },
    getBackgroundResponseCache: async () => cache,
    backgroundDerivativeCacheKey: () => `https://lia-background-derivatives.invalid/v1/new-${++keyIndex}`,
    enforceBackgroundCacheLimit: async () => [],
    deleteBackgroundResponses: async () => {},
    scheduleBackgroundCacheSave: () => saves.push("source"),
    scheduleBackgroundDerivativeSave: () => saves.push("derivative")
  });
  return { harness, identity, state, stored, deleted, saves, encodedTypes, encodedQualities, warnings,
    create: (options) => harness.policy.createBackgroundDerivative(
      { naturalWidth: 2560, naturalHeight: 1440 }, identity, { width: 1280, height: 720 }, options
    ) };
}

for (const type of ["image/jpeg", "image/png", "image/webp"]) {
  test(`background derivative encoding follows the original ${type} format`, async () => {
    const fixture = createDerivativeHarness();
    const result = await fixture.create({ sourceContentType: type });
    const expectedType = type === "image/jpeg" ? "image/jpeg" : "image/webp";
    assert.ok(result);
    assert.deepEqual(fixture.encodedTypes, [expectedType]);
    assert.deepEqual(fixture.encodedQualities, [type === "image/jpeg" ? 0.97 : 0.92]);
    assert.equal(result.entry.contentType, expectedType);
    assert.equal(result.blob.type, expectedType);
    assert.equal(fixture.stored.size, 1);
  });
}

test("an oversized JPEG copy lowers quality only until it fits without changing source metadata", async () => {
  const fixture = createDerivativeHarness({ encode: (type, quality) => new Blob([
    new Uint8Array(quality > 0.7 ? 2300 : 800)
  ], { type }) });
  const result = await fixture.create({ sourceContentType: "image/jpeg" });
  assert.ok(result);
  assert.equal(result.entry.byteSize, 800);
  assert.equal(result.entry.contentType, "image/jpeg");
  assert.equal(result.entry.sourceContentType, "image/jpeg");
  assert.equal(fixture.encodedQualities.length, 2);
  assert.equal(fixture.encodedQualities[0], 0.97);
  assert.ok(fixture.encodedQualities[1] < 0.7);
  assert.deepEqual(fixture.warnings, []);
  assert.deepEqual(fixture.state.backgroundCache, { "https://example.invalid/original.jpg": { byteSize: 100 } });
});

test("JPEG budget fallback is bounded and preserves the previous copy when its floor still overflows", async () => {
  const previous = legacyEntry();
  const fixture = createDerivativeHarness({ previous, encode: type => new Blob([new Uint8Array(1001)], { type }) });
  assert.equal(await fixture.create({ sourceContentType: "image/jpeg", replaceEntry: previous }), null);
  assert.equal(fixture.encodedQualities.length, 4);
  assert.equal(fixture.encodedQualities[3], 0.25);
  for (let index = 1; index < fixture.encodedQualities.length; index++) {
    assert.ok(fixture.encodedQualities[index] < fixture.encodedQualities[index - 1]);
  }
  assert.equal(fixture.warnings.length, 1);
  assert.equal(fixture.state.backgroundDerivatives[fixture.identity], previous);
  assert.equal(fixture.stored.size, 1);
  assert.deepEqual(fixture.deleted, []);
  assert.deepEqual(fixture.saves, []);
});

test("canceling an oversized encode prevents fallback work and leaves the usable copy intact", async () => {
  let current = true;
  const previous = legacyEntry();
  const fixture = createDerivativeHarness({ previous, encode: type => {
    current = false;
    return new Blob([new Uint8Array(2000)], { type });
  } });
  assert.equal(await fixture.create({ sourceContentType: "image/jpeg", replaceEntry: previous, retainIf: () => current }), null);
  assert.deepEqual(fixture.encodedQualities, [0.97]);
  assert.deepEqual(fixture.warnings, []);
  assert.equal(fixture.state.backgroundDerivatives[fixture.identity], previous);
  assert.equal(fixture.stored.size, 1);
});

test("transparent formats do not switch to JPEG when the encoded copy exceeds the budget", async () => {
  const fixture = createDerivativeHarness({ encode: type => new Blob([new Uint8Array(1001)], { type }) });
  assert.equal(await fixture.create({ sourceContentType: "image/png" }), null);
  assert.deepEqual(fixture.encodedTypes, ["image/webp"]);
  assert.deepEqual(fixture.encodedQualities, [0.92]);
  assert.equal(fixture.warnings.length, 1);
  assert.equal(fixture.stored.size, 0);
});

function legacyEntry() {
  return {
    cacheKey: "https://lia-background-derivatives.invalid/v1/legacy",
    width: 1280, height: 720, byteSize: 5, cachedAt: 1, contentType: "image/webp"
  };
}

function derivativeMetadataHarness() {
  const state = {};
  let saves = 0;
  const harness = loadFunctions([
    "loadBackgroundDerivatives", "isValidBackgroundDerivativeEntry", "backgroundDerivativeNeedsFormatUpgrade"
  ], {
    state,
    MAX_SHORTCUT_URL_LENGTH: 2048,
    BACKGROUND_DERIVATIVE_URL_PREFIX: "https://lia-background-derivatives.invalid/v1/",
    BACKGROUND_DIMENSION_LIMITS: { maxDimension: 16384 },
    MAX_REMOTE_BACKGROUND_BYTES: 10_000_000,
    BACKGROUND_UPLOAD_TYPES: new Set(["image/jpeg", "image/png", "image/webp"]),
    scheduleBackgroundDerivativeSave: () => { saves++; }
  });
  return { state, policy: harness.policy, saves: () => saves };
}

test("stored derivatives accept legacy entries and only allowlisted optional MIME provenance", () => {
  const fixture = derivativeMetadataHarness();
  const identity = "asset:lia-asset:v1:synthetic:100";
  const legacy = legacyEntry();
  assert.equal(fixture.policy.isValidBackgroundDerivativeEntry(identity, legacy), true);
  for (const sourceContentType of ["image/jpeg", "image/png", "image/webp"]) {
    assert.equal(fixture.policy.isValidBackgroundDerivativeEntry(identity, { ...legacy, sourceContentType }), true);
  }
  for (const sourceContentType of [null, undefined, 42, {}, "image/svg+xml", "x".repeat(100_000)]) {
    const stored = { ...legacy, sourceContentType };
    assert.equal(fixture.policy.isValidBackgroundDerivativeEntry(identity, stored), false);
    fixture.policy.loadBackgroundDerivatives({ [identity]: stored });
    const loaded = fixture.state.backgroundDerivatives[identity];
    assert.ok(loaded);
    assert.equal("sourceContentType" in loaded, false);
    assert.equal(loaded.cacheKey, legacy.cacheKey);
    assert.equal(stored.sourceContentType, sourceContentType, "loading must not mutate the stored input");
  }
  assert.equal(fixture.saves(), 6);
  fixture.policy.loadBackgroundDerivatives({ [identity]: legacy });
  assert.equal(fixture.saves(), 6, "legacy entries do not require rewriting");
});

test("derivative metadata validation rejects invalid keys, sizes, dimensions, and encoded formats", () => {
  const fixture = derivativeMetadataHarness();
  const identity = "asset:lia-asset:v1:synthetic:100";
  for (const patch of [
    { cacheKey: "https://example.invalid/untrusted" }, { width: 0 }, { height: 16385 },
    { width: 1.5 }, { byteSize: 0 }, { byteSize: 10_000_000 + 1 },
    { cachedAt: Infinity }, { contentType: "image/svg+xml" }
  ]) {
    const entry = { ...legacyEntry(), ...patch };
    assert.equal(fixture.policy.isValidBackgroundDerivativeEntry(identity, entry), false);
    fixture.policy.loadBackgroundDerivatives({ [identity]: entry });
    assert.equal(Object.keys(fixture.state.backgroundDerivatives).length, 0);
  }
  assert.equal(fixture.policy.isValidBackgroundDerivativeEntry("invalid:source", legacyEntry()), false);
  assert.equal(fixture.policy.isValidBackgroundDerivativeEntry("url:" + "x".repeat(2080), legacyEntry()), false);
});

test("format upgrades only inspect legacy WebP copies or replace JPEG-sourced WebP copies", () => {
  const fixture = derivativeMetadataHarness();
  for (const [entry, expected] of [
    [null, false], [legacyEntry(), true],
    [{ ...legacyEntry(), sourceContentType: "image/jpeg" }, true],
    [{ ...legacyEntry(), sourceContentType: "image/png" }, false],
    [{ ...legacyEntry(), sourceContentType: "image/webp" }, false],
    [{ ...legacyEntry(), sourceContentType: "invalid" }, true],
    [{ ...legacyEntry(), contentType: "image/jpeg" }, false],
    [{ ...legacyEntry(), contentType: "image/png" }, false]
  ]) assert.equal(fixture.policy.backgroundDerivativeNeedsFormatUpgrade(entry), expected);
});

test("replacing a covered legacy derivative publishes the new entry before deleting its old bytes", async () => {
  const previous = legacyEntry();
  const fixture = createDerivativeHarness({ previous });
  const result = await fixture.create({ sourceContentType: "image/jpeg", replaceEntry: previous });
  assert.ok(result);
  assert.equal(fixture.state.backgroundDerivatives[fixture.identity], result.entry);
  assert.equal(result.entry.contentType, "image/jpeg");
  assert.equal(fixture.stored.has(previous.cacheKey), false);
  assert.deepEqual(fixture.deleted, [previous.cacheKey]);
  assert.deepEqual(fixture.state.backgroundCache, { "https://example.invalid/original.jpg": { byteSize: 100 } });
});

test("a failed replacement cache write preserves the prior derivative and original source metadata", async () => {
  const previous = legacyEntry();
  const fixture = createDerivativeHarness({ previous, put: async () => { throw new Error("Injected quota failure"); } });
  await assert.rejects(fixture.create({ sourceContentType: "image/jpeg", replaceEntry: previous }), /quota failure/);
  assert.equal(fixture.state.backgroundDerivatives[fixture.identity], previous);
  assert.equal(fixture.stored.has(previous.cacheKey), true);
  assert.deepEqual(fixture.deleted, ["https://lia-background-derivatives.invalid/v1/new-1"]);
  assert.deepEqual(fixture.saves, []);
});

test("a canceled derivative after encoding cannot publish metadata or write cache bytes", async () => {
  let current = true;
  const previous = legacyEntry();
  const fixture = createDerivativeHarness({ previous, encode: async (type) => {
    current = false;
    return new Blob(["synthetic"], { type });
  } });
  assert.equal(await fixture.create({ sourceContentType: "image/jpeg", replaceEntry: previous, retainIf: () => current }), null);
  assert.equal(fixture.state.backgroundDerivatives[fixture.identity], previous);
  assert.equal(fixture.stored.size, 1);
  assert.deepEqual(fixture.deleted, []);
  assert.deepEqual(fixture.saves, []);
});

test("cancellation while cache.put awaits discards only the uncommitted candidate", async () => {
  let current = true;
  const previous = legacyEntry();
  const fixture = createDerivativeHarness({ previous, put: async () => { current = false; } });
  assert.equal(await fixture.create({ sourceContentType: "image/jpeg", replaceEntry: previous, retainIf: () => current }), null);
  assert.equal(fixture.state.backgroundDerivatives[fixture.identity], previous);
  assert.equal(fixture.stored.has(previous.cacheKey), true);
  assert.equal(fixture.stored.size, 1);
  assert.deepEqual(fixture.deleted, ["https://lia-background-derivatives.invalid/v1/new-1"]);
  assert.deepEqual(fixture.saves, []);
});

test("a competing derivative adopted while cache.put awaits remains authoritative", async () => {
  const previous = legacyEntry();
  const newer = { ...previous, cacheKey: "https://lia-background-derivatives.invalid/v1/newer", cachedAt: 2 };
  let fixture;
  fixture = createDerivativeHarness({ previous, put: async () => {
    fixture.state.backgroundDerivatives[fixture.identity] = newer;
  } });
  assert.equal(await fixture.create({ sourceContentType: "image/jpeg", replaceEntry: previous }), null);
  assert.equal(fixture.state.backgroundDerivatives[fixture.identity], newer);
  assert.equal(fixture.stored.has(previous.cacheKey), true);
  assert.deepEqual(fixture.deleted, ["https://lia-background-derivatives.invalid/v1/new-1"]);
  assert.deepEqual(fixture.saves, []);
});

test("reconciliation preserves bytes published by an in-flight derivative cache.put", async () => {
  const previous = legacyEntry();
  let fixture, release, started;
  const gate = new Promise(resolve => { release = resolve; });
  const entered = new Promise(resolve => { started = resolve; });
  fixture = createDerivativeHarness({ previous, put: async (key, response) => {
    // Cache implementations may expose the response before put's promise settles.
    fixture.stored.set(key, response);
    started();
    await gate;
  } });
  const pending = fixture.create({ sourceContentType: "image/jpeg", replaceEntry: previous });
  await entered;
  await fixture.harness.policy.reconcileBackgroundCache();
  assert.equal(fixture.stored.size, 2);
  assert.deepEqual(fixture.deleted, []);
  release();
  const created = await pending;
  assert.ok(created);
  assert.equal(fixture.stored.has(created.entry.cacheKey), true);
  assert.equal(fixture.state.backgroundDerivativeStagedKeys.size, 0);
});

test("an encoder that returns a different format cannot replace a usable derivative", async () => {
  const previous = legacyEntry();
  const fixture = createDerivativeHarness({ previous, encode: async () => new Blob(["wrong"], { type: "image/png" }) });
  assert.equal(await fixture.create({ sourceContentType: "image/jpeg", replaceEntry: previous }), null);
  assert.equal(fixture.state.backgroundDerivatives[fixture.identity], previous);
  assert.equal(fixture.stored.size, 1);
  assert.deepEqual(fixture.saves, []);
});

function createDerivativeSchedulerHarness({ hidden = false, idle = true } = {}) {
  const ref = "lia-asset:v1:synthetic:100";
  const identity = `asset:${ref}`;
  const state = { settings: { bgType: "upload", bgVal: ref }, backgroundDerivativeGeneration: 0 };
  const frames = new Map(), idles = new Map(), timers = new Map(), listeners = new Set();
  let sequence = 0;
  const document = {
    visibilityState: hidden ? "hidden" : "visible",
    addEventListener: (_name, fn) => listeners.add(fn),
    removeEventListener: (_name, fn) => listeners.delete(fn)
  };
  const context = {
    state, document, console: { warn() {} },
    backgroundSourceIdentity: (type, value) => type === "upload" ? `asset:${value}` : "",
    requestAnimationFrame: fn => { const id = ++sequence; frames.set(id, fn); return id; },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: fn => { const id = ++sequence; timers.set(id, fn); return id; },
    clearTimeout: id => timers.delete(id)
  };
  if (idle) {
    context.requestIdleCallback = fn => { const id = ++sequence; idles.set(id, fn); return id; };
    context.cancelIdleCallback = id => idles.delete(id);
  }
  const harness = loadFunctions(["scheduleBackgroundDerivativeTask"], context);
  const runOne = map => {
    const next = map.entries().next().value;
    assert.ok(next, "Expected a queued callback");
    map.delete(next[0]);
    next[1]();
  };
  return {
    state, frames, idles, timers, listeners,
    schedule: operation => harness.policy.scheduleBackgroundDerivativeTask(identity, { width: 1280, height: 720 }, operation),
    frame: () => runOne(frames),
    idle: () => runOne(idles),
    timer: () => runOne(timers),
    visibility: value => { document.visibilityState = value; for (const listener of [...listeners]) listener(); }
  };
}

test("background canvas work waits for two visible frames and then idle scheduling", async () => {
  const fixture = createDerivativeSchedulerHarness();
  const calls = [];
  fixture.schedule(retainIf => calls.push(retainIf()));
  assert.deepEqual(calls, []);
  assert.equal(fixture.idles.size, 0);
  fixture.frame();
  assert.deepEqual(calls, []);
  assert.equal(fixture.idles.size, 0);
  fixture.frame();
  assert.deepEqual(calls, []);
  assert.equal(fixture.idles.size, 1);
  fixture.idle();
  await fixture.state.backgroundDerivativeOperation;
  assert.deepEqual(calls, [true]);
  assert.equal(fixture.listeners.size, 0);
  assert.equal(fixture.state.backgroundDerivativeTask, null);
});

test("hidden startup does no canvas work and recovers after becoming visible", async () => {
  const fixture = createDerivativeSchedulerHarness({ hidden: true });
  let calls = 0;
  fixture.schedule(() => calls++);
  assert.equal(fixture.frames.size, 0);
  assert.equal(fixture.idles.size, 0);
  fixture.visibility("visible");
  fixture.frame();
  fixture.frame();
  fixture.idle();
  await fixture.state.backgroundDerivativeOperation;
  assert.equal(calls, 1);
  assert.equal(fixture.listeners.size, 0);
});

test("hiding between paint frames cancels callbacks and requires fresh visible frames", async () => {
  const fixture = createDerivativeSchedulerHarness();
  let calls = 0;
  fixture.schedule(() => calls++);
  fixture.frame();
  fixture.visibility("hidden");
  assert.equal(fixture.frames.size, 0);
  assert.equal(fixture.idles.size, 0);
  fixture.visibility("visible");
  fixture.frame();
  assert.equal(fixture.idles.size, 0);
  fixture.frame();
  fixture.idle();
  await fixture.state.backgroundDerivativeOperation;
  assert.equal(calls, 1);
});

test("a source change before idle work prevents processing the stale background", async () => {
  const fixture = createDerivativeSchedulerHarness();
  let calls = 0;
  fixture.schedule(() => calls++);
  fixture.frame();
  fixture.frame();
  fixture.state.settings.bgVal = "lia-asset:v1:replacement:200";
  fixture.idle();
  assert.equal(calls, 0);
  assert.equal(fixture.listeners.size, 0);
  assert.equal(fixture.state.backgroundDerivativeTask, null);
});

test("fallback scheduling also waits for paint frames before its timer", async () => {
  const fixture = createDerivativeSchedulerHarness({ idle: false });
  let calls = 0;
  fixture.schedule(() => calls++);
  fixture.frame();
  assert.equal(fixture.timers.size, 0);
  fixture.frame();
  assert.equal(fixture.timers.size, 1);
  assert.equal(calls, 0);
  fixture.timer();
  await fixture.state.backgroundDerivativeOperation;
  assert.equal(calls, 1);
});

test("background canvas jobs serialize and invalidate an in-flight predecessor", async () => {
  const fixture = createDerivativeSchedulerHarness();
  let release, started;
  const gate = new Promise(resolve => { release = resolve; });
  const entered = new Promise(resolve => { started = resolve; });
  const results = [];
  fixture.schedule(async retainIf => { started(); await gate; results.push(["first", retainIf()]); });
  fixture.frame(); fixture.frame(); fixture.idle();
  await entered;
  fixture.schedule(retainIf => results.push(["second", retainIf()]));
  fixture.frame(); fixture.frame(); fixture.idle();
  assert.deepEqual(results, []);
  release();
  await fixture.state.backgroundDerivativeOperation;
  assert.deepEqual(results, [["first", false], ["second", true]]);
  assert.equal(fixture.listeners.size, 0);
  assert.equal(fixture.state.backgroundDerivativeTask, null);
});

test("a queued job held by prior work cannot bypass new paint frames after hide and show", async () => {
  const fixture = createDerivativeSchedulerHarness();
  let release;
  fixture.state.backgroundDerivativeOperation = new Promise(resolve => { release = resolve; });
  let calls = 0;
  fixture.schedule(() => calls++);
  fixture.frame(); fixture.frame(); fixture.idle();
  const queued = fixture.state.backgroundDerivativeOperation;
  fixture.visibility("hidden");
  fixture.visibility("visible");
  release();
  await queued;
  assert.equal(calls, 0);
  assert.equal(fixture.idles.size, 0);
  fixture.frame();
  assert.equal(fixture.idles.size, 0);
  fixture.frame(); fixture.idle();
  await fixture.state.backgroundDerivativeOperation;
  assert.equal(calls, 1);
});

test("a format upgrade preserves larger dimensions even when a smaller creation is pending", () => {
  const identity = "asset:lia-asset:v1:synthetic:100";
  const previous = { ...legacyEntry(), width: 2048, height: 1536 };
  const scheduled = [];
  const harness = loadFunctions(["upgradeActiveBackgroundDerivative"], {
    state: {
      settings: { bgType: "upload", bgVal: "lia-asset:v1:synthetic:100" },
      backgroundDerivatives: { [identity]: previous },
      backgroundDerivativeTask: { sourceIdentity: identity, requirement: { width: 1280, height: 768 } }
    },
    backgroundSourceIdentity: () => identity,
    currentBackgroundDerivativeRequirement: () => ({ width: 1280, height: 768 }),
    backgroundDerivativeCovers: () => true,
    backgroundDerivativeNeedsFormatUpgrade: () => true,
    scheduleBackgroundDerivativeTask: (_identity, requirement) => scheduled.push({ ...requirement })
  });
  harness.policy.upgradeActiveBackgroundDerivative();
  assert.deepEqual(scheduled, [{ width: 2048, height: 1536 }]);
});

test("a pending correctly sourced creation covering the full target suppresses a duplicate format upgrade", () => {
  const identity = "asset:lia-asset:v1:synthetic:100";
  let calls = 0;
  const harness = loadFunctions(["upgradeActiveBackgroundDerivative"], {
    state: {
      settings: { bgType: "upload", bgVal: "lia-asset:v1:synthetic:100" },
      backgroundDerivatives: { [identity]: { ...legacyEntry(), width: 2048, height: 1536 } },
      backgroundDerivativeTask: { sourceIdentity: identity, requirement: { width: 2048, height: 1536 } }
    },
    backgroundSourceIdentity: () => identity,
    currentBackgroundDerivativeRequirement: () => ({ width: 1280, height: 768 }),
    backgroundDerivativeCovers: () => true,
    backgroundDerivativeNeedsFormatUpgrade: () => true,
    scheduleBackgroundDerivativeTask: () => { calls++; }
  });
  harness.policy.upgradeActiveBackgroundDerivative();
  assert.equal(calls, 0);
});

function createRegenerationHarness({ type = "image/jpeg", byteSize = 8, knownProvenance = false,
  createError = false, invalidateOnDerivativeDecode = false, validationError = false } = {}) {
  const identity = "asset:lia-asset:v1:synthetic:100";
  const existing = legacyEntry();
  if (knownProvenance) existing.sourceContentType = type;
  const state = { backgroundDerivatives: { [identity]: existing }, backgroundValidationRequestId: 1,
    displayedBackgroundDerivative: { sourceIdentity: identity }, backgroundObjectUrl: "blob:displayed" };
  const revoked = [], calls = [], saves = [];
  let current = true, decodes = 0;
  const harness = loadFunctions(["regenerateBackgroundDerivative"], {
    state,
    BACKGROUND_UPLOAD_TYPES: new Set(["image/jpeg", "image/png", "image/webp"]),
    MAX_REMOTE_BACKGROUND_BYTES: 10_000_000,
    URL: { revokeObjectURL: url => revoked.push(url) },
    readProfileAssetBlob: async () => new Blob([new Uint8Array(byteSize)], { type }),
    validateStoredBackgroundBlob: async () => {
      calls.push("validate");
      if (validationError) throw new Error("Unsupported original image headers");
    },
    decodeBackgroundBlob: async () => {
      calls.push("decode");
      decodes++;
      if (invalidateOnDerivativeDecode && decodes === 2) current = false;
      return { image: {}, objectUrl: decodes === 1 ? "blob:original" : "blob:derivative" };
    },
    createBackgroundDerivative: async (_image, _identity, _requirement, options) => {
      calls.push(["create", options.sourceContentType, options.replaceEntry, options.retainIf()]);
      if (createError) throw new Error("Injected encoder failure");
      return { blob: new Blob(["derivative"], { type: "image/jpeg" }), entry: { width: 2048, height: 1536 } };
    },
    releaseBackgroundObjectUrl: () => calls.push("release-displayed"),
    applyBackgroundImage: url => calls.push(["apply", url]),
    syncBackgroundImageField() {},
    scheduleBackgroundDerivativeSave: () => saves.push(true)
  });
  return { state, existing, calls, revoked, saves, run: covered => harness.policy.regenerateBackgroundDerivative(
    "upload", "lia-asset:v1:synthetic:100", identity, { width: 2048, height: 1536 }, existing, covered, () => current
  ) };
}

test("legacy PNG provenance is recorded without decoding, encoding, or replacing its visible derivative", async () => {
  const fixture = createRegenerationHarness({ type: "image/png" });
  await fixture.run(true);
  assert.deepEqual(fixture.calls, ["validate"]);
  assert.equal(Object.values(fixture.state.backgroundDerivatives)[0].sourceContentType, "image/png");
  assert.equal(Object.values(fixture.state.backgroundDerivatives)[0].cacheKey, fixture.existing.cacheKey);
  assert.equal(fixture.state.backgroundObjectUrl, "blob:displayed");
  assert.deepEqual(fixture.revoked, []);
  assert.deepEqual(fixture.saves, [true]);
});

test("a format-only upgrade releases its decoded original without changing the displayed image", async () => {
  const fixture = createRegenerationHarness();
  await fixture.run(true);
  assert.deepEqual(fixture.calls, ["validate", "decode", ["create", "image/jpeg", fixture.existing, true]]);
  assert.equal(fixture.state.backgroundObjectUrl, "blob:displayed");
  assert.deepEqual(fixture.revoked, ["blob:original"]);
});

test("an encoder failure still releases the temporary decoded original", async () => {
  const fixture = createRegenerationHarness({ createError: true });
  await assert.rejects(fixture.run(true), /encoder failure/);
  assert.deepEqual(fixture.revoked, ["blob:original"]);
  assert.equal(fixture.state.backgroundObjectUrl, "blob:displayed");
});

test("a stale resized derivative releases both temporary URLs and preserves the displayed image", async () => {
  const fixture = createRegenerationHarness({ invalidateOnDerivativeDecode: true });
  await fixture.run(false);
  assert.equal(fixture.calls.filter(call => call === "decode").length, 2);
  assert.deepEqual(fixture.revoked, ["blob:derivative", "blob:original"]);
  assert.equal(fixture.state.backgroundObjectUrl, "blob:displayed");
  assert.equal(fixture.calls.includes("release-displayed"), false);
});

for (const [description, options] of [
  ["unsupported source format", { type: "image/svg+xml" }],
  ["empty source", { byteSize: 0 }],
  ["oversized source", { byteSize: 10_000_000 + 1 }]
]) {
  test(`a derivative upgrade rejects an ${description} before validation or decode`, async () => {
    const fixture = createRegenerationHarness(options);
    await fixture.run(true);
    assert.deepEqual(fixture.calls, []);
    assert.equal(Object.values(fixture.state.backgroundDerivatives)[0], fixture.existing);
    assert.equal(fixture.state.backgroundObjectUrl, "blob:displayed");
    assert.deepEqual(fixture.revoked, []);
    assert.deepEqual(fixture.saves, []);
  });
}

test("resizing a validated JPEG source reuses its provenance without repeating header inspection", async () => {
  const fixture = createRegenerationHarness({ knownProvenance: true });
  await fixture.run(false);
  assert.equal(fixture.calls.includes("validate"), false);
  assert.deepEqual(fixture.calls[1], ["create", "image/jpeg", null, true]);
  assert.equal(fixture.state.backgroundObjectUrl, "blob:derivative");
  assert.deepEqual(fixture.revoked, ["blob:original"]);
});

test("unvalidated legacy source headers must pass before opaque JPEG encoding", async () => {
  const fixture = createRegenerationHarness({ validationError: true });
  await assert.rejects(fixture.run(true), /Unsupported original image headers/);
  assert.deepEqual(fixture.calls, ["validate"]);
  assert.equal(Object.values(fixture.state.backgroundDerivatives)[0], fixture.existing);
  assert.equal(fixture.state.backgroundObjectUrl, "blob:displayed");
  assert.deepEqual(fixture.revoked, []);
});

for (const constraint of ['count', 'bytes']) {
  test(`background eviction honors reference tiers under the ${constraint} limit`, async () => {
    const active = 'https://example.test/active.png';
    const inactive = 'https://example.test/inactive.png';
    const unused = 'https://example.test/unused.png';
    const staged = 'https://example.test/staged.png';
    const state = { settings: { bgType: 'url', bgVal: active }, backgroundCache: {
      [active]: { cachedAt: 1, byteSize: 10 },
      [inactive]: { cachedAt: 2, byteSize: 10 },
      [unused]: { cachedAt: 99, byteSize: 10 },
      [staged]: { cachedAt: 0, byteSize: 10 }
    }, backgroundDerivatives: {} };
    const { policy } = loadFunctions(['enforceBackgroundCacheLimit', 'backgroundEntryByteSize'], {
      state, MAX_BACKGROUND_CACHE_ENTRIES: constraint === 'count' ? 2 : 10,
      MAX_BACKGROUND_CACHE_BYTES: constraint === 'bytes' ? 20 : 100,
      backgroundSourceIdentity: (type, value) => type === 'url' ? `url:${value}` : '',
      loadAllProfileRecords: async () => [active, inactive].map(bgVal => ({ settings: { bgType: 'url', bgVal } }))
    });
    assert.deepEqual([...await policy.enforceBackgroundCacheLimit(`url:${staged}`)], [unused, inactive]);
    assert.deepEqual(Object.keys(state.backgroundCache), [active, staged]);
  });
}

test('an unreferenced source is evicted before a protected derivative', async () => {
  const url = 'https://example.test/unused.png';
  const state = { settings: {}, backgroundCache: { [url]: { cachedAt: 10, byteSize: 10 } },
    backgroundDerivatives: { 'asset:active': { cachedAt: 1, byteSize: 8, cacheKey: 'derivative' } } };
  const { policy } = loadFunctions(['enforceBackgroundCacheLimit', 'backgroundEntryByteSize'], {
    state, MAX_BACKGROUND_CACHE_ENTRIES: 5, MAX_BACKGROUND_CACHE_BYTES: 10,
    backgroundSourceIdentity: () => 'asset:active', loadAllProfileRecords: async () => []
  });
  assert.deepEqual([...await policy.enforceBackgroundCacheLimit()], [url]);
  assert.ok(state.backgroundDerivatives['asset:active']);
});

for (const failureAt of ['match', 'body', 'delete']) {
  test(`a background derivative cache ${failureAt} failure permits original-image fallback`, async () => {
    const entry = { cacheKey: 'old', byteSize: 5, contentType: 'image/png' };
    const state = { backgroundDerivatives: { source: entry } };
    const { policy } = loadFunctions(['readBackgroundDerivative'], {
      state,
      backgroundDerivativeCovers: () => true,
      getBackgroundResponseCache: async () => ({
        match: async () => {
          if (failureAt === 'match') throw new Error('unavailable');
          return { blob: async () => {
            if (failureAt === 'body') throw new Error('unavailable');
            return { size: 0 };
          } };
        },
        delete: async () => { throw new Error('unavailable'); }
      }),
      scheduleBackgroundDerivativeSave() {},
      MAX_REMOTE_BACKGROUND_BYTES: 100,
      console: { warn() {} }
    });
    assert.equal(await policy.readBackgroundDerivative('source', {}), null);
  });
}

test('an old failed derivative decode cannot remove its newer replacement', async () => {
  const old = { cacheKey: 'old', byteSize: 5, contentType: 'image/png' };
  const replacement = { cacheKey: 'new', byteSize: 6, contentType: 'image/png' };
  const state = { backgroundDerivatives: { source: old } };
  const removed = [];
  const { policy } = loadFunctions(['readBackgroundDerivative'], {
    state, backgroundDerivativeCovers: () => true,
    getBackgroundResponseCache: async () => ({
      match: async () => ({ blob: async () => ({ size: 5, type: 'image/png' }) }),
      delete: async key => removed.push(key)
    }),
    decodeBackgroundBlob: async () => {
      state.backgroundDerivatives.source = replacement;
      throw new Error('old decode failed');
    },
    scheduleBackgroundDerivativeSave() {}, MAX_REMOTE_BACKGROUND_BYTES: 100,
    console: { warn() {} }
  });
  assert.equal(await policy.readBackgroundDerivative('source', {}), null);
  assert.equal(state.backgroundDerivatives.source, replacement);
  assert.deepEqual(removed, ['old']);
});

test("background reconciliation keeps a derivative adopted while a previous orphan deletion yields", async () => {
  const derivativeKey = "https://lia-background-derivatives.invalid/v1/new";
  const state = { backgroundCache: {}, backgroundDerivatives: {} };
  const deleted = [];
  const { policy } = loadFunctions(["reconcileBackgroundCache"], {
    state, Date: { now: () => 100 }, storedBackgroundMetadataKnows: async () => false,
    getBackgroundResponseCache: async () => ({
      keys: async () => [{ url: "https://example.test/orphan.png" }, { url: derivativeKey }],
      delete: async request => {
        deleted.push(request.url);
        state.backgroundDerivatives["asset:new"] = { cacheKey: derivativeKey, cachedAt: 101 };
      }
    }),
    scheduleBackgroundCacheSave: () => assert.fail("Fresh data must remain unchanged"),
    scheduleBackgroundDerivativeSave: () => assert.fail("Fresh data must remain unchanged")
  });
  await policy.reconcileBackgroundCache();
  assert.deepEqual(deleted, ["https://example.test/orphan.png"]);
  assert.equal(state.backgroundDerivatives["asset:new"].cacheKey, derivativeKey);
});

test("background reconciliation retains a fresh derivative when an older source is absent from the snapshot", async () => {
  const source = "https://example.test/source.png";
  const derivativeKey = "https://lia-background-derivatives.invalid/v1/new";
  const state = {
    backgroundCache: { [source]: { cachedAt: 1 } },
    backgroundDerivatives: { [`url:${source}`]: { cacheKey: derivativeKey, cachedAt: 101 } }
  };
  const deleted = [];
  const { policy } = loadFunctions(["reconcileBackgroundCache"], {
    state, Date: { now: () => 100 }, storedBackgroundMetadataKnows: async () => false,
    getBackgroundResponseCache: async () => ({
      keys: async () => [{ url: derivativeKey }], delete: async request => deleted.push(request.url)
    }), scheduleBackgroundCacheSave() {}, scheduleBackgroundDerivativeSave() {}
  });
  await policy.reconcileBackgroundCache();
  assert.equal(state.backgroundCache[source], undefined);
  assert.ok(state.backgroundDerivatives[`url:${source}`]);
  assert.deepEqual(deleted, []);
});
