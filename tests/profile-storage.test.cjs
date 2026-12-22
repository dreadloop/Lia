const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions, readSource: read } = require('./app-source-helper.cjs');

function createHarness() {
  const active = { id: 'a', name: 'Default', tiles: [], settings: {} };
  const inactive = { ...structuredClone(active), id: 'b', name: 'Second' };
  const index = [active, inactive].map(({ id, name }) => ({ id, name, metadataBytes: 20, assetRefs: [] }));
  const stored = { index, active: 'a', 'profile:a': active, 'profile:b': inactive };
  const state = { activeProfile: active, profiles: index, profileStorageReady: true,
    profileStorageInitializing: false, profileIndexBaseline: `value:${JSON.stringify(index)}` };
  const writes = [];
  const h = loadFunctions(['persistProfileStorage', 'profileRecordMatchesCommitted', 'storageValueFingerprint', 'sanitizeProfileRecord', 'profileStorageFingerprint', 'profileIndexFingerprint'], {
    state, PROFILES_INDEX_KEY: 'index', ACTIVE_PROFILE_KEY: 'active', HOT_PROFILE_RECORD_KEY: 'hot',
    PROFILE_RECORD_KEY_PREFIX: 'profile:', MAX_TOTAL_UPLOADED_ASSET_BYTES: 75_000_000,
    profileRecordKey: id => `profile:${id}`, profileIndexValue: value => value,
    normalizeProfilesIndex: value => value || [], withProfileStorageLock: operation => operation(),
    sanitizeStoredProfile: value => value && structuredClone(value),
    storageGetItems: async keys => Object.fromEntries(keys.map(key => [key, stored[key]])),
    storageSetItems: async items => { writes.push(structuredClone(items)); Object.assign(stored, items); },
    storageChangeProcessing: Promise.resolve(), processExternalStorageChanges: async () => {},
    reportStorageChangeError() {}, namedError: (name, message) => Object.assign(new Error(message), { name })
  });
  state.profileIndexBaseline = h.policy.profileIndexFingerprint(index);
  return Object.assign(h, { state, stored, writes, active, inactive, index });
}

test('profile sanitation cannot change write baselines during speculative reads', () => {
  const h = createHarness();
  const baseline = h.state.profileIndexBaseline;
  const committed = structuredClone(h.state.activeProfile);
  h.policy.sanitizeProfileRecord({ ...h.inactive, name: 'Speculative' }, 'b');
  assert.equal(h.state.profileIndexBaseline, baseline);
  assert.deepEqual(h.state.activeProfile, committed);
});

test('profile persistence rejects a missing index before any write', async () => {
  const h = createHarness();
  await assert.rejects(h.policy.persistProfileStorage({ 'profile:a': h.active }));
  assert.equal(h.writes.length, 0);
});

test('a stale index aborts persistence without advancing committed baselines', async () => {
  const h = createHarness();
  const baseline = h.state.profileIndexBaseline;
  h.stored.index = [...h.index, { id: 'c', name: 'Third', metadataBytes: 20, assetRefs: [] }];
  await assert.rejects(h.policy.persistProfileStorage({ index: h.index, 'profile:a': h.active }), { name: 'StorageConflictError' });
  assert.equal(h.writes.length, 0);
  assert.equal(h.state.profileIndexBaseline, baseline);
});

test('a stale destination hot mirror cannot be written by an index-only switch', async () => {
  const h = createHarness();
  h.stored['profile:b'] = { ...h.inactive, name: 'Newer' };
  await assert.rejects(h.policy.persistProfileStorage({ index: h.index, active: 'b', hot: h.inactive }, { baselineProfiles: [h.inactive] }), { name: 'StorageConflictError' });
  assert.equal(h.writes.length, 0);
});

test('initialization persists without comparing a not-yet-established baseline', async () => {
  const h = createHarness();
  h.state.profileStorageInitializing = true;
  h.stored.index = [];
  await h.policy.persistProfileStorage({ index: h.index, 'profile:a': h.active });
  assert.equal(h.writes.length, 1);
});

test('an ordinary overwrite without a record baseline fails closed', async () => {
  const h = createHarness();
  await assert.rejects(h.policy.persistProfileStorage({ index: h.index, 'profile:b': h.inactive }), { name: 'StorageConflictError' });
  assert.equal(h.writes.length, 0);
});

test('record comparison ignores object property insertion order', () => {
  const h = createHarness();
  const reordered = { settings: {}, tiles: [], name: 'Default', id: 'a' };
  assert.equal(h.policy.profileRecordMatchesCommitted(reordered, h.active), true);
});

test('replacement uses explicit snapshots of unopened and missing original records', async () => {
  const h = createHarness();
  delete h.stored['profile:b'];
  const baselineRecords = new Map([['a', h.active], ['b', undefined]]);
  await h.policy.persistProfileStorage({ index: h.index, 'profile:a': h.active, 'profile:b': h.inactive }, { replaceAll: true, baselineRecords });
  assert.equal(h.writes.length, 1);
  assert.equal(h.stored['profile:b'].name, 'Second');
});

