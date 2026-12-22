const test = require("node:test");
const assert = require("node:assert/strict");

const { extractFunction, loadFunctions } = require("./app-source-helper.cjs");
const { selectIconEvictions } = require("../cache-policy.js");

const ICON_URL = "https://example.test/icon.png";
const png = (size) => new Blob([new Uint8Array(size)], { type: "image/png" });

// Runs refreshIconCache against fakes. The limits are distinct numbers so a
// call that swaps the source and stored ceilings shows up in the recorded arguments.
function refreshHarness({ contentLength, request = { url: ICON_URL } } = {}) {
  const state = {
    activeIconRequests: new Map(), iconCache: {}, failedIconUrls: new Map(), temporaryIconFailures: new Map(),
    remoteIconElements: new Map(), transientIconObjectUrls: new Map()
  };
  const calls = { fetch: [], read: [], normalize: [], put: [] };
  const normalized = png(30);
  const { policy } = loadFunctions(["refreshIconCache", "prepareDownloadedIcon", "recordIconFailure", "clearIconFailures"], {
    state, AbortController, Response, URL: { revokeObjectURL() {} },
    ...require("../cache-policy.js"), MAX_FAILED_ICON_URLS: 150,
    MAX_ICON_SOURCE_BYTES: 100, MAX_STORED_ICON_BYTES: 30,
    SUPPORTED_ICON_TYPES: new Set(["image/png"]), ICON_CACHE_BYTE_SIZE_HEADER: "x-size",
    ICON_FETCH_TIMEOUT_MS: 100, setTimeout: () => 1, clearTimeout() {},
    connectedFeaturesEnabled: () => true, iconRequestIsCurrent: () => true,
    fetchRemote: async (...args) => {
      calls.fetch.push(args);
      const headers = { "content-type": "image/png" };
      if (contentLength !== undefined) headers["content-length"] = String(contentLength);
      return new Response(null, { headers });
    },
    readLimitedImageBlob: async (_response, contentType, limit) => { calls.read.push({ contentType, limit }); return png(40); },
    isSupportedStaticIconBytes: () => true,
    normalizeIconBlob: async (_blob, _bytes, _type, limit) => { calls.normalize.push(limit); return normalized; },
    decodeIconBlob: async () => "blob:replacement",
    getIconResponseCache: async () => ({ put: async (key, response) => { calls.put.push({ key, response }); } }),
    scheduleFailedIconUrlsSave() {}, scheduleIconCacheSave() {}, scheduleIconCacheMaintenance() {},
    revokeObjectUrlsAfterPaint() {}, clearIconAtlasStyles() {}, paintIconImage() {},
    console: { warn() {} }
  });
  return { state, calls, normalized, refresh: () => policy.refreshIconCache(request), request };
}

// Runs processCachedIconBlob with a configurable pipeline. `entry` starts without
// an object URL, as it does when startup loads it from Cache Storage.
function preloadHarness({ entry = {}, needsNormalization = false, supported = true, decode } = {}) {
  const state = { iconCache: { [ICON_URL]: entry } };
  const calls = { deleted: [], put: [], revoked: [], refreshed: [], saves: 0, normalized: 0, scanned: 0 };
  const { policy } = loadFunctions(["processCachedIconBlob"], {
    state, Response, MAX_STORED_ICON_BYTES: 50, SUPPORTED_ICON_TYPES: new Set(["image/png"]),
    ICON_CACHE_BYTE_SIZE_HEADER: "x-size", ICON_OUTPUT_LIMITS: {},
    isSupportedStaticIconBytes: () => { calls.scanned += 1; return supported; },
    imageNeedsNormalization: () => needsNormalization,
    normalizeIconBlob: async () => { calls.normalized += 1; return png(20); },
    decodeIconBlob: decode || (async () => "blob:decoded"),
    URL: { revokeObjectURL: (value) => calls.revoked.push(value) },
    scheduleIconCacheSave: () => { calls.saves += 1; },
    queueIconRefresh: (url, options) => calls.refreshed.push([url, options])
  });
  const responseCache = {
    put: async (key, response) => { calls.put.push({ key, response }); },
    delete: async (key) => { calls.deleted.push(key); }
  };
  return { state, entry, calls, responseCache,
    run: (blob, options) => policy.processCachedIconBlob(ICON_URL, entry, blob, responseCache, options) };
}

