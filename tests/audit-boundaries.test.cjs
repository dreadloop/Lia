const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions } = require('./app-source-helper.cjs');

for (const stage of ['read', 'write']) {
  test(`uploaded icon ${stage} failures reach the editor instead of falling back`, async () => {
    const failure = new Error('Synthetic I/O failure');
    const { policy } = loadFunctions(['persistUploadedIcon'], {
      normalizeUploadedIcon: async () => { if (stage === 'read') throw failure; return {}; },
      storeProfileAssetBlob: async () => { throw failure; }
    });
    await assert.rejects(policy.persistUploadedIcon({}), failure);
  });
}

test('ICO embedded PNG rejects animation and validates every directory entry', () => {
  const { policy } = loadFunctions(['isIco', 'isStaticPng', 'readUint32LittleEndian', 'readUint32BigEndian', 'asciiBytes']);
  const chunk = (type, data = Buffer.alloc(0)) => {
    const result = Buffer.alloc(data.length + 12);
    result.writeUInt32BE(data.length); result.write(type, 4); data.copy(result, 8);
    return result;
  };
  const png = animated => Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', Buffer.alloc(13)),
    ...(animated ? [chunk('acTL', Buffer.alloc(8))] : []), chunk('IEND')
  ]);
  const ico = payloads => {
    const directory = Buffer.alloc(6 + payloads.length * 16);
    directory.writeUInt16LE(1, 2); directory.writeUInt16LE(payloads.length, 4);
    let offset = directory.length;
    payloads.forEach((payload, i) => {
      directory.writeUInt32LE(payload.length, 6 + i * 16 + 8);
      directory.writeUInt32LE(offset, 6 + i * 16 + 12); offset += payload.length;
    });
    return Buffer.concat([directory, ...payloads]);
  };
  assert.equal(policy.isIco(ico([png(false)])), true);
  assert.equal(policy.isIco(ico([png(false), png(true)])), false);
  assert.equal(policy.isIco(ico([png(false)]).subarray(0, 30)), false);
});

test('store replacement cancels already queued active and index mutations even with reused IDs', async () => {
  const state = { activeProfileId: 'same-id' };
  const { policy } = loadFunctions(['enqueueActiveProfileSave', 'enqueueProfileIndexMutation'], {
    state, console, activeProfileSaveOperation: Promise.resolve(), profileSwitchStorageOperation: Promise.resolve()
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

test('failed Notes save retains external refresh and retries after successful draft persistence', async () => {
  const state = { notesDraft: 'draft', notesWidget: { text: '' }, notesSaveFailed: true };
  let attempts = 0;
  const failure = new Error('Synthetic save failure');
  const sandbox = loadFunctions(['processExternalStorageChanges', 'retainExternalStorageChanges', 'flushNotesDraft'], {
    state, clearTimeout, PROFILES_INDEX_KEY: 'index', PENDING_ADD_REQUESTS_KEY: 'pending', storageChangeProcessing: Promise.resolve(),
    synchronizeExternalStorageChanges: async () => { if (++attempts === 1) throw failure; },
    reportStorageChangeError() {}, renderNotesSaveStatus() {},
    saveNotesDraftWithRetry: async () => { state.notesSaveFailed = false; return true; }
  });
  await sandbox.policy.processExternalStorageChanges({ active: { newValue: 'B' } });
  assert.equal(attempts, 1);
  await sandbox.policy.flushNotesDraft();
  await sandbox.storageChangeProcessing;
  assert.equal(attempts, 2);
  assert.equal(state.deferredExternalStorageChanges, null);
});

test('a replaced-store save releases any resources owned by its cancellation callback', async () => {
  const state = {};
  const { policy } = loadFunctions(['enqueueActiveProfileSave'], {
    state, console, activeProfileSaveOperation: Promise.resolve(), profileSwitchStorageOperation: Promise.resolve()
  });
  let released = 0;
  const pending = policy.enqueueActiveProfileSave(() => assert.fail('stale save ran'), () => { released += 1; return false; });
  state.profileStoreGeneration = 1;
  assert.equal(await pending, false);
  assert.equal(released, 1);
});

test('size labels distinguish binary MiB thresholds from the decimal uploaded-asset limit', () => {
  const { policy } = loadFunctions(['formatByteLimit', 'formatUploadedAssetLimit']);
  for (const mib of [5, 10, 40, 150]) {
    assert.equal(policy.formatByteLimit(mib * 1024 * 1024), `${mib} MiB`);
  }
  assert.equal(policy.formatUploadedAssetLimit(), '75 MB');
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../newtab.html'), 'utf8');
  assert.match(html, /JSON files only, up to 150 MiB/);
});