test('replacement also guards original records that it will remove', async () => {
  const h = createHarness();
  const baselineRecords = new Map([['a', structuredClone(h.active)], ['b', structuredClone(h.inactive)]]);
  h.stored['profile:b'] = { ...h.inactive, name: 'Newer!' };
  await assert.rejects(h.policy.persistProfileStorage({ index: [h.index[0]], 'profile:a': h.active }, { replaceAll: true, baselineRecords }), { name: 'StorageConflictError' });
  assert.equal(h.writes.length, 0);
});

test('ordinary saves cannot replace the hot mirror of a newer stored selection', async () => {
  const h = createHarness();
  h.stored.active = 'b';
  const edited = { ...h.active, tiles: [{ id: 't' }] };
  await h.policy.persistProfileStorage({ index: h.index, 'profile:a': edited, hot: edited });
  assert.equal(Object.hasOwn(h.writes[0], 'hot'), false);
  assert.equal(h.stored.hot, undefined);
});

test('a save from a lagging tab mirrors the stored-active profile record', async () => {
  const h = createHarness();
  h.stored.active = 'b';
  h.stored.hot = h.inactive;
  const renamed = { ...h.inactive, name: 'Renamed' };
  const index = [h.index[0], { ...h.index[1], name: 'Renamed' }];
  await h.policy.persistProfileStorage({ index, 'profile:b': renamed }, { baselineProfiles: [h.inactive] });
  assert.deepEqual(h.stored.hot, renamed);
  assert.equal(h.stored['profile:b'].name, 'Renamed');
});

test('a save of a non-active profile leaves the stored mirror alone', async () => {
  const h = createHarness();
  h.stored.hot = h.active;
  const renamed = { ...h.inactive, name: 'Renamed' };
  const index = [h.index[0], { ...h.index[1], name: 'Renamed' }];
  await h.policy.persistProfileStorage({ index, 'profile:b': renamed }, { baselineProfiles: [h.inactive] });
  assert.deepEqual(h.stored.hot, h.active);
  assert.equal(Object.hasOwn(h.writes[0], 'hot'), false);
});

test('unchanged keys are not written and an all-unchanged save still commits its baseline', async () => {
  const h = createHarness();
  h.stored.hot = h.active;
  const baselineIndex = h.policy.profileIndexFingerprint(h.index);
  h.state.profileIndexBaseline = 'stale';
  await h.policy.persistProfileStorage(
    { index: structuredClone(h.index), active: 'a', hot: structuredClone(h.active), 'profile:a': structuredClone(h.active) },
    { baselineIndex }
  );
  assert.equal(h.writes.length, 0);
  assert.equal(h.state.profileIndexBaseline, baselineIndex);
});

test('only changed keys are written and the caller keeps its items', async () => {
  const h = createHarness();
  h.stored.hot = h.active;
  const edited = { ...h.active, tiles: [{ id: 't' }] };
  const items = { index: structuredClone(h.index), hot: edited, 'profile:a': edited };
  await h.policy.persistProfileStorage(items);
  assert.deepEqual(Object.keys(h.writes[0]).sort(), ['hot', 'profile:a']);
  assert.deepEqual(Object.keys(items).sort(), ['hot', 'index', 'profile:a']);
});

test('index fingerprints treat uploaded-asset references as an unordered set', () => {
  const h = createHarness();
  const first = [{ ...h.index[0], assetRefs: ['ref:b', 'ref:a'] }];
  const second = [{ ...h.index[0], assetRefs: ['ref:a', 'ref:b'] }];
  assert.equal(h.policy.profileIndexFingerprint(first), h.policy.profileIndexFingerprint(second));
});

test('failed writes cannot advance the profile index baseline', async () => {
  const h = createHarness();
  const baseline = h.state.profileIndexBaseline;
  h.storageSetItems = async () => { throw new Error('Synthetic failure'); };
  await assert.rejects(h.policy.persistProfileStorage({ index: h.index, 'profile:a': h.active }), /Synthetic failure/);
  assert.equal(h.state.profileIndexBaseline, baseline);
});

test('record comparisons use the same index context as record loading', () => {
  const h = createHarness();
  h.sanitizeStoredProfile = (raw, _ids, index) => raw && ({ ...structuredClone(raw), name: raw.name || `Profile ${index + 1}` });
  const raw = { ...h.inactive };
  delete raw.name;
  const loaded = h.policy.sanitizeProfileRecord(raw, 'b');
  assert.equal(loaded.name, 'Profile 2');
  assert.equal(h.policy.profileRecordMatchesCommitted(raw, loaded), true);
});

test('record comparison canonicalizes both the stored and committed records', () => {
  const h = createHarness();
  h.sanitizeStoredProfile = raw => ({ ...structuredClone(raw), name: raw.name.trim() });
  const baseline = { ...h.active, name: ' Default ' };
  assert.equal(h.policy.profileRecordMatchesCommitted(baseline, baseline), true);
  assert.equal(h.policy.profileRecordMatchesCommitted({ ...baseline, name: 'External' }, baseline), false);
  assert.equal(baseline.name, ' Default ');
});

