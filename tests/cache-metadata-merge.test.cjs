const test = require("node:test");
const assert = require("node:assert/strict");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");
const { mergeCacheMetadata } = require("../cache-policy.js");

const entry = (cachedAt, byteSize = 10) => ({ cachedAt, byteSize, contentType: "image/png" });
const synced = (object) => new Map(Object.entries(object));
const valid = (_key, value) => (Number.isFinite(value?.cachedAt) && value.byteSize > 0 ? value : null);

test("the newer entry wins and a tie keeps this tab's entry", () => {
  const result = mergeCacheMetadata({
    local: { older: entry(1), newer: entry(5), tied: entry(3, 11) },
    stored: { older: entry(2), newer: entry(4), tied: entry(3, 99) },
    baseline: synced({ older: 1, newer: 4, tied: 3 }),
    sanitizeEntry: valid
  });
  assert.deepEqual(result.merged, { older: entry(2), newer: entry(5), tied: entry(3, 11) });
  assert.deepEqual(result.adopted, ["older"]);
});

test("entries only another tab saved are added", () => {
  const result = mergeCacheMetadata({
    local: { mine: entry(1) }, stored: { theirs: entry(2) }, baseline: synced({}), sanitizeEntry: valid
  });
  assert.deepEqual(Object.keys(result.merged).sort(), ["mine", "theirs"]);
  assert.deepEqual(result.adopted, ["theirs"]);
});

test("an entry this tab created is kept when storage does not have it yet", () => {
  const result = mergeCacheMetadata({ local: { fresh: entry(9) }, stored: {}, sanitizeEntry: valid });
  assert.deepEqual(result.merged, { fresh: entry(9) });
  assert.deepEqual(result.dropped, []);
});

test("an entry this tab removed does not come back", () => {
  const result = mergeCacheMetadata({
    local: {}, stored: { gone: entry(2) }, baseline: synced({ gone: 2 }), sanitizeEntry: valid
  });
  assert.deepEqual(result.merged, {});
  assert.deepEqual(result.adopted, []);
});

test("another tab's newer copy of an entry this tab removed is kept", () => {
  const result = mergeCacheMetadata({
    local: {}, stored: { gone: entry(7) }, baseline: synced({ gone: 2 }), sanitizeEntry: valid
  });
  assert.deepEqual(result.merged, { gone: entry(7) });
  assert.deepEqual(result.adopted, ["gone"]);
});

test("an entry another tab removed leaves this tab unless it is refreshed or in use", () => {
  const result = mergeCacheMetadata({
    local: { removed: entry(2), refreshed: entry(8), inUse: entry(2) },
    stored: {},
    baseline: synced({ removed: 2, refreshed: 2, inUse: 2 }),
    keepKeys: ["inUse"],
    sanitizeEntry: valid
  });
  assert.deepEqual(result.dropped, ["removed"]);
  assert.deepEqual(Object.keys(result.merged).sort(), ["inUse", "refreshed"]);
});

test("malformed stored data is sanitized and never throws", () => {
  for (const stored of [null, undefined, 7, "text", ["a"], true]) {
    const result = mergeCacheMetadata({ local: { a: entry(1) }, stored, sanitizeEntry: valid });
    assert.deepEqual(result.merged, { a: entry(1) });
    assert.deepEqual(result.stored, {});
  }
  const result = mergeCacheMetadata({
    local: {},
    stored: {
      good: entry(1), noTime: { byteSize: 5 }, text: "x", nothing: null, zero: entry(1, 0),
      ["__proto__"]: entry(3)
    },
    sanitizeEntry: (key, value) => (key === "__proto__" ? null : valid(key, value))
  });
  assert.deepEqual(Object.keys(result.merged), ["good"]);
  assert.equal(Object.getPrototypeOf(result.merged), Object.prototype);
});

test("the merge leaves its inputs unchanged", () => {
  const local = { a: entry(1) };
  const stored = { a: entry(2), b: entry(3) };
  const baseline = synced({ a: 1 });
  const before = JSON.stringify([local, stored, [...baseline]]);
  mergeCacheMetadata({ local, stored, baseline, sanitizeEntry: valid });
  assert.equal(JSON.stringify([local, stored, [...baseline]]), before);
});

