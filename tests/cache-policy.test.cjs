const test = require("node:test");
const assert = require("node:assert/strict");
const {
  planIconAtlas,
  selectIconAtlasEvictions,
  selectIconEvictions,
  selectUnreferencedAssetRefs
} = require("../cache-policy.js");

function atlasEntries(count) {
  return Object.fromEntries(Array.from({ length: count }, (_, index) => [
    `https://example.invalid/${index}.png`,
    { cachedAt: index + 1, byteSize: 100 + index, contentType: "image/png", static: true }
  ]));
}

test("icon atlas planning is deterministic and preserves first URL order", () => {
  const entries = atlasEntries(16);
  const urls = [...Object.keys(entries), Object.keys(entries)[0]];
  const plan = planIconAtlas(urls, entries, { iconSize: 100, pixelRatio: 2 });
  assert.equal(plan.eligible, true);
  assert.equal(plan.cellSize, 224);
  assert.equal(plan.columns, 4);
  assert.equal(plan.rows, 4);
  assert.equal(plan.width, 896);
  assert.equal(plan.height, 896);
  assert.equal(plan.cells.length, 16);
  assert.equal(plan.cells[0].url, urls[0]);
  assert.equal(plan.fingerprintInput, planIconAtlas(urls, entries, {
    iconSize: 100,
    pixelRatio: 2
  }).fingerprintInput);
});

test("icon atlas planning rejects small, untrusted, dense, and oversized views", () => {
  const small = atlasEntries(15);
  assert.equal(planIconAtlas(Object.keys(small), small, { iconSize: 100, pixelRatio: 2 }).reason, "too-few-icons");
  const entries = atlasEntries(16);
  entries[Object.keys(entries)[0]].static = false;
  assert.equal(planIconAtlas(Object.keys(entries), entries, { iconSize: 100, pixelRatio: 2 }).reason, "too-few-icons");
  assert.equal(planIconAtlas(Object.keys(atlasEntries(16)), atlasEntries(16), {
    iconSize: 200,
    pixelRatio: 3
  }).reason, "unsupported-density");
  assert.equal(planIconAtlas(Object.keys(atlasEntries(16)), atlasEntries(16), {
    iconSize: 193,
    pixelRatio: 2
  }).reason, "unsupported-density");
  assert.equal(planIconAtlas(Object.keys(atlasEntries(100)), atlasEntries(100), {
    iconSize: 384,
    pixelRatio: 1,
    maxPixels: 1_000_000
  }).reason, "atlas-too-large");
});

test("atlas eviction removes old disposable entries before protected ones", () => {
  const entries = [
    { key: "active", createdAt: 1, byteSize: 6 },
    { key: "old", createdAt: 2, byteSize: 6 },
    { key: "valid", createdAt: 3, byteSize: 6 },
    { key: "stale", createdAt: 4, byteSize: 6 }
  ];
  assert.deepEqual(selectIconAtlasEvictions(entries, {
    protectedKeys: ["active"],
    validKeys: ["valid"],
    maxEntries: 2,
    maxBytes: 12
  }), ["old", "stale"]);
});

test("atlas eviction applies each supplied limit independently", () => {
  const entries = [
    { key: "old", createdAt: 1, byteSize: 6 },
    { key: "new", createdAt: 2, byteSize: 6 }
  ];
  assert.deepEqual(selectIconAtlasEvictions(entries), []);
  assert.deepEqual(selectIconAtlasEvictions(entries, { maxEntries: 1 }), ["old"]);
  assert.deepEqual(selectIconAtlasEvictions(entries, { maxBytes: 6 }), ["old"]);
  assert.deepEqual(selectIconAtlasEvictions(entries, { maxEntries: NaN, maxBytes: Infinity }), []);
  assert.deepEqual(selectIconAtlasEvictions(entries, { maxEntries: 0 }), ["old", "new"]);
});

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

test("malformed eviction timestamps sort deterministically as oldest", () => {
  assert.deepEqual(selectIconEvictions({
    valid: { cachedAt: 20, byteSize: 4 },
    malformed: { cachedAt: "yesterday", byteSize: 4 }
  }, { maxEntries: 1, maxBytes: 100 }), ["malformed"]);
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
