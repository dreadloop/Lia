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
  const context = loadFunctions(['referencedProfileAssetRefs', 'cleanupProfileAssets'], {
    state, PROFILES_INDEX_KEY: 'index', pendingShortcutDeletion: { tile: { image: 'asset:undo' } },
    storageGet: async () => { controls.onRead(++reads); return index; },
    storageGetItems: async () => records,
    normalizeProfilesIndex: value => value, profilesIndexIsComplete: () => controls.complete,
    profileRecordKey: id => `profile:${id}`, isProfileAssetRef: value => typeof value === 'string' && value.startsWith('asset:'),
    selectUnreferencedAssetRefs,
    getProfileAssetCache: async () => ({ delete: async key => cachedDeletes.push(key) }),
    profileAssetRequestUrl: id => id, profileAssetId: ref => ref,
    profileAssetStorageKey: id => id, storageRemoveItems: async keys => removed.push(...keys),
    deleteBackgroundResponses: async () => {}, scheduleBackgroundDerivativeSave() {},
    URL: { revokeObjectURL() {} }
  });
  return { ...context, state, records, removed, cachedDeletes, controls };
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