function reconcileEntryHarness({ activeRequest = false, supported = true, referenced = true } = {}) {
  const state = {
    activeIconRequests: new Map(activeRequest ? [[ICON_URL, {}]] : []),
    iconCache: { [ICON_URL]: { cachedAt: 5, byteSize: 7, contentType: "image/png", objectUrl: "blob:live" } }
  };
  const calls = { matched: 0, put: [], deleted: [], refreshed: [], evicted: [] };
  const { policy } = loadFunctions(["reconcileIconCacheEntry", "iconCacheResponseMetadataMatchesEntry"], {
    state, Response, MAX_STORED_ICON_BYTES: 50, SUPPORTED_ICON_TYPES: new Set(["image/png"]),
    ICON_CACHE_BYTE_SIZE_HEADER: "x-size", isValidIconCacheEntry: () => true,
    isSupportedStaticIconBytes: () => supported,
    preserveOrRevokeEvictedIconObjectUrl: (url) => calls.evicted.push(url),
    queueIconRefresh: (url) => calls.refreshed.push(url)
  });
  const stored = (size, header) => new Response(png(size), {
    headers: { "content-type": "image/png", "x-size": String(header ?? size) }
  });
  const cache = (response) => ({
    match: async () => { calls.matched += 1; return response; },
    put: async (request, put) => { calls.put.push({ request, put }); },
    delete: async (request) => { calls.deleted.push(request.url); }
  });
  return { state, calls, stored, cache,
    run: (response) => policy.reconcileIconCacheEntry(cache(response), { url: ICON_URL }, new Set(referenced ? [ICON_URL] : [])) };
}

test("remote icons are rejected above the source ceiling and stored under the stored ceiling", async () => {
  const oversized = refreshHarness({ contentLength: 101 });
  assert.equal(await oversized.refresh(), "failed");
  assert.deepEqual(oversized.calls.read, []);
  assert.deepEqual(oversized.calls.put, []);
  assert.equal(oversized.state.failedIconUrls.has(ICON_URL), true);

  const accepted = refreshHarness({ contentLength: 100 });
  assert.equal(await accepted.refresh(), "refreshed");
  assert.deepEqual(accepted.calls.read, [{ contentType: "image/png", limit: 100 }]);
  assert.deepEqual(accepted.calls.normalize, [30]);
  const [{ key, response }] = accepted.calls.put;
  assert.equal(key, ICON_URL);
  assert.equal(response.headers.get("x-size"), String(accepted.normalized.size));
  assert.equal(accepted.state.iconCache[ICON_URL].byteSize, accepted.normalized.size);
});

test("uploaded icons are rejected above the source ceiling and stored under the stored ceiling", async () => {
  const normalizeLimits = [];
  const { policy } = loadFunctions(["normalizeUploadedIcon"], {
    MAX_ICON_SOURCE_BYTES: 100, MAX_STORED_ICON_BYTES: 30, Blob,
    SUPPORTED_ICON_TYPES: new Set(["image/png"]),
    namedError: (name, message) => Object.assign(new Error(message), { name }),
    formatByteLimit: (bytes) => `${bytes} B`, isSupportedStaticIconFormat: () => true,
    normalizeIconBlob: async (_blob, _bytes, _type, limit) => { normalizeLimits.push(limit); return "normalized"; }
  });
  const file = (size, type = "image/png") => ({ size, type, arrayBuffer: async () => new ArrayBuffer(size) });
  for (const rejected of [file(101), file(0), file(10, "image/gif")]) {
    await assert.rejects(policy.normalizeUploadedIcon(rejected), { name: "ImageResizeError" });
  }
  assert.deepEqual(normalizeLimits, []);
  assert.equal(await policy.normalizeUploadedIcon(file(100)), "normalized");
  assert.deepEqual(normalizeLimits, [30]);
});