test('confirmed replacement restores its selection after a selection-only external change', async () => {
  const h = createHarness();
  h.stored.active = 'b';
  await h.policy.persistProfileStorage({ index: h.index, active: 'a', 'profile:a': h.active, 'profile:b': h.inactive }, {
    replaceAll: true, baselineRecords: new Map([['a', h.active], ['b', h.inactive]])
  });
  assert.equal(h.stored.active, 'a');
  assert.equal(h.writes.length, 1);
});

for (const phase of ['before queue', 'lock wait', 'baseline read', 'initialization']) {
  test(`cancellation during ${phase} prevents persistence and baseline advancement`, async () => {
    const h = createHarness();
    const baseline = h.state.profileIndexBaseline;
    let retained = phase !== 'before queue';
    if (phase === 'initialization') {
      h.state.profileStorageInitializing = true;
      retained = false;
    }
    if (phase === 'lock wait') h.withProfileStorageLock = operation => {
      retained = false;
      // A canceled operation must not proceed to conflict checks either.
      h.stored.index = [];
      return operation();
    };
    if (phase === 'baseline read') {
      const read = h.storageGetItems;
      h.storageGetItems = async keys => { const result = await read(keys); retained = false; return result; };
    }
    await assert.rejects(h.policy.persistProfileStorage({ index: h.index, 'profile:a': h.active }, {
      retainIf: () => retained
    }), { name: 'AbortError' });
    assert.equal(h.writes.length, 0);
    assert.equal(h.state.profileIndexBaseline, baseline);
  });
}

test('store replacement cancels already queued active and index mutations even with reused IDs', async () => {
  const state = { activeProfileId: 'same-id' };
  const { policy } = loadFunctions(['enqueueActiveProfileSave', 'enqueueProfileIndexMutation'], {
    state, console, activeProfileSaveOperation: Promise.resolve(), profileSwitchStorageOperation: Promise.resolve(),
    endStaleFadedShortcutUndo() {}
  });
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  const events = [];
  const replacement = policy.enqueueActiveProfileSave(async () => {
    await barrier; state.profileStoreGeneration = 1; events.push('import');
  });
  const staleSave = policy.enqueueActiveProfileSave(() => events.push('stale save'));
  const staleRename = policy.enqueueProfileIndexMutation(() => events.push('stale rename'));
  release();
  await Promise.all([replacement, staleSave, staleRename]);
  await policy.enqueueActiveProfileSave(() => events.push('fresh save'));
  assert.deepEqual(events, ['import', 'fresh save']);
});

test('a replaced-store save releases any resources owned by its cancellation callback', async () => {
  const state = {};
  const { policy } = loadFunctions(['enqueueActiveProfileSave'], {
    state, console, activeProfileSaveOperation: Promise.resolve(), profileSwitchStorageOperation: Promise.resolve(),
    endStaleFadedShortcutUndo() {}
  });
  let released = 0;
  const pending = policy.enqueueActiveProfileSave(() => assert.fail('stale save ran'), () => { released += 1; return false; });
  state.profileStoreGeneration = 1;
  assert.equal(await pending, false);
  assert.equal(released, 1);
});

test("profile index mutations share one serialization boundary", () => {
  const source = read("app.js");
  assert.match(source, /function enqueueProfileIndexMutation/);
  assert.match(source, /async function reorderProfiles[\s\S]*enqueueProfileIndexMutation/);
  assert.match(source, /async function renameProfile[\s\S]*enqueueProfileIndexMutation/);
});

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

test("preview reads retain valid records when another record contains malformed JSON", async () => {
  const records = new Map([["broken", "{"], ["valid", '{"id":"saved"}']]);
  const warnings = [];
  const { policy } = loadFunctions(["storageGetItems"], {
    localStorage: { getItem: key => records.get(key) ?? null },
    console: { warn: message => warnings.push(message) }
  });
  const result = await policy.storageGetItems(["broken", "valid", "missing"]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { valid: { id: "saved" } });
  assert.equal(warnings.length, 1);
  assert.equal(records.get("broken"), "{");
});

test("preview writes preserve quota identity as a StorageError cause", async () => {
  const cause = new DOMException("Speicher voll", "QuotaExceededError");
  const { policy } = loadFunctions(["storageSetItems"], {
    localStorage: { setItem: () => { throw cause; } }
  });
  await assert.rejects(policy.storageSetItems({ saved: true }), error => {
    assert.equal(error.name, "StorageError");
    assert.equal(error.cause, cause);
    return true;
  });
});

test("preview batches serialize all values before replacing stored records", async () => {
  const writes = [];
  const { policy } = loadFunctions(["storageSetItems"], {
    localStorage: { setItem: (key, value) => writes.push([key, value]) }
  });
  const circular = {};
  circular.self = circular;
  await assert.rejects(policy.storageSetItems({ valid: true, invalid: circular }), { name: "TypeError" });
  assert.deepEqual(writes, []);
  await policy.storageSetItems({ valid: true });
  assert.deepEqual(writes, [["valid", "true"]]);
});
