const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function objectUrlHarness(reads) {
  const revoked = [];
  let created = 0;
  const state = {
    profileAssetObjectUrls: new Map(),
    profileAssetObjectUrlPromises: new Map(),
    profileAssetObjectUrlGeneration: 0
  };
  const harness = loadFunctions(
    ["getProfileAssetObjectUrl", "releaseProfileAssetObjectUrls"],
    {
      state,
      readProfileAssetBlob: () => reads.shift().promise,
      isSupportedStaticIconBytes: () => true,
      normalizeIconBlob: async (blob) => blob,
      MAX_STORED_ASSET_ICON_READ_BYTES: 750_000,
      namedError: (name, message) => Object.assign(new Error(message), { name }),
      URL: {
        createObjectURL: () => `blob:uploaded-${++created}`,
        revokeObjectURL: (url) => revoked.push(url)
      }
    }
  );
  return { harness, revoked, state };
}

function validBlob() {
  return {
    type: "image/png",
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer
  };
}

test("page teardown revokes a late uploaded-icon URL instead of retaining it", async () => {
  const read = deferred();
  const { harness, revoked, state } = objectUrlHarness([read]);
  const loading = harness.policy.getProfileAssetObjectUrl("lia-asset:v1:late:3");

  harness.policy.releaseProfileAssetObjectUrls();
  read.resolve(validBlob());

  await assert.rejects(loading, { name: "AbortError" });
  assert.deepEqual(revoked, ["blob:uploaded-1"]);
  assert.equal(state.profileAssetObjectUrls.size, 0);
  assert.equal(state.profileAssetObjectUrlPromises.size, 0);
});

test("an obsolete load cannot delete a newer shared promise for the same ref", async () => {
  const oldRead = deferred();
  const newRead = deferred();
  const { harness, state } = objectUrlHarness([oldRead, newRead]);
  const ref = "lia-asset:v1:shared:3";
  const oldLoad = harness.policy.getProfileAssetObjectUrl(ref);

  harness.policy.releaseProfileAssetObjectUrls();
  const newLoad = harness.policy.getProfileAssetObjectUrl(ref);
  const newSharedPromise = state.profileAssetObjectUrlPromises.get(ref);
  oldRead.resolve(validBlob());
  await assert.rejects(oldLoad, { name: "AbortError" });
  assert.equal(state.profileAssetObjectUrlPromises.get(ref), newSharedPromise);

  newRead.resolve(validBlob());
  assert.equal(await newLoad, "blob:uploaded-2");
  assert.equal(state.profileAssetObjectUrls.get(ref), "blob:uploaded-2");
  assert.equal(state.profileAssetObjectUrlPromises.size, 0);
});

test("unused uploaded URLs are revoked while active staged and open-editor refs survive", () => {
  const activeRef = "lia-asset:v1:active:1";
  const backgroundRef = "lia-asset:v1:background:1";
  const stagedRef = "lia-asset:v1:staged:1";
  const editorRef = "lia-asset:v1:editor:1";
  const closedRef = "lia-asset:v1:closed:1";
  const unusedRef = "lia-asset:v1:unused:1";
  const refs = [activeRef, backgroundRef, stagedRef, editorRef, closedRef, unusedRef];
  const revoked = [];
  const state = {
    settings: { bgVal: backgroundRef },
    tiles: [{ image: activeRef }],
    stagedProfileAssetRefs: new Set([stagedRef]),
    profileAssetObjectUrls: new Map(refs.map((ref) => [ref, `blob:${ref}`]))
  };
  const elements = [
    {
      isConnected: true,
      dataset: { profileAssetRef: editorRef },
      closest: (selector) => selector === "dialog" ? { open: true } : null
    },
    {
      isConnected: true,
      dataset: { profileAssetRef: closedRef },
      closest: (selector) => selector === "dialog" ? { open: false } : null
    }
  ];
  const harness = loadFunctions(
    [
      "profileAssetRefIsNeeded",
      "releaseProfileAssetObjectUrlIfUnused",
      "releaseInactiveProfileAssetObjectUrls"
    ],
    {
      state,
      isProfileAssetRef: (value) => /^lia-asset:v1:/.test(value),
      document: { querySelectorAll: () => elements },
      URL: { revokeObjectURL: (url) => revoked.push(url) }
    }
  );

  harness.policy.releaseInactiveProfileAssetObjectUrls();

  assert.deepEqual(Array.from(state.profileAssetObjectUrls.keys()), [
    activeRef,
    backgroundRef,
    stagedRef,
    editorRef
  ]);
  assert.deepEqual(revoked, [`blob:${closedRef}`, `blob:${unusedRef}`]);
});

for (const failureAt of ['match', 'body']) {
  test(`uploaded assets read their durable copy after a cache ${failureAt} failure`, async () => {
    const blob = new Blob(['image'], { type: 'image/png' });
    let reads = 0;
    const { policy } = loadFunctions(['readProfileAssetBlob'], {
      profileAssetId: () => 'uploaded',
      profileAssetRequestUrl: id => `https://assets.invalid/${id}`,
      profileAssetStorageKey: id => `asset:${id}`,
      getProfileAssetCache: async () => ({ match: async () => {
        if (failureAt === 'match') throw new Error('cache unavailable');
        return { blob: async () => { throw new Error('cache body unavailable'); } };
      } }),
      storageGet: async () => { reads++; return 'durable image'; },
      dataUrlToBlob: () => blob,
      profileAssetBlobMatchesRef: value => value === blob,
      cacheProfileAssetBlob: async () => { throw new Error('cache unavailable'); },
      console: { warn() {} }
    });
    assert.equal(await policy.readProfileAssetBlob('uploaded-ref'), blob);
    assert.equal(reads, 1);
  });
}
