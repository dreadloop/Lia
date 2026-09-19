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