// Each fake tab runs the real app.js merge code with its own memory and a
// shared fake chrome.storage.local.
function createTab(storage, { visible = [] } = {}) {
  const scheduled = [];
  const warnings = [];
  const state = {
    iconCache: {}, backgroundCache: {}, backgroundDerivatives: {},
    cacheMetadataBaselines: {}, stagedIconViewUrls: new Set(),
    activeIconViewUrls: new Set(), activeIconRequests: new Map(), settings: {}
  };
  const { policy } = loadFunctions([
    "syncCacheMetadata", "saveCacheMetadata", "cacheMetadataKind", "currentBackgroundIdentities",
    "withCacheMetadataLock", "recordCacheMetadataBaseline", "recordStoredCacheMetadata",
    "iconCacheMetadata", "storageValueFingerprint", "syncExternalCacheMetadata"
  ], {
    state, mergeCacheMetadata, console: { warn: (...args) => warnings.push(args) },
    ICON_CACHE_KEY: "icons", BACKGROUND_CACHE_KEY: "backgrounds", BACKGROUND_DERIVATIVE_CACHE_KEY: "derivatives",
    MAX_ICON_CACHE_ENTRIES: 3, MAX_ICON_CACHE_BYTES: 1_000,
    BACKGROUND_UPLOAD_TYPES: new Set(["image/jpeg"]),
    storageGet: async (key) => structuredClone(storage.data[key] ?? null),
    storageSet: async (key, value) => { storage.writes.push(key); storage.data[key] = structuredClone(value); },
    isValidIconCacheEntry: (url, value) => Boolean(value && Number.isFinite(value.cachedAt) && value.byteSize > 0),
    isValidBackgroundCacheEntry: (url, value) => Boolean(value && Number.isFinite(value.cachedAt)),
    isValidBackgroundDerivativeEntry: (_id, value) => Boolean(value && Number.isFinite(value.cachedAt)),
    backgroundSourceIdentity: () => "",
    visibleRemoteIconUrls: () => new Set(visible),
    preserveOrRevokeEvictedIconObjectUrl: (url, value) => scheduled.push(["release", url, value.objectUrl]),
    scheduleIconCacheMaintenance: () => scheduled.push("maintenance"),
    trimBackgroundCache: async () => { scheduled.push("trim"); }
  });
  return { state, policy, scheduled, warnings };
}

function createStorage(data = {}) {
  return { data, writes: [] };
}

const url = (name) => `https://icons.example/${name}.png`;

test("saves from two tabs keep each other's entries", async () => {
  const storage = createStorage();
  const a = createTab(storage);
  const b = createTab(storage);
  a.state.iconCache[url("a")] = entry(1);
  b.state.iconCache[url("b")] = entry(2);

  await a.policy.saveCacheMetadata("icon");
  await b.policy.saveCacheMetadata("icon");
  assert.deepEqual(Object.keys(storage.data.icons).sort(), [url("a"), url("b")]);
  assert.ok(b.state.iconCache[url("a")], "the saving tab adopts the entry it found in storage");

  await a.policy.saveCacheMetadata("icon");
  assert.deepEqual(Object.keys(storage.data.icons).sort(), [url("a"), url("b")], "a stale tab cannot drop the other entry");
  assert.ok(a.state.iconCache[url("b")]);
});

test("a deletion this tab made is applied to storage and not resurrected by other tabs", async () => {
  const storage = createStorage({ icons: { [url("old")]: entry(1), [url("keep")]: entry(1) } });
  const a = createTab(storage);
  const b = createTab(storage);
  for (const tab of [a, b]) {
    tab.state.iconCache = structuredClone(storage.data.icons);
    tab.policy.recordStoredCacheMetadata({ icon: storage.data.icons });
  }
  delete a.state.iconCache[url("old")];
  await a.policy.saveCacheMetadata("icon");
  assert.deepEqual(Object.keys(storage.data.icons), [url("keep")]);

  // Tab b still holds the old entry and saves a new one. It must not bring the
  // removed entry back, and it learns of the removal.
  b.state.iconCache[url("new")] = entry(5);
  await b.policy.saveCacheMetadata("icon");
  assert.deepEqual(Object.keys(storage.data.icons).sort(), [url("keep"), url("new")]);
  assert.equal(b.state.iconCache[url("old")], undefined);
});

