const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function createHarness({
  refs = [],
  durable = new Map(),
  cached = new Map(),
  storageReadError = null
} = {}) {
  const writes = [];
  const completionWrites = [];
  const cacheMatches = [];
  const harness = loadFunctions([
    "ensureReferencedProfileAssetsDurable",
    "runProfileAssetDurabilityAudit"
  ], {
    console: { warn() {} },
    PROFILE_ASSET_DURABILITY_KEY: "durability",
    referencedProfileAssetRefs: async () => new Set(refs),
    getProfileAssetCache: async () => ({
      match: async (url) => {
        cacheMatches.push(url);
        const blob = cached.get(url);
        return blob === undefined ? null : { blob: async () => blob };
      }
    }),
    profileAssetId: (ref) => ref.slice(ref.lastIndexOf(":") + 1),
    profileAssetStorageKey: (id) => `stored:${id}`,
    profileAssetRequestUrl: (id) => `cached:${id}`,
    storageGet: async (key) => {
      if (storageReadError && key.startsWith("stored:")) throw storageReadError;
      return durable.get(key);
    },
    storageSetItems: async (items) => writes.push(items),
    storageSet: async (key, value) => completionWrites.push([key, value]),
    dataUrlToBlob: (value) => ({ value }),
    blobToDataUrl: async (blob) => blob.dataUrl,
    profileAssetBlobMatchesRef: (blob, ref) => blob.ref === ref || blob.value === `valid:${ref}`
  });
  return { harness, writes, completionWrites, cacheMatches };
}

test("an empty durability audit completes without cache or storage writes", async () => {
  const { harness, writes, cacheMatches } = createHarness();

  assert.equal(await harness.policy.ensureReferencedProfileAssetsDurable(), true);
  assert.deepEqual(writes, []);
  assert.deepEqual(cacheMatches, []);
});

test("valid durable copies bypass Cache Storage", async () => {
  const ref = "lia-asset:v1:icon:one";
  const { harness, writes, cacheMatches } = createHarness({
    refs: [ref],
    durable: new Map([["stored:one", `valid:${ref}`]])
  });

  assert.equal(await harness.policy.ensureReferencedProfileAssetsDurable(), true);
  assert.deepEqual(writes, []);
  assert.deepEqual(cacheMatches, []);
});

test("invalid durable copies are repaired from valid cached copies in one batch", async () => {
  const first = "lia-asset:v1:icon:first";
  const second = "lia-asset:v1:background:second";
  const { harness, writes } = createHarness({
    refs: [first, second],
    durable: new Map([
      ["stored:first", "invalid"],
      ["stored:second", "invalid"]
    ]),
    cached: new Map([
      ["cached:first", { ref: first, dataUrl: "repaired:first" }],
      ["cached:second", { ref: second, dataUrl: "repaired:second" }]
    ])
  });

  assert.equal(await harness.policy.ensureReferencedProfileAssetsDurable(), true);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [{
    "stored:first": "repaired:first",
    "stored:second": "repaired:second"
  }]);
});

test("missing, invalid, and failed assets keep the audit incomplete while valid repairs persist", async () => {
  const repaired = "lia-asset:v1:icon:repaired";
  const missing = "lia-asset:v1:icon:missing";
  const invalid = "lia-asset:v1:icon:invalid";
  const { harness, writes } = createHarness({
    refs: [repaired, missing, invalid],
    cached: new Map([
      ["cached:repaired", { ref: repaired, dataUrl: "repaired:data" }],
      ["cached:invalid", { ref: "different", dataUrl: "invalid:data" }]
    ])
  });

  assert.equal(await harness.policy.ensureReferencedProfileAssetsDurable(), false);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [{ "stored:repaired": "repaired:data" }]);

  const failed = createHarness({ refs: [repaired], storageReadError: new Error("read failed") });
  assert.equal(await failed.harness.policy.ensureReferencedProfileAssetsDurable(), false);
  assert.deepEqual(failed.writes, []);
});

test("the completion key is written only after a complete audit", async () => {
  const complete = createHarness();
  await complete.harness.policy.runProfileAssetDurabilityAudit();
  assert.deepEqual(complete.completionWrites, [["durability", true]]);

  const incomplete = createHarness({ refs: ["lia-asset:v1:icon:missing"] });
  await incomplete.harness.policy.runProfileAssetDurabilityAudit();
  assert.deepEqual(incomplete.completionWrites, []);
});
