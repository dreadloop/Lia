const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions } = require('./app-source-helper.cjs');
const { imageDimensionsWithinLimit, isIco, isStaticPng, isStaticWebp } = require('../image-policy.js');
const { persistThenCommit } = require('../state-transaction.js');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64');
const dataUrl = `data:image/png;base64,${png.toString('base64')}`;
const ref = `lia-asset:v1:synthetic:${png.length}`;
const limit = 750_000;
const namedError = (name, message) => Object.assign(new Error(message), { name });
const assetFunctions = ['isProfileAssetRef', 'profileAssetId', 'profileAssetByteSize',
  'profileAssetStorageKey', 'profileAssetBlobMatchesRef', 'dataUrlToBlob', 'base64ToBytes',
  'isSafeTileImageDataUrl', 'isSupportedStaticIconBytes', 'isSupportedStaticIconFormat',
  'iconDimensionsAreSafeToDecode', 'isJpeg'];

function assetsHarness(names = [], overrides = {}) {
  return loadFunctions([...assetFunctions, ...names], {
    Blob, Uint8Array, atob, imageDimensionsWithinLimit, isIco, isStaticPng, isStaticWebp, namedError,
    PROFILE_ASSET_REF_PREFIX: 'lia-asset:v1:', PROFILE_ASSET_FALLBACK_KEY_PREFIX: 'asset:',
    MAX_STORED_ASSET_ICON_READ_BYTES: limit, MAX_TILE_ICON_DATA_URL_LENGTH: Math.ceil(limit / 3) * 4 + 64,
    ICON_DECODE_LIMITS: { maxDimension: 4096, maxPixels: 4_000_000 },
    readProfileAssetBlob: async () => new Blob([png], { type: 'image/png' }),
    blobToDataUrl: async blob => `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`,
    ...overrides
  });
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('Undo captures exact validated bytes under the existing asset identity', async () => {
  const h = assetsHarness(['captureShortcutUndoAsset']);
  const snapshot = await h.policy.captureShortcutUndoAsset(ref);
  assert.deepEqual({ ...snapshot }, { ref, dataUrl });
});

for (const [description, assetRef, blob] of [
  ['an oversized reference', `lia-asset:v1:synthetic:${limit + 1}`, null],
  ['an invalid reference', 'invalid', null],
  ['missing original bytes', ref, null],
  ['a size mismatch', ref, new Blob([png.subarray(1)], { type: 'image/png' })],
  ['an invalid signature', ref, new Blob([Buffer.alloc(png.length)], { type: 'image/png' })],
  ['an unsupported format', ref, new Blob([png], { type: 'image/svg+xml' })]
]) {
  test(`Undo capture rejects ${description} before deletion`, async () => {
    let reads = 0;
    const h = assetsHarness(['captureShortcutUndoAsset'], {
      readProfileAssetBlob: async () => { reads++; if (!blob) throw new Error('Unavailable'); return blob; }
    });
    await assert.rejects(h.policy.captureShortcutUndoAsset(assetRef), {
      name: 'AssetReadError', message: /shortcut was not deleted/
    });
    if (description.includes('reference')) assert.equal(reads, 0);
  });
}

test('snapshot capture preserves storage failures for the normal storage error UI', async () => {
  const failure = namedError('StorageError', 'Synthetic failure');
  const h = assetsHarness(['captureShortcutUndoAsset'], { readProfileAssetBlob: async () => { throw failure; } });
  await assert.rejects(h.policy.captureShortcutUndoAsset(ref), error => error === failure);
});

function deleteHarness() {
  const gate = deferred();
  const tile = { id: 'tile', title: 'Synthetic', image: ref, x: 0, y: 0 };
  const state = { activeProfileId: 'a', tiles: [tile] };
  const actions = [], snapshots = [];
  const h = assetsHarness(['handleDelete'], {
    state, form: { dataset: {} }, fields: { id: { value: tile.id } },
    captureShortcutUndoAsset: () => gate.promise,
    setTileEditorSaving: saving => actions.push(saving ? 'busy' : 'ready'),
    saveTiles: async (tiles, { retainIf }) => { assert.equal(retainIf(), true); actions.push('write'); state.tiles = tiles; },
    updateGridLayout() {}, removeRenderedTile: () => actions.push('remove'), closeEditor: () => actions.push('close'),
    showShortcutUndoNotification: (_entries, _profile, assetSnapshots) => snapshots.push(...assetSnapshots),
    scheduleProfileAssetCleanup: () => actions.push('cleanup')
  });
  return Object.assign(h, { gate, tile, state, actions, snapshots });
}

test('uploaded deletion captures bytes before writing and passes ownership to Undo', async () => {
  const h = deleteHarness();
  const deleting = h.policy.handleDelete();
  assert.deepEqual(h.actions, ['busy']);
  const snapshot = { ref, dataUrl };
  h.gate.resolve(snapshot);
  await deleting;
  assert.deepEqual(h.actions, ['busy', 'write', 'remove', 'close', 'cleanup', 'ready']);
  assert.equal(h.snapshots[0], snapshot);
});

for (const changed of ['profile', 'tile']) {
  test(`a changed ${changed} cancels deletion while snapshot capture waits`, async () => {
    const h = deleteHarness();
    const deleting = h.policy.handleDelete();
    if (changed === 'profile') h.state.activeProfileId = 'b';
    else h.state.tiles = [{ ...h.tile, image: '' }];
    h.gate.resolve({ ref, dataUrl });
    await deleting;
    assert.deepEqual(h.actions, ['busy', 'ready']);
    assert.equal(h.state.tiles.length, 1);
    assert.equal(h.snapshots.length, 0);
  });
}

test('a failed snapshot read leaves the shortcut and editor intact with controls reenabled', async () => {
  const h = deleteHarness();
  h.captureShortcutUndoAsset = async () => { throw namedError('AssetReadError', 'Synthetic read failure'); };
  await assert.rejects(h.policy.handleDelete(), { name: 'AssetReadError' });
  assert.deepEqual(h.actions, ['busy', 'ready']);
  assert.equal(h.state.tiles[0], h.tile);
  assert.equal(h.snapshots.length, 0);
});

function restoreHarness() {
  const old = [{ id: 'a', name: 'Synthetic', assetRefs: [] }];
  const state = { activeProfileId: 'a', profiles: old };
  const writes = [];
  const h = assetsHarness(['saveProfileRecords', 'assertProfileHasNoInlineAssets'], {
    state, writes, PROFILES_INDEX_KEY: 'index', HOT_PROFILE_RECORD_KEY: 'hot',
    ACTIVE_PROFILE_KEY: 'active', persistThenCommit,
    profileRecordKey: id => `profile:${id}`,
    profileSummariesWithRecords: profiles => profiles.map(profile => ({ id: profile.id, assetRefs: profile.tiles.map(tile => tile.image) })),
    assertProfileSummariesWithinStorageLimit() {}, profileIndexValue: value => value,
    persistProfileStorage: async (items, options) => { assert.equal(options.retainIf(), true); writes.push(structuredClone(items)); }
  });
  const profile = { id: 'a', settings: {}, tiles: [{ id: 'tile', image: ref }] };
  return Object.assign(h, { state, old, writes, profile });
}

test('Undo restores the original, profile, hot mirror and summaries in one batch', async () => {
  const h = restoreHarness();
  await h.policy.saveProfileRecords([h.profile], { restoredAssets: [{ ref, dataUrl }] });
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.writes[0], {
    'asset:synthetic': dataUrl, 'profile:a': h.profile, hot: h.profile,
    index: [{ id: 'a', assetRefs: [ref] }]
  });
});

