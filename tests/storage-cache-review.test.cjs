const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

test("preview reads retain valid records when another record contains malformed JSON", async () => {
  const records = new Map([["broken", "{"], ["valid", '{"id":"saved"}']]);
  const warnings = [];
  const { policy } = loadFunctions(["storageGetItems"], {
    localStorage: { getItem: key => records.get(key) ?? null },
    console: { warn: message => warnings.push(message) }
  });
  const result = await policy.storageGetItems(["broken", "valid", "missing"]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { valid: { id: "saved" } });
  assert.equal(warnings.length, 1);
  assert.equal(records.get("broken"), "{");
});

test("preview writes preserve quota identity as a StorageError cause", async () => {
  const cause = new DOMException("Speicher voll", "QuotaExceededError");
  const { policy } = loadFunctions(["storageSetItems"], {
    localStorage: { setItem: () => { throw cause; } }
  });
  await assert.rejects(policy.storageSetItems({ saved: true }), error => {
    assert.equal(error.name, "StorageError");
    assert.equal(error.cause, cause);
    return true;
  });
});

test("preview batches serialize all values before replacing stored records", async () => {
  const writes = [];
  const { policy } = loadFunctions(["storageSetItems"], {
    localStorage: { setItem: (key, value) => writes.push([key, value]) }
  });
  const circular = {};
  circular.self = circular;
  await assert.rejects(policy.storageSetItems({ valid: true, invalid: circular }), { name: "TypeError" });
  assert.deepEqual(writes, []);
  await policy.storageSetItems({ valid: true });
  assert.deepEqual(writes, [["valid", "true"]]);
});

test("unsupported notification values remain external without stopping other notifications", () => {
  const { policy } = loadFunctions([
    "trackExpectedLocalStorageChange", "filterExpectedLocalStorageChanges",
    "storageChangeFingerprint", "storageValueFingerprint"
  ], { expectedLocalStorageChanges: new Map(), LOCAL_STORAGE_CHANGE_TTL_MS: 1000 });
  const circular = {};
  circular.self = circular;
  policy.trackExpectedLocalStorageChange("circular", circular);
  policy.trackExpectedLocalStorageChange("bigint", 1n);
  policy.trackExpectedLocalStorageChange("valid", { name: "Saved" });
  const changes = {
    circular: { newValue: circular }, bigint: { newValue: 1n },
    valid: { newValue: { name: "Saved" } }, external: { newValue: true }
  };
  const external = policy.filterExpectedLocalStorageChanges(changes);
  assert.deepEqual(Object.keys(external), ["circular", "bigint", "external"]);
  assert.equal(external.circular, changes.circular);
  assert.equal(external.bigint, changes.bigint);
});