test("cache trimming evicts unprotected entries and spares live, staged, and in-flight icons", async () => {
  const url = (name) => `https://example.test/${name}.png`;
  const entry = (cachedAt) => ({ cachedAt, byteSize: 10 });
  // The protected and in-flight entries are the oldest, so only protection saves them.
  const state = {
    iconCache: {
      [url("active")]: entry(0), [url("visible")]: entry(1), [url("staged")]: entry(2),
      [url("referenced")]: entry(3), [url("unusedA")]: entry(10), [url("unusedB")]: entry(11)
    },
    stagedIconViewUrls: new Set([url("staged")]),
    activeIconRequests: new Map([[url("active"), {}]])
  };
  const deleted = [], released = [];
  let saves = 0;
  const { policy } = loadFunctions(["trimRemoteIconCache"], {
    state, selectIconEvictions, MAX_ICON_CACHE_ENTRIES: 3, MAX_ICON_CACHE_BYTES: 1000,
    getIconResponseCache: async () => ({}),
    referencedRemoteIconUrls: async () => new Set([url("referenced")]),
    visibleRemoteIconUrls: () => new Set([url("visible")]),
    preserveOrRevokeEvictedIconObjectUrl: (evicted) => released.push(evicted),
    deleteIconResponses: async (urls) => deleted.push(...urls),
    scheduleIconCacheSave: () => { saves += 1; }
  });
  await policy.trimRemoteIconCache();
  const evicted = [url("unusedA"), url("unusedB"), url("referenced")];
  assert.deepEqual(deleted, evicted);
  assert.deepEqual(released, evicted);
  assert.deepEqual(Object.keys(state.iconCache), [url("active"), url("visible"), url("staged")]);
  assert.equal(saves, 1);
});

test("reconciliation leaves an in-flight refresh alone and repairs stale byte metadata", async () => {
  const inFlight = reconcileEntryHarness({ activeRequest: true });
  assert.equal(await inFlight.run(inFlight.stored(12)), false);
  assert.equal(inFlight.calls.matched, 0);

  const current = reconcileEntryHarness();
  current.state.iconCache[ICON_URL].byteSize = 12;
  assert.equal(await current.run(current.stored(12)), false);
  assert.deepEqual(current.calls.put, []);

  const stale = reconcileEntryHarness();
  assert.equal(await stale.run(stale.stored(12)), true);
  const [{ put }] = stale.calls.put;
  assert.equal(put.headers.get("x-size"), "12");
  const repaired = stale.state.iconCache[ICON_URL];
  assert.equal(repaired.byteSize, 12);
  assert.equal(repaired.cachedAt, 5);
  assert.equal(repaired.objectUrl, "blob:live");
});

test("reconciliation drops an unreadable cached icon and refreshes it only when referenced", async () => {
  for (const referenced of [true, false]) {
    const harness = reconcileEntryHarness({ supported: false, referenced });
    assert.equal(await harness.run(harness.stored(12)), true);
    assert.deepEqual(harness.calls.deleted, [ICON_URL]);
    assert.deepEqual(harness.calls.put, []);
    assert.equal(harness.state.iconCache[ICON_URL], undefined);
    assert.deepEqual(harness.calls.refreshed, referenced ? [ICON_URL] : []);
  }
});

test("reconciliation runs in bounded batches and survives one failing entry", async () => {
  const requests = Array.from({ length: 5 }, (_, index) => ({ url: `https://example.test/${index}.png` }));
  let running = 0, peak = 0, saves = 0, atlas = 0;
  const warnings = [];
  const failure = new Error("one entry failed");
  const { policy } = loadFunctions(["reconcileIconCache"], {
    state: { iconCache: {} }, Date, Promise, Object, setImmediate, ICON_RECONCILE_BATCH_SIZE: 2,
    getIconResponseCache: async () => ({ keys: async () => requests }),
    isIconAtlasRequest: () => false, loadAllProfileRecords: async () => [],
    referencedRemoteIconUrls: async () => new Set(),
    visibleRemoteIconUrls: () => new Set(),
    reconcileIconCacheEntry: async (_cache, request) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setImmediate(resolve));
      running -= 1;
      if (request === requests[1]) throw failure;
      return request === requests[3];
    },
    scheduleIconCacheSave: () => { saves += 1; },
    reconcileIconAtlasCache: async () => { atlas += 1; },
    console: { warn: (...args) => warnings.push(args) }
  });
  await policy.reconcileIconCache();
  assert.equal(peak, 2);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][1], failure);
  assert.equal(saves, 1);
  assert.equal(atlas, 1);
});

