const test = require("node:test");
const assert = require("node:assert/strict");
const {
  selectIconEvictions,
  selectUnreferencedAssetRefs
} = require("../cache-policy.js");

test("uploaded assets are deleted only when explicitly nominated and unreferenced", () => {
  assert.deepEqual(
    selectUnreferencedAssetRefs(["removed", "shared", "removed"], new Set(["shared", "other"])),
    ["removed"]
  );
});

test("icon limits never evict an icon still referenced by a profile", () => {
  const entries = {
    protectedOldest: { cachedAt: 1, byteSize: 6 },
    unusedOld: { cachedAt: 2, byteSize: 6 },
    unusedNew: { cachedAt: 3, byteSize: 6 }
  };

  assert.deepEqual(
    selectIconEvictions(entries, new Set(["protectedOldest"]), 2, 12),
    ["unusedOld"]
  );
});

test("icon limits become soft when every remaining icon is referenced", () => {
  const entries = {
    first: { cachedAt: 1, byteSize: 8 },
    second: { cachedAt: 2, byteSize: 8 }
  };

  assert.deepEqual(
    selectIconEvictions(entries, new Set(["first", "second"]), 1, 8),
    []
  );
});

test("unreferenced icon eviction is oldest-first", () => {
  const entries = {
    newest: { cachedAt: 30, byteSize: 4 },
    oldest: { cachedAt: 10, byteSize: 4 },
    middle: { cachedAt: 20, byteSize: 4 }
  };

  assert.deepEqual(
    selectIconEvictions(entries, new Set(), 1, 100),
    ["oldest", "middle"]
  );
});