test("a stale tab's own removal is not undone by its next sync", async () => {
  const storage = createStorage({ icons: { [url("old")]: entry(1) } });
  const a = createTab(storage);
  a.state.iconCache = structuredClone(storage.data.icons);
  a.policy.recordStoredCacheMetadata({ icon: storage.data.icons });
  delete a.state.iconCache[url("old")];
  // A live update arrives before the save runs: the entry is still stored.
  await a.policy.syncCacheMetadata("icon", { write: false });
  assert.equal(a.state.iconCache[url("old")], undefined);
  await a.policy.saveCacheMetadata("icon");
  assert.deepEqual(storage.data.icons, {});
});

test("a live update adds other tabs' entries without writing", async () => {
  const storage = createStorage({ icons: { [url("theirs")]: entry(4) } });
  const a = createTab(storage);
  a.state.iconCache[url("mine")] = { ...entry(1), objectUrl: "blob:mine" };
  await a.policy.syncCacheMetadata("icon", { write: false });
  assert.deepEqual(storage.writes, []);
  assert.deepEqual(Object.keys(a.state.iconCache).sort(), [url("mine"), url("theirs")]);
  assert.equal(a.state.iconCache[url("mine")].objectUrl, "blob:mine");
});

test("a newer stored entry updates metadata in place and keeps the tab's decoded image", async () => {
  const storage = createStorage({ icons: { [url("a")]: { ...entry(9, 77), static: true } } });
  const a = createTab(storage);
  const live = { ...entry(1, 10), objectUrl: "blob:live" };
  a.state.iconCache[url("a")] = live;
  await a.policy.syncCacheMetadata("icon", { write: false });
  assert.equal(a.state.iconCache[url("a")], live);
  assert.deepEqual(live, { cachedAt: 9, byteSize: 77, contentType: "image/png", static: true, objectUrl: "blob:live" });
});

test("a live update never drops an entry this tab is displaying", async () => {
  const storage = createStorage({ icons: { [url("kept")]: entry(1) } });
  const a = createTab(storage, { visible: [url("shown")] });
  for (const name of ["shown", "idle"]) a.state.iconCache[url(name)] = { ...entry(1), objectUrl: `blob:${name}` };
  a.policy.recordStoredCacheMetadata({ icon: { [url("shown")]: entry(1), [url("idle")]: entry(1) } });
  await a.policy.syncCacheMetadata("icon", { write: false });
  assert.ok(a.state.iconCache[url("shown")], "visible entries stay");
  assert.equal(a.state.iconCache[url("idle")], undefined);
  assert.deepEqual(a.scheduled.filter((item) => item[0] === "release"), [["release", url("idle"), "blob:idle"]]);
});

test("entries from other tabs over the budget schedule the usual eviction pass", async () => {
  const stored = Object.fromEntries([1, 2, 3, 4].map((index) => [url(`n${index}`), entry(index)]));
  const storage = createStorage({ icons: stored });
  const a = createTab(storage);
  await a.policy.syncCacheMetadata("icon", { write: false });
  assert.deepEqual(a.scheduled, ["maintenance"]);
  const within = createTab(createStorage({ icons: { [url("one")]: entry(1) } }));
  await within.policy.syncCacheMetadata("icon", { write: false });
  assert.deepEqual(within.scheduled, []);
});

test("background and derivative maps merge the same way", async () => {
  const storage = createStorage({
    backgrounds: { "https://bg.example/theirs.jpg": { cachedAt: 3, byteSize: 5 } },
    derivatives: { "url:https://bg.example/theirs.jpg": { cachedAt: 3, cacheKey: "k", sourceContentType: "image/gif" } }
  });
  const a = createTab(storage);
  a.state.backgroundCache["https://bg.example/mine.jpg"] = { cachedAt: 1, byteSize: 5 };
  await a.policy.saveCacheMetadata("background");
  await a.policy.saveCacheMetadata("derivative");
  assert.deepEqual(Object.keys(storage.data.backgrounds).sort(), [
    "https://bg.example/mine.jpg", "https://bg.example/theirs.jpg"
  ]);
  assert.equal("sourceContentType" in a.state.backgroundDerivatives["url:https://bg.example/theirs.jpg"], false,
    "invalid optional provenance is stripped, as when loading");
  assert.deepEqual(a.scheduled, ["trim", "trim"]);
});

