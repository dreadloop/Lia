const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions } = require('./app-source-helper.cjs');
const { persistThenCommit } = require('../state-transaction.js');

test('failed configuration replacement retains committed state and schedules cleanup only for candidate assets', async () => {
  const previous = { id: 'previous', assetRefs: ['old-asset'], tiles: [] };
  const incoming = { id: 'incoming', assetRefs: ['new-asset'], tiles: [] };
  const state = { activeProfileId: previous.id, activeProfile: previous, profiles: [previous], tiles: previous.tiles };
  const baseline = structuredClone(state);
  const assets = new Map([['old-asset', 'old bytes']]);
  const cleanup = [];
  let attempted;
  const failure = Object.assign(new Error('Synthetic write failure'), { name: 'StorageError' });
  const { policy } = loadFunctions(['applyImportedConfig', 'applyImportedConfigUnlocked', 'enqueueActiveProfileSave', 'saveAllProfileRecords'], {
    editorSessionId: 0,
    state, flushNotesDraft: async () => true, profileSwitchRequestId: 0,
    clearStagedIconView() {}, activeProfileSaveOperation: Promise.resolve(),
    endStaleFadedShortcutUndo() {},
    profileSwitchStorageOperation: Promise.resolve(),
    externalizeProfilesAssets: async (_profiles, { persistPreparedAssets }) => persistPreparedAssets({ 'asset:new-asset': 'new bytes' }),
    withProfileStorageLock: operation => operation(),
    storageGetItems: async () => ({ 'profile:previous': previous }),
    prepareProfileView: profile => ({ tiles: profile.tiles }),
    profileSummaryFromRecord: profile => profile,
    scheduleProfileAssetCleanup: refs => cleanup.push(...refs),
    assertProfilesWithinStorageLimit() {}, assertProfileHasNoInlineAssets() {},
    profileIndexValue: value => value, profileRecordKey: id => `profile:${id}`,
    PROFILES_INDEX_KEY: 'index', ACTIVE_PROFILE_KEY: 'active', HOT_PROFILE_RECORD_KEY: 'hot',
    PROFILES_ENABLED_KEY: 'enabled', CONTROL_BAR_POSITION_KEY: 'position',
    AUTO_HIDE_CONTROL_BAR_KEY: 'autoHide',
    persistThenCommit,
    persistProfileStorage: async items => { attempted = items; throw failure; }
  });
  await assert.rejects(policy.applyImportedConfig({ activeProfileId: incoming.id, profiles: [incoming] }), failure);
  assert.equal(attempted.active, incoming.id);
  assert.equal(attempted['asset:new-asset'], 'new bytes');
  assert.equal(assets.has('new-asset'), false);
  assert.deepEqual(state, baseline);
  assert.equal(assets.get(previous.assetRefs[0]), 'old bytes');
  assert.deepEqual(cleanup, ['new-asset']);
});
