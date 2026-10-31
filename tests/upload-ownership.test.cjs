const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions } = require('./app-source-helper.cjs');

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function backgroundHarness({ store, save, decode } = {}) {
  const settings = { bgType: 'upload', bgVal: 'asset:old', bgColorHint: '' };
  const state = { activeProfileId: 'a', activeProfile: { id: 'a', settings }, settings, backgroundUploadRequestId: 0 };
  const writes = [], cleaned = [], revoked = [], alerts = [], statuses = [];
  const input = { files: [{ type: 'image/png', size: 1, arrayBuffer: async () => new Uint8Array([1]).buffer }] };
  let decodedId = 0;
  const context = loadFunctions(['handleBackgroundUpload', 'formatByteLimit'], {
    state, Blob, Uint8Array, Error, settingsElement: () => input,
    BACKGROUND_UPLOAD_TYPES: new Set(['image/png']), MAX_BACKGROUND_UPLOAD_BYTES: 1024,
    staticBackgroundFormatContentType: () => 'image/png',
    backgroundDimensionsAreSafe: () => true,
    decodeBackgroundBlob: decode || (async () => ({ objectUrl: `blob:${++decodedId}`, colorHint: '#112233' })),
    storeProfileAssetBlob: store || (async () => 'asset:new'),
    enqueueActiveProfileSave: operation => operation(), sanitizeSettings: value => ({ ...value }),
    assertActiveProfileWithinStorageLimit() {},
    saveProfileRecord: async profile => { if (save) await save(profile); writes.push(profile); },
    releasePreloadedBackground() {}, backgroundSourceIdentity: (type, ref) => `${type}:${ref}`,
    scheduleBackgroundDerivativeFromDecoded() {}, renderBackground() {},
    isProfileAssetRef: value => value?.startsWith('asset:'),
    scheduleProfileAssetCleanup: ref => cleaned.push(ref),
    setBackgroundStatus: text => statuses.push(text), alert: text => alerts.push(text),
    URL: { revokeObjectURL: url => revoked.push(url) }
  });
  return { ...context, context, state, writes, cleaned, revoked, alerts, statuses, input };
}

test('background superseded during persistence releases its decoded image and schedules reference-checked cleanup', async () => {
  const started = deferred();
  const gate = deferred();
  const h = backgroundHarness({ save: async () => { started.resolve(); await gate.promise; } });
  const sourceSettings = h.state.settings;
  const upload = h.policy.handleBackgroundUpload();
  await started.promise;
  h.state.backgroundUploadRequestId++;
  gate.resolve();
  await upload;

  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].settings.bgVal, 'asset:new');
  assert.equal(h.state.activeProfile.settings.bgVal, 'asset:new');
  assert.equal(h.state.settings, sourceSettings);
  assert.equal(h.state.settings.bgVal, 'asset:old');
  assert.equal(h.state.preloadedBackground, undefined);
  assert.deepEqual(h.revoked, ['blob:1']);
  assert.deepEqual(h.cleaned, ['asset:new']);
});

test('newer background selection wins reversed image storage completion', async () => {
  const gates = [deferred(), deferred()];
  let stores = 0;
  const h = backgroundHarness({ store: () => gates[stores++].promise });
  const first = h.policy.handleBackgroundUpload();
  await new Promise(resolve => setImmediate(resolve));
  const second = h.policy.handleBackgroundUpload();
  await new Promise(resolve => setImmediate(resolve));
  gates[1].resolve('asset:second');
  await second;
  gates[0].resolve('asset:first');
  await first;
  assert.equal(h.state.settings.bgVal, 'asset:second');
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.cleaned, ['asset:old', 'asset:first']);
  assert.deepEqual(h.revoked, ['blob:1']);
});

for (const change of ['profile', 'mode', 'round-trip']) {
  test(`background processing cannot commit after ${change} changes`, async () => {
    const gate = deferred();
    const h = backgroundHarness({ store: () => gate.promise });
    const upload = h.policy.handleBackgroundUpload();
    await new Promise(resolve => setImmediate(resolve));
    if (change === 'profile') {
      h.state.activeProfileId = 'b';
      h.state.activeProfile = { id: 'b', settings: { ...h.state.settings } };
      h.state.settings = h.state.activeProfile.settings;
    } else if (change === 'mode') h.state.settings.bgType = 'solid';
    else h.state.settings = { ...h.state.settings };
    gate.resolve('asset:abandoned');
    await upload;
    assert.equal(h.writes.length, 0);
    assert.equal(h.state.settings.bgVal, 'asset:old');
    assert.deepEqual(h.cleaned, ['asset:abandoned']);
    assert.deepEqual(h.revoked, ['blob:1']);
  });
}

for (const errorName of ['StorageError', 'DataLimitError']) {
  test(`background ${errorName} retains the committed image and cleans the candidate`, async () => {
    const error = Object.assign(new Error('injected failure'), { name: errorName });
    const h = backgroundHarness({ save: async () => { throw error; } });
    await assert.rejects(h.policy.handleBackgroundUpload(), error);
    assert.equal(h.state.settings.bgVal, 'asset:old');
    assert.equal(h.state.activeProfile.settings.bgVal, 'asset:old');
    assert.deepEqual(h.cleaned, ['asset:new']);
    assert.deepEqual(h.revoked, ['blob:1']);
    assert.match(h.statuses.at(-1), /could not save/);
  });
}

