const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions } = require('./app-source-helper.cjs');
const { selectUnreferencedAssetRefs } = require('../cache-policy.js');

function harness() {
  const index = [{ id: 'a', assetRefs: ['asset:shared'] }, { id: 'b', assetRefs: [] }];
  const records = {
    'profile:a': { id: 'a', settings: { bgVal: 'asset:shared' }, tiles: [] },
    'profile:b': { id: 'b', settings: {}, tiles: [{ image: 'asset:record-only' }] }
  };
  const state = { settings: { bgVal: 'asset:preview' }, tiles: [],
    stagedProfileAssetRefs: new Set(['asset:staged']), backgroundDerivatives: {},
    profileAssetObjectUrls: new Map() };
  const removed = [], cachedDeletes = [];
  let reads = 0;
  const controls = { complete: true, onRead() {} };
  const store = new Map();
  const context = loadFunctions([
    'referencedProfileAssetRefs', 'cleanupProfileAssets', 'removeUnreferencedProfileAssets',
    'sanitizeProfileAssetCleanupList', 'updateProfileAssetCleanupList',
    'recordProfileAssetCleanupCandidates', 'forgetProfileAssetCleanupCandidates',
    'processPersistedProfileAssetCleanup', 'scheduleProfileAssetCleanup',
    'undoAssetRefs', 'pendingUndoAssetRefs'
  ], {
    state, PROFILES_INDEX_KEY: 'index',
    pendingShortcutDeletion: { entries: [{ tile: { image: 'asset:undo' } }] },
    PROFILE_ASSET_CLEANUP_KEY: 'cleanup', MAX_PROFILE_ASSET_CLEANUP_CANDIDATES: 4,
    console: { warn() {} }, setTimeout: callback => callback,
    storageGet: async key => {
      if (key === 'cleanup') return store.get(key) ?? null;
      controls.onRead(++reads);
      return index;
    },
    storageSet: async (key, value) => { store.set(key, JSON.parse(JSON.stringify(value))); },
    storageRemove: async key => { store.delete(key); },
    storageGetItems: async () => records,
    normalizeProfilesIndex: value => value, profilesIndexIsComplete: () => controls.complete,
    profileRecordKey: id => `profile:${id}`, isProfileAssetRef: value => typeof value === 'string' && value.startsWith('asset:'),
    selectUnreferencedAssetRefs,
    withProfileStorageLock: operation => operation(),
    getProfileAssetCache: async () => ({ delete: async key => cachedDeletes.push(key) }),
    profileAssetRequestUrl: id => id, profileAssetId: ref => ref,
    profileAssetStorageKey: id => id, storageRemoveItems: async keys => removed.push(...keys),
    deleteBackgroundResponses: async () => {}, scheduleBackgroundDerivativeSave() {},
    URL: { revokeObjectURL() {} }
  });
  state.profileAssetCleanupCandidates = new Set();
  return Object.assign(context, { state, records, removed, cachedDeletes, controls, store, index });
}

test('cleanup preserves stored, shared, preview, staged, and Undo references', async () => {
  const h = harness();
  const candidates = ['asset:shared', 'asset:record-only', 'asset:preview', 'asset:staged', 'asset:undo', 'asset:orphan'];
  await h.policy.cleanupProfileAssets(candidates);
  assert.deepEqual(h.removed, ['asset:orphan']);
  assert.deepEqual(h.cachedDeletes, ['asset:orphan']);
});

test('cleanup retains a persisted background candidate until its stored reference is replaced', async () => {
  const h = harness();
  h.records['profile:b'].settings.bgVal = 'asset:new';
  await h.policy.cleanupProfileAssets(['asset:new']);
  assert.deepEqual(h.removed, []);
  assert.deepEqual(h.cachedDeletes, []);

  h.records['profile:b'].settings.bgVal = 'asset:replacement';
  await h.policy.cleanupProfileAssets(['asset:new']);
  assert.deepEqual(h.removed, ['asset:new']);
  assert.deepEqual(h.cachedDeletes, ['asset:new']);
});

