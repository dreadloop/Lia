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

test("unreferenced icons are evicted before inactive-profile icons", () => {
  const entries = {
    inactiveOldest: { cachedAt: 1, byteSize: 6 },
    unusedNewer: { cachedAt: 2, byteSize: 6 },
    inactiveNewest: { cachedAt: 3, byteSize: 6 }
  };

  assert.deepEqual(
    selectIconEvictions(entries, {
      referencedUrls: new Set(["inactiveOldest", "inactiveNewest"]),
      maxEntries: 2,
      maxBytes: 12
    }),
    ["unusedNewer"]
  );
});

test("inactive-profile icons are evicted before active-profile icons", () => {
  const entries = {
    activeOldest: { cachedAt: 1, byteSize: 8 },
    inactiveNewer: { cachedAt: 2, byteSize: 8 }
  };

  assert.deepEqual(
    selectIconEvictions(entries, {
      referencedUrls: new Set(["activeOldest", "inactiveNewer"]),
      protectedUrls: new Set(["activeOldest"]),
      maxEntries: 1,
      maxBytes: 8
    }),
    ["inactiveNewer"]
  );
});

test("the hard icon limit evicts the oldest active entry when necessary", () => {
  const entries = {
    oldest: { cachedAt: 10, byteSize: 8 },
    newest: { cachedAt: 20, byteSize: 8 }
  };

  assert.deepEqual(
    selectIconEvictions(entries, {
      referencedUrls: new Set(Object.keys(entries)),
      protectedUrls: new Set(Object.keys(entries)),
      maxEntries: 1,
      maxBytes: 8
    }),
    ["oldest"]
  );
});

test("icon eviction is oldest-first within the same priority", () => {
  const entries = {
    newest: { cachedAt: 30, byteSize: 4 },
    oldest: { cachedAt: 10, byteSize: 4 },
    middle: { cachedAt: 20, byteSize: 4 }
  };

  assert.deepEqual(
    selectIconEvictions(entries, {
      maxEntries: 1,
      maxBytes: 100
    }),
    ["oldest", "middle"]
  );
});

test("the byte ceiling is enforced even when the entry ceiling has room", () => {
  const entries = {
    oldest: { cachedAt: 10, byteSize: 6 },
    newest: { cachedAt: 20, byteSize: 6 }
  };

  assert.deepEqual(
    selectIconEvictions(entries, {
      maxEntries: 10,
      maxBytes: 6
    }),
    ["oldest"]
  );
});

test("an in-flight replacement is temporarily excluded from eviction", () => {
  const entries = {
    replacing: { cachedAt: 1, byteSize: 8 },
    removable: { cachedAt: 2, byteSize: 8 }
  };

  assert.deepEqual(
    selectIconEvictions(entries, {
      excludedUrls: new Set(["replacing"]),
      maxEntries: 1,
      maxBytes: 8
    }),
    ["removable"]
  );
});