test("a failed read or write is logged and never reaches the storage alert", async () => {
  const storage = createStorage();
  const a = createTab(storage);
  a.state.iconCache[url("a")] = entry(1);
  const failing = loadFunctions(["saveCacheMetadata", "syncCacheMetadata", "cacheMetadataKind", "withCacheMetadataLock", "iconCacheMetadata", "currentBackgroundIdentities"], {
    state: a.state, mergeCacheMetadata, console: { warn: (...args) => a.warnings.push(args) },
    ICON_CACHE_KEY: "icons", BACKGROUND_CACHE_KEY: "b", BACKGROUND_DERIVATIVE_CACHE_KEY: "d",
    storageGet: async () => { throw new Error("read failed"); },
    reportStorageError: () => assert.fail("cache failures must not use the storage alert"),
    isValidIconCacheEntry: () => true, isValidBackgroundCacheEntry: () => true, isValidBackgroundDerivativeEntry: () => true,
    backgroundSourceIdentity: () => "", visibleRemoteIconUrls: () => new Set()
  });
  await failing.policy.saveCacheMetadata("icon");
  assert.equal(a.warnings.length, 1);
  assert.equal(a.warnings[0][0], "Failed to persist icon cache metadata");
  assert.equal(a.warnings[0][1].message, "read failed");
});

test("only other tabs' cache writes trigger a merge", () => {
  const syncs = [];
  const tab = createTab(createStorage());
  const harness = loadFunctions(["syncExternalCacheMetadata", "cacheMetadataKind", "currentBackgroundIdentities"], {
    state: { cacheMetadataSync: Promise.resolve() },
    ICON_CACHE_KEY: "icons", BACKGROUND_CACHE_KEY: "backgrounds", BACKGROUND_DERIVATIVE_CACHE_KEY: "derivatives",
    syncCacheMetadata: async (name, options) => { syncs.push([name, options.write]); },
    isValidIconCacheEntry: () => true, isValidBackgroundCacheEntry: () => true,
    isValidBackgroundDerivativeEntry: () => true, backgroundSourceIdentity: () => "",
    iconCacheMetadata: () => ({}), visibleRemoteIconUrls: () => new Set(), console
  });
  harness.policy.syncExternalCacheMetadata({ "liaProfilesIndex:v3": {}, backgrounds: {} });
  return harness.state.cacheMetadataSync.then(() => {
    assert.deepEqual(syncs, [["background", false]]);
    assert.equal(tab.warnings.length, 0);
    // The listener filters this tab's own writes before it calls the merge.
    assert.match(appSource, /filterExpectedLocalStorageChanges\(changes\);\s*if \(!Object\.keys\(externalChanges\)\.length\) return;\s*syncExternalCacheMetadata\(externalChanges\);/);
  });
});

test("merging takes a dedicated lock, not the profile lock", () => {
  const requests = [];
  const harness = loadFunctions(["withCacheMetadataLock"], {
    chrome: { storage: { local: {} } },
    navigator: { locks: { request: (name, operation) => { requests.push(name); return operation(); } } }
  });
  harness.policy.withCacheMetadataLock(() => 1);
  assert.deepEqual(requests, ["lia-cache-metadata"]);
});

test("orphan background responses are deleted only when stored metadata does not know them", async () => {
  const known = "https://lia-background-derivatives.invalid/v1/known";
  const sourceUrl = "https://bg.example/known.jpg";
  const orphan = "https://bg.example/orphan.jpg";
  const deleted = [];
  const run = async (storedItems) => {
    deleted.length = 0;
    const harness = loadFunctions(["reconcileBackgroundCache", "storedBackgroundMetadataKnows"], {
      state: { backgroundCache: {}, backgroundDerivatives: {} }, Date: { now: () => 100 },
      BACKGROUND_CACHE_KEY: "backgrounds", BACKGROUND_DERIVATIVE_CACHE_KEY: "derivatives",
      getBackgroundResponseCache: async () => ({
        keys: async () => [{ url: known }, { url: sourceUrl }, { url: orphan }],
        delete: async (request) => { deleted.push(request.url); }
      }),
      storageGetItems: async () => { if (storedItems instanceof Error) throw storedItems; return storedItems; },
      scheduleBackgroundCacheSave() {}, scheduleBackgroundDerivativeSave() {}, console: { warn() {} }
    });
    await harness.policy.reconcileBackgroundCache();
    return [...deleted];
  };
  assert.deepEqual(await run({
    backgrounds: { [sourceUrl]: { cachedAt: 1 } },
    derivatives: { "url:x": { cacheKey: known } }
  }), [orphan]);
  assert.deepEqual(await run({}), [known, sourceUrl, orphan]);
  assert.deepEqual(await run(new Error("storage unavailable")), [], "an unreadable store deletes nothing");
});