test('a reference restored before the confirming read is not deleted', async () => {
  const h = harness();
  h.controls.onRead = count => { if (count === 2) h.records['profile:b'].tiles.push({ image: 'asset:restored' }); };
  await h.policy.cleanupProfileAssets(['asset:restored']);
  assert.deepEqual(h.removed, []);
});

for (const damage of ['index', 'record']) {
  test(`incomplete ${damage} prevents uploaded-asset deletion`, async () => {
    const h = harness();
    if (damage === 'index') h.controls.complete = false;
    else delete h.records['profile:b'];
    await assert.rejects(h.policy.cleanupProfileAssets(['asset:orphan']), /incomplete/);
    assert.deepEqual(h.removed, []);
    assert.deepEqual(h.cachedDeletes, []);
  });
}

test('a current-page owner adopted during cache deletion protects the durable original', async () => {
  const h = harness();
  h.getProfileAssetCache = async () => ({ delete: async () => {
    h.state.stagedProfileAssetRefs.add('asset:adopted');
  } });
  await h.policy.cleanupProfileAssets(['asset:adopted']);
  assert.deepEqual(h.removed, []);
});

test('uploaded cleanup keeps the writer lock until durable deletion completes', async () => {
  const h = harness();
  let locked = false;
  h.withProfileStorageLock = async operation => {
    locked = true;
    try { return await operation(); } finally { locked = false; }
  };
  const read = h.storageGet;
  h.storageGet = async (...args) => { assert.equal(locked, true); return read(...args); };
  h.getProfileAssetCache = async () => ({ delete: async () => assert.equal(locked, true) });
  h.storageRemoveItems = async keys => { assert.equal(locked, true); h.removed.push(...keys); };
  await h.policy.cleanupProfileAssets(['asset:orphan']);
  assert.deepEqual(h.removed, ['asset:orphan']);
  assert.equal(locked, false);
});

const plain = value => JSON.parse(JSON.stringify(value));

test('recording deduplicates, moves repeats to the newest position, and drops the oldest past the cap', async () => {
  const h = harness();
  await h.policy.recordProfileAssetCleanupCandidates(['asset:1', 'asset:2', 'asset:1']);
  assert.deepEqual(plain(h.store.get('cleanup')), ['asset:1', 'asset:2']);
  await h.policy.recordProfileAssetCleanupCandidates(['asset:1']);
  assert.deepEqual(plain(h.store.get('cleanup')), ['asset:2', 'asset:1']);
  await h.policy.recordProfileAssetCleanupCandidates(['asset:3', 'asset:4', 'asset:5']);
  assert.deepEqual(plain(h.store.get('cleanup')), ['asset:1', 'asset:3', 'asset:4', 'asset:5']);
});

test('a stored list is untrusted: non-arrays and invalid refs are ignored', async () => {
  const h = harness();
  h.store.set('cleanup', { 0: 'asset:1' });
  await h.policy.recordProfileAssetCleanupCandidates(['asset:2']);
  assert.deepEqual(plain(h.store.get('cleanup')), ['asset:2']);
  h.store.set('cleanup', ['asset:1', 7, null, 'not-a-ref', 'asset:1']);
  await h.policy.recordProfileAssetCleanupCandidates(['asset:3']);
  assert.deepEqual(plain(h.store.get('cleanup')), ['asset:1', 'asset:3']);
});

test('scheduling records valid refs immediately, without waiting for idle time', async () => {
  const h = harness();
  h.setTimeout = () => {};
  h.policy.scheduleProfileAssetCleanup(['asset:1', 'bogus', 'asset:1']);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(plain(h.store.get('cleanup')), ['asset:1']);
  assert.deepEqual([...h.state.profileAssetCleanupCandidates], ['asset:1']);
});

test('in-memory cleanup removes deleted and still-referenced refs from the list but not unrelated ones', async () => {
  const h = harness();
  h.store.set('cleanup', ['asset:orphan', 'asset:shared', 'asset:other']);
  await h.policy.cleanupProfileAssets(['asset:orphan', 'asset:shared']);
  assert.deepEqual(h.removed, ['asset:orphan']);
  assert.deepEqual(plain(h.store.get('cleanup')), ['asset:other']);
});