test('invalid and undecodable backgrounds do not change settings or leak decoded images', async () => {
  const h = backgroundHarness();
  h.input.files[0].size = 2048;
  await h.policy.handleBackgroundUpload();
  assert.equal(h.writes.length, 0);
  assert.match(h.alerts[0], /static PNG, JPEG, or WebP background no larger than/);
  h.input.files[0].size = 1;
  h.context.decodeBackgroundBlob = async () => { throw new Error('Lia could not read this background image. Try another static PNG, JPEG, or WebP.'); };
  await h.policy.handleBackgroundUpload();
  assert.equal(h.writes.length, 0);
  assert.equal(h.state.settings.bgVal, 'asset:old');
  assert.match(h.alerts[1], /could not read this background image/);
});

function editorHarness({ upload, save } = {}) {
  const state = { activeProfileId: 'a', activeProfile: { id: 'a', tiles: [] }, tiles: [],
    settings: { columns: 2, rows: 1 }, searchWidget: {}, notesWidget: {} };
  const form = { dataset: {} };
  const fields = Object.fromEntries(['id', 'title', 'url', 'image', 'file'].map(name => [name, { value: '' }]));
  fields.title.value = 'Synthetic upload'; fields.url.value = 'https://example.test'; fields.file.files = [{}];
  const cleaned = [], writes = [], paints = [], alerts = [];
  const context = loadFunctions(['handleSave', 'persistEditorTile'], {
    state, form, fields, editorSessionId: 1, editorMonogramColor: '', URL, Error,
    crypto: { randomUUID: () => 'new-tile' },
    document: { querySelector: () => ({ value: 'upload' }) },
    findTile: id => state.tiles.find(tile => tile.id === id), normalizeUrl: value => value, canonicalShortcutUrl: value => value,
    isSupportedShortcutUrl: () => true, MAX_SHORTCUT_URL_LENGTH: 2048, MAX_SHORTCUT_TITLE_LENGTH: 48,
    truncateCodePoints: (value, max) => [...value].slice(0, max).join(''),
    isProfileAssetRef: value => value.startsWith('asset:'),
    persistUploadedIcon: upload || (async () => 'asset:new'),
    setTileEditorSaving: saving => { form.dataset.saving = String(saving); },
    faviconForUrl: () => 'https://example.test/icon.png',
    enqueueActiveProfileSave: operation => operation(),
    searchCellKeys: () => new Set(), notesCellKeys: () => new Set(), positionKey: (x,y) => `${x}:${y}`,
    findOpenPosition: occupied => [0, 1].map(x => ({ x, y: 0 })).find(pos => !occupied.has(`${pos.x}:0`)),
    showGridFullMessage: () => alerts.push('full'), alert: text => alerts.push(text),
    assertActiveProfileWithinStorageLimit() {},
    saveProfileRecord: async profile => { if (save) await save(profile); writes.push(profile); },
    activateIconView() {}, renderChangedTiles: tiles => paints.push(...tiles), updateGridLayout() {}, closeEditor() {},
    scheduleProfileAssetCleanup: ref => cleaned.push(ref)
  });
  return { ...context, context, state, form, fields, cleaned, writes, paints, alerts };
}

test('editor locks before image processing and rebases placement before writing', async () => {
  const gate = deferred();
  let uploads = 0;
  const h = editorHarness({ upload: () => { uploads++; return gate.promise; } });
  const first = h.policy.handleSave({ preventDefault() {} });
  await h.policy.handleSave({ preventDefault() {} });
  assert.equal(uploads, 1);
  assert.equal(h.form.dataset.saving, 'true');
  h.state.tiles = [{ id: 'intervening', x: 0, y: 0 }];
  gate.resolve('asset:new');
  await first;
  assert.equal(h.state.tiles.length, 2);
  assert.equal(h.state.tiles[1].x, 1);
  assert.equal(h.writes.length, 1);
  assert.equal(h.form.dataset.saving, 'false');
});

for (const change of ['close', 'profile', 'deleted']) {
  test(`editor abandons pending image processing after ${change}`, async () => {
    const gate = deferred();
    const h = editorHarness({ upload: () => gate.promise });
    if (change === 'deleted') {
      h.state.tiles = [{ id: 'existing', image: '', x: 0, y: 0 }];
      h.fields.id.value = 'existing';
    }
    const pending = h.policy.handleSave({ preventDefault() {} });
    if (change === 'close') h.context.editorSessionId++;
    else if (change === 'profile') h.state.activeProfileId = 'b';
    else h.state.tiles = [];
    gate.resolve('asset:new');
    await pending;
    assert.equal(h.writes.length, 0);
    assert.deepEqual(h.cleaned, ['asset:new']);
  });
}

test('an editor write failure retains live tiles and releases its busy state and candidate asset', async () => {
  const failure = new Error('save failed');
  const h = editorHarness({ save: async () => { throw failure; } });
  await assert.rejects(h.policy.handleSave({ preventDefault() {} }), failure);
  assert.deepEqual(h.state.tiles, []);
  assert.equal(h.form.dataset.saving, 'false');
  assert.deepEqual(h.cleaned, ['asset:new']);
});

test('invalid uploaded icons unlock the editor without writing', async () => {
  const h = editorHarness({ upload: async () => { throw new Error('invalid icon'); } });
  await h.policy.handleSave({ preventDefault() {} });
  assert.equal(h.writes.length, 0);
  assert.equal(h.form.dataset.saving, 'false');
  assert.deepEqual(h.alerts, ['invalid icon']);
});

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