test('Undo of a group restores every uploaded original with the profile in one batch', async () => {
  const h = restoreHarness();
  const otherPng = Buffer.concat([png.subarray(0, png.length - 12), png.subarray(png.length - 12)]);
  const otherRef = `lia-asset:v1:other:${otherPng.length}`;
  const otherDataUrl = `data:image/png;base64,${otherPng.toString('base64')}`;
  h.profile.tiles.push({ id: 'second', image: otherRef }, { id: 'third', image: ref });
  await h.policy.saveProfileRecords([h.profile], {
    restoredAssets: [{ ref, dataUrl }, { ref: otherRef, dataUrl: otherDataUrl }]
  });
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0]['asset:synthetic'], dataUrl);
  assert.equal(h.writes[0]['asset:other'], otherDataUrl);
  assert.deepEqual(h.writes[0]['profile:a'], h.profile);
});

test('one invalid snapshot in a group blocks the whole restore before any write', async () => {
  const h = restoreHarness();
  const badRef = `lia-asset:v1:bad:${png.length}`;
  h.profile.tiles.push({ id: 'second', image: badRef });
  await assert.rejects(h.policy.saveProfileRecords([h.profile], {
    restoredAssets: [{ ref, dataUrl }, { ref: badRef, dataUrl: `data:image/png;base64,${Buffer.alloc(png.length).toString('base64')}` }]
  }), /retained uploaded icon is invalid/);
  assert.equal(h.writes.length, 0);
  assert.equal(h.state.profiles, h.old);
});