test("an external candidate holds the shared storage lock across its index and canonical record reads", async () => {
  let locked = false;
  const reads = [];
  const profile = { id: "active", name: "Current" };
  const { policy } = loadFunctions(["loadExternalProfileStateCandidate"], {
    PROFILES_INDEX_KEY: "index", ACTIVE_PROFILE_KEY: "active",
    withProfileStorageLock: async operation => {
      assert.equal(locked, false);
      locked = true;
      try { return await operation(); } finally { locked = false; }
    },
    storageGetItems: async keys => {
      assert.equal(locked, true);
      reads.push([...keys]);
      return { index: [{ id: "active", name: "Current" }], active: "active" };
    },
    storageGet: async key => { assert.equal(locked, true); reads.push(key); return profile; },
    profileRecordKey: id => `profile:${id}`,
    normalizeProfilesIndex: index => index,
    profilesIndexIsComplete: () => true,
    profileIndexFingerprint: () => "index-baseline",
    sanitizeProfileRecord: raw => raw,
    profileSummaryFromRecord: raw => ({ id: raw.id, name: raw.name })
  });
  const candidate = await policy.loadExternalProfileStateCandidate();
  assert.equal(candidate.activeProfile, profile);
  assert.equal(candidate.indexBaseline, "index-baseline");
  assert.deepEqual(reads, [["index", "active"], "profile:active"]);
  assert.equal(locked, false);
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

test("background reconciliation keeps a derivative adopted while a previous orphan deletion yields", async () => {
  const derivativeKey = "https://lia-background-derivatives.invalid/v1/new";
  const state = { backgroundCache: {}, backgroundDerivatives: {} };
  const deleted = [];
  const { policy } = loadFunctions(["reconcileBackgroundCache"], {
    state, Date: { now: () => 100 },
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
    state, Date: { now: () => 100 },
    getBackgroundResponseCache: async () => ({
      keys: async () => [{ url: derivativeKey }], delete: async request => deleted.push(request.url)
    }), scheduleBackgroundCacheSave() {}, scheduleBackgroundDerivativeSave() {}
  });
  await policy.reconcileBackgroundCache();
  assert.equal(state.backgroundCache[source], undefined);
  assert.ok(state.backgroundDerivatives[`url:${source}`]);
  assert.deepEqual(deleted, []);
});

for (const bgType of ["upload", "url"]) {
  test(`a cached ${bgType} derivative keeps the profile's validated background color hint`, async () => {
    const bgVal = bgType === "upload" ? "lia-asset:v1:test:8" : "https://example.test/source.png";
    const state = { backgroundPreloadRequestId: 0, backgroundCache: { [bgVal]: {} } };
    const { policy } = loadFunctions(["preloadActiveBackground"], {
      state, releasePreloadedBackground() {},
      isProfileAssetRef: () => true, backgroundSourceIdentity: () => `${bgType}:${bgVal}`,
      backgroundCacheKey: value => value, currentBackgroundDerivativeRequirement: () => ({}),
      readBackgroundDerivative: async () => ({ objectUrl: "blob:derivative", colorHint: "" })
    });
    await policy.preloadActiveBackground({ bgType, bgVal, bgColorHint: "#123456" });
    assert.equal(state.preloadedBackground.colorHint, "#123456");
    assert.equal(state.preloadedBackground.objectUrl, "blob:derivative");
  });
}

test("an icon cache write failure logs once, releases its decoded replacement, and keeps the last valid icon", async () => {
  const url = "https://example.test/icon.png";
  const previous = { objectUrl: "blob:previous" };
  const state = {
    activeIconRequests: new Map(), iconCache: { [url]: previous },
    failedIconUrls: new Map(), remoteIconElements: new Map(), transientIconObjectUrls: new Map()
  };
  const warnings = [], revoked = [];
  const failure = new Error("cache unavailable");
  const blob = new Blob([new Uint8Array([1])], { type: "image/png" });
  const { policy } = loadFunctions(["refreshIconCache"], {
    state, AbortController, Response,
    connectedFeaturesEnabled: () => true, iconRequestIsCurrent: () => true,
    setTimeout: () => 1, clearTimeout() {}, ICON_FETCH_TIMEOUT_MS: 100,
    MAX_ICON_SOURCE_BYTES: 100, MAX_STORED_ICON_BYTES: 100,
    SUPPORTED_ICON_TYPES: new Set(["image/png"]), ICON_CACHE_BYTE_SIZE_HEADER: "size",
    fetchRemote: async () => new Response(blob), readLimitedImageBlob: async () => blob,
    isSupportedStaticIconBytes: () => true, normalizeIconBlob: async () => blob,
    decodeIconBlob: async () => "blob:replacement",
    getIconResponseCache: async () => ({ put: async () => { throw failure; } }),
    URL: { revokeObjectURL: value => revoked.push(value) },
    console: { warn: (...args) => warnings.push(args) }, scheduleFailedIconUrlsSave() {}
  });
  assert.equal(await policy.refreshIconCache({ url }), "failed");
  assert.equal(state.iconCache[url], previous);
  assert.deepEqual(revoked, ["blob:replacement"]);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][1], failure);
  assert.equal(state.activeIconRequests.size, 0);
});
