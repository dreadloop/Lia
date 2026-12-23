const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions } = require('./app-source-helper.cjs');
const { truncateCodePoints } = require('../title-policy.js');

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function backgroundHarness({ store, save, decode } = {}) {
  const settings = { bgType: 'upload', bgVal: 'asset:old', bgColorHint: '' };
  const state = { activeProfileId: 'a', activeProfile: { id: 'a', settings }, settings, backgroundUploadRequestId: 0 };
  const writes = [], cleaned = [], revoked = [], messages = [], statuses = [];
  const file = { type: 'image/png', size: 1, arrayBuffer: async () => new Uint8Array([1]).buffer };
  const fieldElements = { bgImageField: { id: 'field' }, bgUrlInput: { value: 'https://example.test/old.png' } };
  let decodedId = 0;
  const context = loadFunctions(['handleBackgroundUpload', 'formatByteLimit'], {
    state, Blob, Uint8Array, Error, settingsElement: id => fieldElements[id],
    BACKGROUND_UPLOAD_TYPES: new Set(['image/png']), MAX_BACKGROUND_UPLOAD_BYTES: 1024, MAX_BACKGROUND_SOURCE_BYTES: 4096,
    staticBackgroundFormatContentType: () => 'image/png',
    backgroundDimensionsAreSafe: () => true,
    decodeBackgroundBlob: decode || (async () => ({
      objectUrl: `blob:${++decodedId}`, colorHint: '#112233', image: { naturalWidth: 1, naturalHeight: 1 }
    })),
    storeProfileAssetBlob: store || (async () => 'asset:new'),
    enqueueActiveProfileSave: operation => operation(), sanitizeSettings: value => ({ ...value }),
    assertActiveProfileWithinStorageLimit() {},
    saveProfileRecord: async profile => { if (save) await save(profile); writes.push(profile); },
    releasePreloadedBackground() {}, backgroundSourceIdentity: (type, ref) => `${type}:${ref}`,
    scheduleBackgroundDerivativeFromDecoded() {}, renderBackground() {},
    isProfileAssetRef: value => value?.startsWith('asset:'),
    scheduleProfileAssetCleanup: ref => cleaned.push(ref),
    setBackgroundStatus: text => statuses.push(text),
    setImageFieldMessage: (field, text) => { if (text) messages.push(text); },
    setImageFieldLocal() {}, updateBackgroundSettingsUI() {},
    backgroundLocalImage: {},
    URL: { revokeObjectURL: url => revoked.push(url) }
  });
  return { ...context, context, state, writes, cleaned, revoked, messages, statuses, file, fieldElements };
}

test('background superseded during persistence releases its decoded image and schedules reference-checked cleanup', async () => {
  const started = deferred();
  const gate = deferred();
  const h = backgroundHarness({ save: async () => { started.resolve(); await gate.promise; } });
  const sourceSettings = h.state.settings;
  const upload = h.policy.handleBackgroundUpload(h.file, 'bg.png');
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
  const first = h.policy.handleBackgroundUpload(h.file, 'bg.png');
  await new Promise(resolve => setImmediate(resolve));
  const second = h.policy.handleBackgroundUpload(h.file, 'bg.png');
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
    const upload = h.policy.handleBackgroundUpload(h.file, 'bg.png');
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
    await assert.rejects(h.policy.handleBackgroundUpload(h.file, 'bg.png'), error);
    assert.equal(h.state.settings.bgVal, 'asset:old');
    assert.equal(h.state.activeProfile.settings.bgVal, 'asset:old');
    assert.deepEqual(h.cleaned, ['asset:new']);
    assert.deepEqual(h.revoked, ['blob:1']);
    assert.match(h.statuses.at(-1), /could not save/);
  });
}

test('invalid and undecodable backgrounds do not change settings or leak decoded images', async () => {
  const h = backgroundHarness();
  h.file.size = 8192;
  await h.policy.handleBackgroundUpload(h.file, 'bg.png');
  assert.equal(h.writes.length, 0);
  assert.match(h.messages[0], /static PNG, JPEG, or WebP background no larger than/);
  h.file.size = 1;
  h.context.decodeBackgroundBlob = async () => { throw new Error('Lia could not read this background image. Try another static PNG, JPEG, or WebP.'); };
  await h.policy.handleBackgroundUpload(h.file, 'bg.png');
  assert.equal(h.writes.length, 0);
  assert.equal(h.state.settings.bgVal, 'asset:old');
  assert.match(h.messages[1], /could not read this background image/);
});