test("a burst of cache maintenance requests runs one pass that feeds its reference scan to trimming", async () => {
  const timers = [];
  const state = {};
  const referenced = new Set(["https://example.test/a.png"]);
  const reconciles = [], trims = [];
  const { policy } = loadFunctions(["scheduleIconCacheMaintenance"], {
    state, ICON_CACHE_MAINTENANCE_DEBOUNCE_MS: 500, console,
    setTimeout: (callback, delay) => { timers.push({ callback, delay }); return timers.length; },
    clearTimeout() {},
    reconcileIconCache: async () => { reconciles.push(true); return referenced; },
    trimRemoteIconCache: async (urls) => { trims.push(urls); }
  });
  policy.scheduleIconCacheMaintenance();
  policy.scheduleIconCacheMaintenance();
  policy.scheduleIconCacheMaintenance();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].delay, 500);
  timers[0].callback();
  assert.equal(timers.length, 2, "without requestIdleCallback the pass waits on a fallback timer");
  timers[1].callback();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reconciles.length, 1);
  assert.equal(trims.length, 1);
  assert.equal(trims[0], referenced);
  assert.equal(state.iconCacheMaintenanceScheduled, false);
  policy.scheduleIconCacheMaintenance();
  assert.equal(timers.length, 3, "a request after the pass starts a new one");
});

test("cache trimming reuses a supplied reference scan and rescans only without one", async () => {
  const scans = [];
  const seen = [];
  const { policy } = loadFunctions(["trimRemoteIconCache"], {
    state: { iconCache: {}, stagedIconViewUrls: new Set(), activeIconRequests: new Map() },
    MAX_ICON_CACHE_ENTRIES: 3, MAX_ICON_CACHE_BYTES: 1000,
    getIconResponseCache: async () => ({}),
    referencedRemoteIconUrls: async () => { scans.push(true); return new Set(["scanned"]); },
    visibleRemoteIconUrls: () => new Set(),
    selectIconEvictions: (_entries, { referencedUrls }) => { seen.push([...referencedUrls]); return []; }
  });
  await policy.trimRemoteIconCache(new Set(["supplied"]));
  assert.deepEqual(scans, []);
  await policy.trimRemoteIconCache();
  assert.equal(scans.length, 1);
  assert.deepEqual(seen, [["supplied"], ["scanned"]]);
});

test("preloading reuses a validated cached blob and rewrites one that needs normalization", async () => {
  const reused = preloadHarness();
  assert.equal(await reused.run(png(10)), true);
  assert.equal(reused.calls.normalized, 0);
  assert.deepEqual(reused.calls.put, []);
  assert.equal(reused.entry.objectUrl, "blob:decoded");

  const decoded = [];
  const normalized = preloadHarness({ needsNormalization: true, decode: async (blob) => { decoded.push(blob.size); return "blob:normalized"; } });
  assert.equal(await normalized.run(png(10)), true);
  assert.equal(normalized.calls.normalized, 1);
  assert.deepEqual(decoded, [20]);
  assert.equal(normalized.calls.put[0].response.headers.get("x-size"), "20");
  assert.equal(normalized.entry.byteSize, 20);
  assert.equal(normalized.entry.static, true);
  assert.equal(normalized.entry.objectUrl, "blob:normalized");
});

test("preloading never attaches a decoded URL to an entry that a refresh replaced", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const harness = preloadHarness({ decode: async () => { await gate; return "blob:stale"; } });
  const running = harness.run(png(10));
  const replacement = { objectUrl: "blob:fresh" };
  harness.state.iconCache[ICON_URL] = replacement;
  release();
  assert.equal(await running, true);
  assert.deepEqual(harness.calls.revoked, ["blob:stale"]);
  assert.equal(harness.entry.objectUrl, undefined);
  assert.equal(harness.state.iconCache[ICON_URL], replacement);
});