test('processing the persisted list deletes orphans and drops referenced refs', async () => {
  const h = harness();
  h.store.set('cleanup', ['asset:orphan', 'asset:shared', 'asset:record-only', 'asset:staged']);
  await h.policy.processPersistedProfileAssetCleanup();
  assert.deepEqual(h.removed, ['asset:orphan']);
  assert.equal(h.store.has('cleanup'), false);
});

test('an empty persisted list takes no cleanup action', async () => {
  const h = harness();
  let locked = 0;
  h.withProfileStorageLock = operation => { locked += 1; return operation(); };
  await h.policy.processPersistedProfileAssetCleanup();
  assert.equal(locked, 0);
  assert.deepEqual(h.removed, []);
});

for (const damage of ['index', 'record']) {
  test(`an incomplete ${damage} keeps the persisted list for a later load`, async () => {
    const h = harness();
    h.store.set('cleanup', ['asset:orphan']);
    if (damage === 'index') h.controls.complete = false;
    else delete h.records['profile:b'];
    await assert.rejects(h.policy.processPersistedProfileAssetCleanup(), /incomplete/);
    assert.deepEqual(h.removed, []);
    assert.deepEqual(plain(h.store.get('cleanup')), ['asset:orphan']);
  });
}

test('a failed deletion keeps the persisted list so the next load retries', async () => {
  const h = harness();
  h.store.set('cleanup', ['asset:orphan']);
  h.storageRemoveItems = async () => { throw new Error('Synthetic removal failure'); };
  await assert.rejects(h.policy.processPersistedProfileAssetCleanup(), /Synthetic removal failure/);
  assert.deepEqual(plain(h.store.get('cleanup')), ['asset:orphan']);
});

test('a ref held by the pending Undo stays listed so a closed page still cleans up', async () => {
  const h = harness();
  h.store.set('cleanup', ['asset:undo', 'asset:orphan']);
  await h.policy.cleanupProfileAssets(['asset:undo', 'asset:orphan']);
  assert.deepEqual(h.removed, ['asset:orphan']);
  assert.deepEqual(plain(h.store.get('cleanup')), ['asset:undo']);

  h.pendingShortcutDeletion = null;
  await h.policy.processPersistedProfileAssetCleanup();
  assert.deepEqual(h.removed, ['asset:orphan', 'asset:undo']);
  assert.equal(h.store.has('cleanup'), false);
});

test('a ref referenced by storage is never deleted by the persisted pass', async () => {
  const h = harness();
  h.store.set('cleanup', ['asset:record-only']);
  await h.policy.processPersistedProfileAssetCleanup();
  assert.deepEqual(h.removed, []);
  assert.deepEqual(h.cachedDeletes, []);
});

test('list reads and writes happen inside the writers lock during cleanup', async () => {
  const h = harness();
  h.store.set('cleanup', ['asset:orphan']);
  let locked = false;
  h.withProfileStorageLock = async operation => {
    locked = true;
    try { return await operation(); } finally { locked = false; }
  };
  const read = h.storageGet, write = h.storageSet, remove = h.storageRemove;
  h.storageGet = async key => { assert.equal(locked, true); return read(key); };
  h.storageSet = async (...args) => { assert.equal(locked, true); return write(...args); };
  h.storageRemove = async key => { assert.equal(locked, true); return remove(key); };
  await h.policy.cleanupProfileAssets();
  assert.deepEqual(h.removed, ['asset:orphan']);
  await h.policy.recordProfileAssetCleanupCandidates(['asset:later']);
  assert.deepEqual(plain(h.store.get('cleanup')), ['asset:later']);
});

test('a failed list write is logged, not reported, and does not fail the action', async () => {
  const h = harness();
  const warnings = [];
  h.console = { warn: (...args) => warnings.push(args) };
  h.reportStorageError = () => assert.fail('list failures must not use the storage alert');
  h.storageSet = async () => { throw new Error('Synthetic list failure'); };
  h.setTimeout = () => {};
  h.policy.scheduleProfileAssetCleanup('asset:orphan');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(warnings.length, 1);
  assert.deepEqual([...h.state.profileAssetCleanupCandidates], ['asset:orphan']);
});