test('a background over the stored limit is saved as its compacted copy', async () => {
  const stored = [];
  const h = backgroundHarness({ store: async (blob) => { stored.push(blob); return 'asset:new'; } });
  const compacted = new Blob([new Uint8Array(512)], { type: 'image/jpeg' });
  const sources = [];
  h.context.compactBackgroundUpload = async (blob) => { sources.push(blob); return compacted; };
  h.file.size = 2048;
  h.file.arrayBuffer = async () => new Uint8Array(2048).buffer;
  await h.policy.handleBackgroundUpload(h.file, 'Pasted image');
  assert.equal(sources.length, 1);
  assert.equal(sources[0].size, 2048);
  assert.deepEqual(stored, [compacted]);
  assert.equal(h.state.settings.bgVal, 'asset:new');
  assert.deepEqual(h.messages, []);
});

test('a background that cannot be compacted reports in the field and keeps the current one', async () => {
  const h = backgroundHarness();
  h.context.compactBackgroundUpload = async () => {
    throw new Error('This image is still larger than 1 MB after compression. Use a smaller or less detailed image.');
  };
  h.file.size = 2048;
  h.file.arrayBuffer = async () => new Uint8Array(2048).buffer;
  await h.policy.handleBackgroundUpload(h.file, 'Pasted image');
  assert.equal(h.writes.length, 0);
  assert.equal(h.state.settings.bgVal, 'asset:old');
  assert.match(h.messages[0], /still larger than .* after compression/);
  assert.equal(h.statuses.at(-1), '');
});