for (const trusted of [true, false]) {
  const kind = trusted ? "self-written" : "unverified";
  test(`preloading drops a ${kind} cached icon that breaks the stored limits and requests a refresh`, async () => {
    const wrongType = new Blob([new Uint8Array(10)], { type: "image/gif" });
    for (const blob of [png(0), png(51), wrongType]) {
      const harness = preloadHarness({ entry: trusted ? { static: true } : {} });
      assert.equal(await harness.run(blob, { allowAuxiliary: true }), false);
      assert.deepEqual(harness.calls.deleted, [ICON_URL]);
      assert.equal(harness.state.iconCache[ICON_URL], undefined);
      assert.equal(harness.calls.refreshed.length, 1);
      assert.equal(harness.calls.refreshed[0][0], ICON_URL);
      assert.equal(harness.calls.refreshed[0][1].allowAuxiliary, true);
      assert.equal(harness.calls.saves, 1);
    }
  });

  test(`preloading drops a ${kind} cached icon that fails to decode unless the page is unloading`, async () => {
    for (const unloading of [false, true]) {
      const entry = trusted ? { static: true } : {};
      const harness = preloadHarness({ entry, decode: async () => { throw new Error("cannot decode"); } });
      harness.state.pageUnloading = unloading;
      assert.equal(await harness.run(png(10), { allowAuxiliary: true }), false);
      assert.equal(harness.state.iconCache[ICON_URL], unloading ? entry : undefined);
      assert.deepEqual(harness.calls.deleted, unloading ? [] : [ICON_URL]);
      assert.equal(harness.calls.saves, unloading ? 0 : 1);
      assert.deepEqual(harness.calls.refreshed.map(([url, options]) => [url, options.allowAuxiliary]),
        unloading ? [] : [[ICON_URL, true]]);
    }
  });

  test(`preloading revokes the decoded URL of a ${kind} icon the view no longer wants`, async () => {
    const harness = preloadHarness({ entry: trusted ? { static: true } : {} });
    assert.equal(await harness.run(png(10), { retainIf: () => false }), false);
    assert.deepEqual(harness.calls.revoked, ["blob:decoded"]);
    assert.equal(harness.entry.objectUrl, undefined);
  });
}

test("preloading skips the byte scan for a self-written icon but scans an unverified one", async () => {
  const trusted = preloadHarness({ entry: { static: true } });
  const guarded = png(10);
  guarded.arrayBuffer = async () => assert.fail("A self-written icon must not be copied for rescanning");
  assert.equal(await trusted.run(guarded), true);
  assert.equal(trusted.calls.scanned, 0);

  const unverified = preloadHarness({ supported: false });
  assert.equal(await unverified.run(png(10)), false);
  assert.equal(unverified.calls.scanned, 1);
  assert.deepEqual(unverified.calls.deleted, [ICON_URL]);

  const accepted = preloadHarness();
  assert.equal(await accepted.run(png(10)), true);
  assert.equal(accepted.calls.scanned, 1);
});

test("every icon cache write site records the validated-static verdict", async () => {
  const refreshed = refreshHarness();
  await refreshed.refresh();
  assert.equal(refreshed.state.iconCache[ICON_URL].static, true);

  const reconciled = reconcileEntryHarness();
  await reconciled.run(reconciled.stored(12));
  assert.equal(reconciled.state.iconCache[ICON_URL].static, true);

  const preloaded = preloadHarness({ needsNormalization: true });
  await preloaded.run(png(10));
  assert.equal(preloaded.entry.static, true);

  const { policy } = loadFunctions(["iconCacheMetadata"], {
    state: { iconCache: {
      verified: { cachedAt: 1, byteSize: 2, contentType: "image/png", static: true },
      truthy: { cachedAt: 1, byteSize: 2, contentType: "image/png", static: "yes" },
      unknown: { cachedAt: 1, byteSize: 2, contentType: "image/png" }
    } }
  });
  const written = policy.iconCacheMetadata();
  assert.equal(written.verified.static, true);
  assert.equal("static" in written.truthy, false);
  assert.equal("static" in written.unknown, false);
});

test("icon refreshes revalidate with the origin and share the request's abort signal", async () => {
  const harness = refreshHarness();
  await harness.refresh();
  const [[url, init]] = harness.calls.fetch;
  assert.equal(url, ICON_URL);
  assert.equal(init.cache, "no-cache");
  assert.equal(init.signal, harness.request.controller.signal);
});

function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

