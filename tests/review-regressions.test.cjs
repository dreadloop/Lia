const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions } = require('./app-source-helper.cjs');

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

test('queued shortcut deltas retain new fields and additions without resurrecting deleted tiles', () => {
  const { policy } = loadFunctions(['rebaseTileChanges']);
  const base = [{ id: 'a', title: 'A', x: 0 }, { id: 'b', title: 'B', x: 1 }];
  const proposed = [{ id: 'a', title: 'A', x: 2 }, { id: 'b', title: 'Edited', x: 1 }];
  const current = [{ id: 'a', title: 'Newer A', x: 0 }, { id: 'c', title: 'Added', x: 3 }];
  assert.deepEqual(JSON.parse(JSON.stringify(policy.rebaseTileChanges(base, proposed, current))), [
    { id: 'a', title: 'Newer A', x: 2 }, { id: 'c', title: 'Added', x: 3 }
  ]);
});

test('a queued field edit preserves a preceding reorder and applies field removals', () => {
  const { policy } = loadFunctions(['rebaseTileChanges']);
  const base = [{ id: 'a', title: 'A', pendingAddRequestId: 'acknowledged' }, { id: 'b', title: 'B' }];
  const proposed = [{ id: 'a', title: 'Edited' }, { id: 'b', title: 'B' }];
  const current = [base[1], { ...base[0], image: 'newer image' }];
  assert.deepEqual(JSON.parse(JSON.stringify(policy.rebaseTileChanges(base, proposed, current))), [
    { id: 'b', title: 'B' }, { id: 'a', title: 'Edited', image: 'newer image' }
  ]);
});

test('an explicitly requested shortcut reorder remains a delta', () => {
  const { policy } = loadFunctions(['rebaseTileChanges']);
  const base = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(Array.from(policy.rebaseTileChanges(base, [base[1], base[0]], base), tile => tile.id), ['b', 'a']);
});

for (const failureAt of ['match', 'body', 'delete']) {
  test(`a background derivative cache ${failureAt} failure permits original-image fallback`, async () => {
    const entry = { cacheKey: 'old', byteSize: 5, contentType: 'image/png' };
    const state = { backgroundDerivatives: { source: entry } };
    const { policy } = loadFunctions(['readBackgroundDerivative'], {
      state,
      backgroundDerivativeCovers: () => true,
      getBackgroundResponseCache: async () => ({
        match: async () => {
          if (failureAt === 'match') throw new Error('unavailable');
          return { blob: async () => {
            if (failureAt === 'body') throw new Error('unavailable');
            return { size: 0 };
          } };
        },
        delete: async () => { throw new Error('unavailable'); }
      }),
      scheduleBackgroundDerivativeSave() {},
      MAX_REMOTE_BACKGROUND_BYTES: 100,
      console: { warn() {} }
    });
    assert.equal(await policy.readBackgroundDerivative('source', {}), null);
  });
}

test('an old failed derivative decode cannot remove its newer replacement', async () => {
  const old = { cacheKey: 'old', byteSize: 5, contentType: 'image/png' };
  const replacement = { cacheKey: 'new', byteSize: 6, contentType: 'image/png' };
  const state = { backgroundDerivatives: { source: old } };
  const removed = [];
  const { policy } = loadFunctions(['readBackgroundDerivative'], {
    state, backgroundDerivativeCovers: () => true,
    getBackgroundResponseCache: async () => ({
      match: async () => ({ blob: async () => ({ size: 5, type: 'image/png' }) }),
      delete: async key => removed.push(key)
    }),
    decodeBackgroundBlob: async () => {
      state.backgroundDerivatives.source = replacement;
      throw new Error('old decode failed');
    },
    scheduleBackgroundDerivativeSave() {}, MAX_REMOTE_BACKGROUND_BYTES: 100,
    console: { warn() {} }
  });
  assert.equal(await policy.readBackgroundDerivative('source', {}), null);
  assert.equal(state.backgroundDerivatives.source, replacement);
  assert.deepEqual(removed, ['old']);
});

test('imported images are prepared with bounded decoder concurrency', async () => {
  const profiles = [{ settings: {}, tiles: Array.from({ length: 12 }, (_, id) => ({ image: `data:${id}` })) }];
  let active = 0, maximum = 0, writes = 0;
  const { policy } = loadFunctions(['externalizeProfilesAssets'], {
    MAX_CONCURRENT_ICON_FETCHES: 4,
    prepareProfileAssetFromDataUrl: async dataUrl => {
      active++;
      maximum = Math.max(maximum, active);
      await new Promise(resolve => setImmediate(resolve));
      active--;
      return { ref: `ref:${dataUrl}`, storageKey: dataUrl, dataUrlForStorage: dataUrl };
    },
    storageSetItems: async () => { writes++; }, getProfileAssetCache: async () => null
  });
  await policy.externalizeProfilesAssets(profiles);
  assert.equal(maximum, 4);
  assert.equal(writes, 1);
  assert.ok(profiles[0].tiles.every(tile => tile.image.startsWith('ref:')));
});

