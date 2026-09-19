const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions } = require('./app-source-helper.cjs');

function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

function iconHarness() {
  const url = 'https://example.test/icon.png';
  const entry = { static: true };
  const state = { iconCache: { [url]: entry } };
  const decodes = [], revoked = [], deleted = [];
  const cache = { delete: async key => deleted.push(key) };
  const { policy } = loadFunctions(['processCachedIconBlob'], {
    state, MAX_STORED_ICON_BYTES: 100, SUPPORTED_ICON_TYPES: new Set(['image/png']),
    decodeIconBlob: () => { const gate = deferred(); decodes.push(gate); return gate.promise; },
    URL: { revokeObjectURL: value => revoked.push(value) },
    scheduleIconCacheSave() {}, queueIconRefresh() {}
  });
  return { url, entry, state, cache, decodes, revoked, deleted,
    run: () => policy.processCachedIconBlob(url, entry, { size: 10, type: 'image/png' }, cache) };
}

test('a failed stale decode cannot delete a newer icon entry or response', async () => {
  const h = iconHarness();
  const decoding = h.run();
  const replacement = { static: true, objectUrl: 'blob:new' };
  h.state.iconCache[h.url] = replacement;
  h.decodes[0].reject(new Error('old bytes failed'));
  assert.equal(await decoding, true);
  assert.equal(h.state.iconCache[h.url], replacement);
  assert.deepEqual(h.deleted, []);
});

test('concurrent cached decodes retain one owned URL and revoke the redundant URL', async () => {
  const h = iconHarness();
  const first = h.run(), second = h.run();
  h.decodes[0].resolve('blob:first');
  assert.equal(await first, true);
  h.decodes[1].resolve('blob:second');
  assert.equal(await second, true);
  assert.equal(h.entry.objectUrl, 'blob:first');
  assert.deepEqual(h.revoked, ['blob:second']);
});

for (const constraint of ['count', 'bytes']) {
  test(`background eviction honors reference tiers under the ${constraint} limit`, async () => {
    const active = 'https://example.test/active.png';
    const inactive = 'https://example.test/inactive.png';
    const unused = 'https://example.test/unused.png';
    const staged = 'https://example.test/staged.png';
    const state = { settings: { bgType: 'url', bgVal: active }, backgroundCache: {
      [active]: { cachedAt: 1, byteSize: 10 },
      [inactive]: { cachedAt: 2, byteSize: 10 },
      [unused]: { cachedAt: 99, byteSize: 10 },
      [staged]: { cachedAt: 0, byteSize: 10 }
    }, backgroundDerivatives: {} };
    const { policy } = loadFunctions(['enforceBackgroundCacheLimit', 'backgroundEntryByteSize'], {
      state, MAX_BACKGROUND_CACHE_ENTRIES: constraint === 'count' ? 2 : 10,
      MAX_BACKGROUND_CACHE_BYTES: constraint === 'bytes' ? 20 : 100,
      backgroundSourceIdentity: (type, value) => type === 'url' ? `url:${value}` : '',
      loadAllProfileRecords: async () => [active, inactive].map(bgVal => ({ settings: { bgType: 'url', bgVal } }))
    });
    assert.deepEqual([...await policy.enforceBackgroundCacheLimit(`url:${staged}`)], [unused, inactive]);
    assert.deepEqual(Object.keys(state.backgroundCache), [active, staged]);
  });
}

test('an unreferenced source is evicted before a protected derivative', async () => {
  const url = 'https://example.test/unused.png';
  const state = { settings: {}, backgroundCache: { [url]: { cachedAt: 10, byteSize: 10 } },
    backgroundDerivatives: { 'asset:active': { cachedAt: 1, byteSize: 8, cacheKey: 'derivative' } } };
  const { policy } = loadFunctions(['enforceBackgroundCacheLimit', 'backgroundEntryByteSize'], {
    state, MAX_BACKGROUND_CACHE_ENTRIES: 5, MAX_BACKGROUND_CACHE_BYTES: 10,
    backgroundSourceIdentity: () => 'asset:active', loadAllProfileRecords: async () => []
  });
  assert.deepEqual([...await policy.enforceBackgroundCacheLimit()], [url]);
  assert.ok(state.backgroundDerivatives['asset:active']);
});

test('atlas fingerprint rejection releases the URL created by its successful decode', async () => {
  const revoked = [];
  let fingerprints = 0;
  const plan = { eligible: true, width: 1, height: 1, cells: [] };
  const failure = new Error('fingerprint unavailable');
  const { policy } = loadFunctions(['buildIconAtlas'], {
    state: { iconViewGeneration: 1 },
    getIconResponseCache: async () => ({ match: async () => null, put: async () => {} }),
    iconAtlasRequestUrl: () => 'atlas',
    document: { createElement: () => ({ getContext: () => ({}) }) },
    canvasToBlob: async () => ({ size: 1 }), ICON_ATLAS_CONTENT_TYPE: 'image/png', ICON_ATLAS_MAX_BYTES: 10,
    iconAtlasPlan: () => plan,
    iconAtlasFingerprint: async () => { if (++fingerprints === 2) throw failure; return 'fingerprint'; },
    Response: class {}, ICON_CACHE_BYTE_SIZE_HEADER: 'size', ICON_ATLAS_CREATED_AT_HEADER: 'time',
    decodeIconBlob: async () => 'blob:atlas', URL: { revokeObjectURL: url => revoked.push(url) }
  });
  await assert.rejects(policy.buildIconAtlas(plan, 'fingerprint', 1), failure);
  assert.deepEqual(revoked, ['blob:atlas']);
});

test('failed icon metadata is bounded and rejects future timestamps and oversized URLs', async () => {
  const state = { failedIconUrls: new Map() };
  let saves = 0;
  const { policy } = loadFunctions(['loadFailedIconUrls'], {
    state, MAX_FAILED_ICON_URLS: 3, MAX_SHORTCUT_URL_LENGTH: 50, FAILED_ICON_URLS_TTL: 100,
    Date: { now: () => 1000 }, isHttpUrl: value => value.startsWith('https://'),
    scheduleFailedIconUrlsSave: () => saves++
  });
  await policy.loadFailedIconUrls([
    ['https://example.test/ignored', 999], ['https://example.test/kept', 999],
    ['https://example.test/future', 1001], ['https://example.test/' + 'x'.repeat(60), 999]
  ]);
  assert.deepEqual([...state.failedIconUrls.keys()], ['https://example.test/kept']);
  assert.equal(saves, 1);
});


test('a concurrent failed decode cannot discard an already adopted URL for the same entry', async () => {
  const h = iconHarness();
  const first = h.run(), second = h.run();
  h.decodes[0].resolve('blob:first');
  await first;
  h.decodes[1].reject(new Error('decode failed'));
  assert.equal(await second, true);
  assert.equal(h.entry.objectUrl, 'blob:first');
  assert.deepEqual(h.deleted, []);
});