function iconHarness() {
  const url = 'https://example.test/icon.png';
  const entry = { static: true };
  const state = { iconCache: { [url]: entry } };
  const decodes = [], revoked = [], deleted = [];
  const cache = { delete: async key => deleted.push(key) };
  const { policy } = loadFunctions(['processCachedIconBlob'], {
    state, MAX_STORED_ICON_BYTES: 100, SUPPORTED_ICON_TYPES: new Set(['image/png']),
    decodeIconBlob: () => { const gate = deferred(); decodes.push(gate); return gate.promise; },
    URL: { revokeObjectURL: value => revoked.push(value) },
    scheduleIconCacheSave() {}, queueIconRefresh() {}
  });
  return { url, entry, state, cache, decodes, revoked, deleted,
    run: () => policy.processCachedIconBlob(url, entry, { size: 10, type: 'image/png' }, cache) };
}

test('a failed stale decode cannot delete a newer icon entry or response', async () => {
  const h = iconHarness();
  const decoding = h.run();
  const replacement = { static: true, objectUrl: 'blob:new' };
  h.state.iconCache[h.url] = replacement;
  h.decodes[0].reject(new Error('old bytes failed'));
  assert.equal(await decoding, true);
  assert.equal(h.state.iconCache[h.url], replacement);
  assert.deepEqual(h.deleted, []);
});

test('concurrent cached decodes retain one owned URL and revoke the redundant URL', async () => {
  const h = iconHarness();
  const first = h.run(), second = h.run();
  h.decodes[0].resolve('blob:first');
  assert.equal(await first, true);
  h.decodes[1].resolve('blob:second');
  assert.equal(await second, true);
  assert.equal(h.entry.objectUrl, 'blob:first');
  assert.deepEqual(h.revoked, ['blob:second']);
});

test('failed icon metadata is bounded and rejects future timestamps and oversized URLs', async () => {
  const state = { failedIconUrls: new Map() };
  let saves = 0;
  const { policy } = loadFunctions(['loadFailedIconUrls'], {
    state, MAX_FAILED_ICON_URLS: 3, MAX_URL_LENGTH: 50, FAILED_ICON_URLS_TTL: 100,
    Date: { now: () => 1000 }, isHttpUrl: value => value.startsWith('https://'),
    scheduleFailedIconUrlsSave: () => saves++
  });
  await policy.loadFailedIconUrls([
    ['https://example.test/ignored', 999], ['https://example.test/kept', 999],
    ['https://example.test/future', 1001], ['https://example.test/' + 'x'.repeat(60), 999]
  ]);
  assert.deepEqual([...state.failedIconUrls.keys()], ['https://example.test/kept']);
  assert.equal(saves, 1);
});

test('a concurrent failed decode cannot discard an already adopted URL for the same entry', async () => {
  const h = iconHarness();
  const first = h.run(), second = h.run();
  h.decodes[0].resolve('blob:first');
  await first;
  h.decodes[1].reject(new Error('decode failed'));
  assert.equal(await second, true);
  assert.equal(h.entry.objectUrl, 'blob:first');
  assert.deepEqual(h.deleted, []);
});

for (const cachedAt of [99, 100, 101]) {
  test(`icon reconciliation respects entries cached at ${cachedAt} against its snapshot at 100`, async () => {
    const url = "https://example.test/icon.png";
    const state = { iconCache: {} };
    const removed = [], refreshed = [];
    let saves = 0;
    const { policy } = loadFunctions(["reconcileIconCache"], {
      state, Date: { now: () => 100 }, ICON_RECONCILE_BATCH_SIZE: 4,
      getIconResponseCache: async () => ({ keys: async () => [] }),
      loadAllProfileRecords: async () => {
        state.iconCache[url] = { cachedAt, objectUrl: "blob:icon" };
        return [];
      },
      referencedRemoteIconUrls: async () => new Set([url]),
      visibleRemoteIconUrls: () => new Set([url]),
      isIconAtlasRequest: () => false,
      preserveOrRevokeEvictedIconObjectUrl: value => removed.push(value),
      queueIconRefresh: value => refreshed.push(value),
      scheduleIconCacheSave: () => saves++, reconcileIconAtlasCache: async () => {}
    });
    await policy.reconcileIconCache();
    assert.equal(Boolean(state.iconCache[url]), cachedAt >= 100);
    assert.deepEqual(removed, cachedAt < 100 ? [url] : []);
    assert.deepEqual(refreshed, cachedAt < 100 ? [url] : []);
    assert.equal(saves, cachedAt < 100 ? 1 : 0);
  });
}