test('a failed combined restore cannot commit profile summaries or release its snapshot', async () => {
  const h = restoreHarness();
  const snapshot = { ref, dataUrl };
  h.persistProfileStorage = async items => {
    assert.equal(items['asset:synthetic'], dataUrl);
    throw namedError('StorageError', 'Synthetic write failure');
  };
  await assert.rejects(h.policy.saveProfileRecords([h.profile], { restoredAssets: [snapshot] }), { name: 'StorageError' });
  assert.equal(h.state.profiles, h.old);
  assert.deepEqual(snapshot, { ref, dataUrl });
});

test('a rebased profile that no longer references the retained icon does not restore orphan bytes', async () => {
  const h = restoreHarness();
  h.profile.tiles[0].image = '';
  await h.policy.saveProfileRecords([h.profile], { restoredAssets: [{ ref, dataUrl }] });
  assert.equal(Object.hasOwn(h.writes[0], 'asset:synthetic'), false);
});

for (const [description, snapshot] of [
  ['mismatched byte count', { ref, dataUrl: `data:image/png;base64,${Buffer.concat([png, Buffer.from([0])]).toString('base64')}` }],
  ['unsupported bytes', { ref, dataUrl: `data:image/png;base64,${Buffer.alloc(png.length).toString('base64')}` }],
  ['bytes above the retained limit', { ref: `lia-asset:v1:synthetic:${limit + 1}`, dataUrl: `data:image/png;base64,${Buffer.concat([png, Buffer.alloc(limit + 1 - png.length)]).toString('base64')}` }]
]) {
  test(`restore rejects ${description} before any storage write`, async () => {
    const h = restoreHarness();
    h.profile.tiles[0].image = snapshot.ref;
    await assert.rejects(h.policy.saveProfileRecords([h.profile], { restoredAssets: [snapshot] }), /retained uploaded icon is invalid/);
    assert.equal(h.writes.length, 0);
    assert.equal(h.state.profiles, h.old);
  });
}

test('a canceled tile save does not adopt its proposed profile or refresh icons', async () => {
  const profile = { id: 'a', tiles: [], settings: { columns: 5, rows: 5 } };
  const state = { activeProfileId: 'a', activeProfile: profile, tiles: profile.tiles };
  const snapshot = { ref, dataUrl };
  let activated = false;
  const h = loadFunctions(['saveTiles', 'rebaseTileChanges'], {
    state, enqueueActiveProfileSave: operation => operation(),
    searchCellKeys: () => [], notesCellKeys: () => [], sanitizeSettings: value => value,
    positionKey: (x, y) => `${x}:${y}`, assertActiveProfileWithinStorageLimit() {}, namedError,
    saveProfileRecord: async (_profile, options) => {
      assert.deepEqual(options.restoredAssets, [snapshot]);
      throw namedError('AbortError', 'Canceled while waiting for the storage lock');
    },
    activateIconView: () => { activated = true; }
  });
  const saved = await h.policy.saveTiles([{ id: 'tile', image: ref, x: 0, y: 0 }], { restoredAssets: [snapshot] });
  assert.equal(saved, false);
  assert.equal(state.activeProfile, profile);
  assert.equal(state.tiles, profile.tiles);
  assert.equal(activated, false);
});