for (const complete of [true, false]) {
  test(`deferred record cleanup respects the current ${complete ? 'complete' : 'incomplete'} index`, async () => {
    const removed = [];
    const { policy } = loadFunctions(['removeUnreferencedProfileRecords'], {
      state: { profileRecordCleanupCandidates: new Set() },
      PROFILES_INDEX_KEY: 'index',
      withProfileStorageLock: operation => operation(),
      storageGet: async () => [{ id: 'restored' }],
      normalizeProfilesIndex: raw => raw,
      profilesIndexIsComplete: () => complete,
      profileRecordKey: id => `profile:${id}`,
      storageRemoveItems: async keys => removed.push(...keys)
    });
    await policy.removeUnreferencedProfileRecords(['profile:restored', 'profile:deleted']);
    assert.deepEqual(removed, complete ? ['profile:deleted'] : []);
  });
}

test('a failed import decode leaves candidates unchanged and performs no asset write', async () => {
  const profiles = [{ settings: {}, tiles: [{ image: 'data:good' }, { image: 'data:bad' }] }];
  const before = structuredClone(profiles);
  const { policy } = loadFunctions(['externalizeProfilesAssets'], {
    MAX_CONCURRENT_ICON_FETCHES: 4,
    prepareProfileAssetFromDataUrl: async dataUrl => {
      if (dataUrl === 'data:bad') throw new Error('image cannot decode');
      return { ref: 'ref:good', storageKey: 'good', dataUrlForStorage: dataUrl };
    },
    storageSetItems: async () => assert.fail('Invalid imports must not store any assets'),
    getProfileAssetCache: async () => assert.fail('Invalid imports must not touch caches')
  });
  await assert.rejects(policy.externalizeProfilesAssets(profiles), /image cannot decode/);
  assert.deepEqual(profiles, before);
});

test('an import decode failure stops workers from starting remaining assets', async () => {
  const profiles = [{ settings: {}, tiles: Array.from({ length: 12 }, (_, id) => ({ image: `data:${id}` })) }];
  let prepared = 0;
  const { policy } = loadFunctions(['externalizeProfilesAssets'], {
    MAX_CONCURRENT_ICON_FETCHES: 4,
    prepareProfileAssetFromDataUrl: async dataUrl => {
      prepared++;
      if (dataUrl === 'data:0') throw new Error('invalid first image');
      await new Promise(resolve => setImmediate(resolve));
      return { ref: 'ref', storageKey: dataUrl, dataUrlForStorage: dataUrl };
    },
    storageSetItems: async () => assert.fail('Failed imports must not persist assets'),
    getProfileAssetCache: async () => null
  });
  await assert.rejects(policy.externalizeProfilesAssets(profiles), /invalid first image/);
  assert.ok(prepared <= 4, `Started ${prepared} assets after an early failure`);
});

test('deferred cleanup retains candidates until a complete index can be reread', async () => {
  const state = { profileRecordCleanupCandidates: new Set() };
  let complete = false;
  const removed = [];
  const { policy } = loadFunctions(['removeUnreferencedProfileRecords'], {
    state, PROFILES_INDEX_KEY: 'index', withProfileStorageLock: operation => operation(),
    storageGet: async () => [{ id: 'restored' }], normalizeProfilesIndex: raw => raw,
    profilesIndexIsComplete: () => complete, profileRecordKey: id => `profile:${id}`,
    storageRemoveItems: async keys => removed.push(...keys)
  });
  await policy.removeUnreferencedProfileRecords(['profile:restored', 'profile:deleted']);
  assert.equal(state.profileRecordCleanupCandidates.size, 2);
  complete = true;
  await policy.removeUnreferencedProfileRecords([]);
  assert.deepEqual(removed, ['profile:deleted']);
  assert.equal(state.profileRecordCleanupCandidates.size, 0);
});

test('prepared import assets enter the supplied guarded write before caches', async () => {
  const profiles = [{ settings: {}, tiles: [{ image: 'data:test' }] }];
  const { policy } = loadFunctions(['externalizeProfilesAssets'], {
    MAX_CONCURRENT_ICON_FETCHES: 4,
    prepareProfileAssetFromDataUrl: async () => ({ ref: 'ref:new', storageKey: 'asset:new', dataUrlForStorage: 'bytes' }),
    storageSetItems: async () => assert.fail('Must not write assets outside the guard'),
    getProfileAssetCache: async () => assert.fail('Rejected imports must not cache assets')
  });
  await assert.rejects(policy.externalizeProfilesAssets(profiles, {
    persistPreparedAssets: async items => {
      assert.equal(items['asset:new'], 'bytes');
      assert.equal(profiles[0].tiles[0].image, 'ref:new');
      throw new Error('profile conflict');
    }
  }), /profile conflict/);
});

test('asset-free imports still execute the supplied profile write', async () => {
  let written = false;
  const { policy } = loadFunctions(['externalizeProfilesAssets'], { MAX_CONCURRENT_ICON_FETCHES: 4 });
  await policy.externalizeProfilesAssets([{ settings: {}, tiles: [] }], {
    persistPreparedAssets: async items => { assert.equal(Object.keys(items).length, 0); written = true; }
  });
  assert.equal(written, true);
});

test('commit scheduling rejects callback errors and removes its visibility listener', async () => {
  let frame, listener, removed = 0;
  const { policy } = loadFunctions(['scheduleProfileViewCommit'], {
    document: { visibilityState: 'visible', addEventListener: (_name, fn) => { listener = fn; },
      removeEventListener: (_name, fn) => { assert.equal(fn, listener); removed++; } },
    requestAnimationFrame: fn => { frame = fn; return 1; }, cancelAnimationFrame() {}
  });
  const result = policy.scheduleProfileViewCommit(() => { throw new Error('render failure'); });
  frame();
  await assert.rejects(result, /render failure/);
  frame();
  assert.equal(removed, 1);
});