function editorHarness({ upload, save, localIcon = { blob: {}, image: 'data:image/png;base64,AA==', name: 'icon.png' } } = {}) {
  const state = { activeProfileId: 'a', activeProfile: { id: 'a', tiles: [] }, tiles: [],
    settings: { columns: 2, rows: 1 }, searchWidget: {}, notesWidget: {} };
  const form = { dataset: {} };
  const fields = Object.fromEntries(['id', 'title', 'url', 'image'].map(name => [name, { value: '' }]));
  fields.title.value = 'Synthetic upload'; fields.url.value = 'https://example.test';
  const cleaned = [], writes = [], paints = [], alerts = [];
  const context = loadFunctions(['handleSave', 'persistEditorTile', 'currentEditorSession', 'readEditorDraft', 'editorDraftTile', 'rememberedIconUrl'], {
    state, form, fields, dialog: { open: true }, editorSessionId: 1, editorOpenedTitle: '', editorMonogramColor: '', editorMonogramText: '', editorMonogramFill: true, editorLocalIcon: localIcon, URL, Error,
    crypto: { randomUUID: () => 'new-tile' },
    document: { querySelector: () => ({ value: 'image' }) },
    findTile: id => state.tiles.find(tile => tile.id === id), normalizeUrl: value => value, canonicalShortcutUrl: value => value,
    isAddableShortcutUrl: () => true, shortcutUrlProblem: () => '', isHttpUrl: () => true, MAX_URL_LENGTH: 8192, MAX_SHORTCUT_TITLE_LENGTH: 48,
    truncateCodePoints,
    isProfileAssetRef: value => value.startsWith('asset:'),
    storeProfileAssetBlob: upload || (async () => 'asset:new'),
    setTileEditorSaving: saving => { form.dataset.saving = String(saving); },
    faviconForUrl: () => 'https://example.test/icon.png',
    enqueueActiveProfileSave: operation => operation(),
    searchCellKeys: () => new Set(), notesCellKeys: () => new Set(), positionKey: (x,y) => `${x}:${y}`,
    findOpenPosition: occupied => [0, 1].map(x => ({ x, y: 0 })).find(pos => !occupied.has(`${pos.x}:0`)),
    showGridFullMessage: () => alerts.push('full'), clearDialogError() {}, tileImageField: {}, setImageFieldMessage: (_field, text) => alerts.push(text), MAX_URL_LENGTH: 8192,
    console: { error() {} }, setDialogError: text => alerts.push(text), reportProblem: text => alerts.push(text),
    assertActiveProfileWithinStorageLimit() {},
    saveProfileRecord: async profile => { if (save) await save(profile); writes.push(profile); },
    activateIconView() {}, renderChangedTiles: tiles => paints.push(...tiles), updateGridLayout() {}, closeEditor() {},
    tileElements: new Map(), revealTileElement() {}, markNewShortcuts() {},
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

for (const change of ['close', 'dialog close before its close event', 'profile', 'deleted']) {
  test(`editor abandons pending image processing after ${change}`, async () => {
    const gate = deferred();
    const h = editorHarness({ upload: () => gate.promise });
    if (change === 'deleted') {
      h.state.tiles = [{ id: 'existing', image: '', x: 0, y: 0 }];
      h.fields.id.value = 'existing';
    }
    const pending = h.policy.handleSave({ preventDefault() {} });
    if (change === 'close') h.context.editorSessionId++;
    else if (change.startsWith('dialog close')) h.context.dialog.open = false;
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

test('an icon storage failure alerts, unlocks the editor, and writes nothing', async () => {
  const h = editorHarness({ upload: async () => { throw new Error('storage full'); } });
  await h.policy.handleSave({ preventDefault() {} });
  assert.equal(h.writes.length, 0);
  assert.equal(h.form.dataset.saving, 'false');
  assert.deepEqual(h.alerts, ['Lia could not save this icon. Try again, or choose another image.']);
});

test('an already stored local icon saves without writing a new asset', async () => {
  const h = editorHarness({
    upload: async () => assert.fail('No new asset is stored'),
    localIcon: { image: 'asset:existing' }
  });
  await h.policy.handleSave({ preventDefault() {} });
  assert.equal(h.writes.length, 1);
  assert.equal(h.state.tiles[0].image, 'asset:existing');
});

test('uploaded icon read failures reach the editor field without selecting the icon', async () => {
  const failure = new Error('Synthetic I/O failure');
  const messages = [];
  const saveButton = { disabled: false };
  const duplicateButton = { disabled: false };
  const copyTileButton = { disabled: false };
  const sandbox = loadFunctions(['handleEditorLocalIcon', 'syncEditorStoreButtons'], {
    editorLocalIcon: null, editorLocalIconRequestId: 0, editorLocalIconLoading: false, dialog: { open: true }, tileImageField: {},
    saveButton, duplicateButton, copyTileButton, copyToMenu: { dataset: {} },
    closeCopyToMenu() { assert.fail('The Copy to menu was not open'); },
    form: { dataset: { saving: 'false' } },
    setImageFieldMessage: (_field, text) => messages.push(text),
    setImageFieldLocal() { assert.fail('A failed read must not show a selected icon'); },
    updateFaviconPreview() { assert.fail('A failed read must not update the preview'); },
    normalizeUploadedIcon: async () => { throw failure; }
  });
  const pending = sandbox.policy.handleEditorLocalIcon({}, 'icon.png');
  assert.equal(saveButton.disabled, true, 'Save waits for the image it would store');
  assert.equal(duplicateButton.disabled, true, 'Save new waits for the image it would store');
  assert.equal(copyTileButton.disabled, true, 'Save to waits for the image it would store');
  await pending;
  assert.equal(saveButton.disabled, false);
  assert.equal(duplicateButton.disabled, false);
  assert.equal(copyTileButton.disabled, false);
  assert.equal(sandbox.editorLocalIcon, null);
  assert.deepEqual(messages, ['', 'Lia could not read this icon image. Use a static PNG, JPEG, WebP, or ICO.']);
});

test('uploaded icon write failures are surfaced by the editor instead of falling back', async () => {
  const failure = new Error('Synthetic I/O failure');
  const alerts = [];
  const saves = [];
  const form = { dataset: {} };
  const { policy } = loadFunctions(['handleSave', 'currentEditorSession', 'readEditorDraft', 'editorDraftTile', 'rememberedIconUrl'], {
    state: { activeProfileId: 'a' }, form, dialog: { open: true }, Error, editorSessionId: 1, editorOpenedTitle: '', editorMonogramColor: '', editorMonogramText: '', editorMonogramFill: true,
    fields: { id: { value: '' }, title: { value: 'Title' }, url: { value: 'https://example.test' }, image: { value: '' } },
    editorLocalIcon: { blob: {}, image: 'data:image/png;base64,AA==', name: 'icon.png' },
    document: { querySelector: () => ({ value: 'image' }) },
    findTile: () => null, canonicalShortcutUrl: value => value, isAddableShortcutUrl: () => true, shortcutUrlProblem: () => '',
    truncateCodePoints: value => value, MAX_SHORTCUT_TITLE_LENGTH: 48,
    setTileEditorSaving: saving => { form.dataset.saving = String(saving); },
    storeProfileAssetBlob: async () => { throw failure; },
    persistEditorTile: async tile => { saves.push(tile); return tile; },
    clearDialogError() {}, tileImageField: {}, setImageFieldMessage: (_field, text) => alerts.push(text), MAX_URL_LENGTH: 8192,
    console: { error() {} }, setDialogError: text => alerts.push(text), reportProblem: text => alerts.push(text), scheduleProfileAssetCleanup() {}
  });
  await policy.handleSave({ preventDefault() {} });
  assert.deepEqual(alerts, ['Lia could not save this icon. Try again, or choose another image.']);
  assert.deepEqual(saves, []);
  assert.equal(form.dataset.saving, 'false');
});
