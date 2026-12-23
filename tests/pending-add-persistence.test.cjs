const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const searchPolicy = require("../search-policy.js");
const notesPolicy = require("../widget-layout-policy.js");
const { higherContrastLabelColor } = require("../label-color-policy.js");

function createHarness({ notesResult = true, notesError = null } = {}) {
  const settings = { columns: 11, rows: 7 };
  const profile = (id) => ({ id, settings, tiles: [],
    searchWidget: { ...searchPolicy.createDefaultSearchWidget(settings), enabled: false },
    notesWidget: { ...notesPolicy.createDefaultNotesWidget(settings), text: "saved" }
  });
  const records = new Map([['a', profile('a')], ['b', profile('b')]]);
  const state = { activeProfileId: 'a', activeProfile: records.get('a'), profiles: [{ id: 'a' }, { id: 'b' }],
    tiles: [], searchWidget: records.get('a').searchWidget,
    settings: { glassMode: 'opaque' }, notesWidget: records.get('a').notesWidget, notesDraft: 'unsaved draft' };
  const notesInput = { value: state.notesDraft };
  const queue = [{ id: 'request-1', profileId: 'a', url: 'https://example.test/', title: 'Example' }];
  let tileId = 0;
  const errors = [];
  const events = [];
  const marked = [];
  const controls = { failSave: false, failAck: false, storedActiveId: 'a' };
  const harness = loadFunctions([
    'processExternalStorageChanges', 'retainExternalStorageChanges', 'synchronizeExternalStorageChanges',
    'processPendingAddRequests', 'drainPendingAddRequests', 'drainPendingAddRequestsUnlocked',
    'enqueueActiveProfileSave', 'isPendingAddRequest', 'findOpenPositionForProfile',
    'positionKey', 'storePendingNotice', 'mergePendingNotice', 'renderNotesWidget', 'applyNotesAppearance', 'normalizeProfilesIndex', 'unnamedMarker'
  ], {
    renderEmptyProfileHint() {}, reapplyWidgetPreviews() {},
    EMPTY_PROFILE_HINT_DISMISSED_KEY: "emptyHint",
    renderNotesSaveStatus() {}, endStaleFadedShortcutUndo() {},
    notesConfigDialog: { open: false },
    state, notesInput, document: { activeElement: null },
    notesWidgetElement: { dataset: {}, style: { setProperty() {} } }, showNotesWidgetToggle: {},
    effectiveThemeIsDark: () => false, higherContrastLabelColor,
    console: { warn() {} }, activeProfileSaveOperation: Promise.resolve(), profileSwitchStorageOperation: Promise.resolve(), pendingAddProcessing: null,
    PROFILES_ENABLED_KEY: 'profilesEnabled', CONTROL_BAR_POSITION_KEY: 'controlPosition',
    AUTO_HIDE_CONTROL_BAR_KEY: 'autoHide',
    ACTIVE_PROFILE_KEY: 'activeProfile', PROFILES_INDEX_KEY: 'profilesIndex',
    PENDING_ADD_REQUESTS_KEY: 'pendingAdds', PENDING_NOTICE_KEY: 'notice',
    CONNECTED_FEATURES_CONSENT_KEY: 'consent',
    MAX_STORED_ID_LENGTH: 128, MAX_SHORTCUT_TITLE_LENGTH: 48, MAX_URL_LENGTH: 8192,
    MAX_PROFILES: 5, MAX_PROFILES_STORAGE_BYTES: 40_000_000, isProfileAssetRef: () => false,
    profileRecordKey: (id) => `profile:${id}`,
    flushNotesDraft: async () => { if (notesError) throw notesError; return notesResult; },
    clearGridDimensionPreview() {}, loadExternalProfileStateCandidate: async () => controls.refreshCandidateId
      ? { activeProfile: records.get(controls.refreshCandidateId) } : null,
    reportStorageChangeError: (error) => errors.push(error),
    MAX_PENDING_NOTICE_REQUESTS: 100, withProfileStorageLock: (operation) => operation(),
    storageGet: async key => {
      if (key === 'notice') return controls.notice;
      if (!key.startsWith('profile:')) return queue;
      const id = key.slice('profile:'.length);
      return controls.unreadable?.has(id) ? undefined : records.get(id);
    },
    storageSet: async (key, value) => { if (key === 'notice') controls.notice = value; },
    storageGetItems: async () => ({ profilesIndex: [...records.keys()].map(id => ({ id })), activeProfile: controls.storedActiveId }),
    loadProfileRecord: async (id) => records.get(id),
    sanitizeProfileRecord: raw => raw,
    profileRecordMatchesCommitted: (left, right) => JSON.stringify(left) === JSON.stringify(right),
    canonicalShortcutUrl: (url) => url, parseUrl: (url) => new URL(url), isSupportedShortcutUrl: () => true,
    isTile: () => true, sanitizeSettings: (value) => ({ ...value }),
    ...searchPolicy, ...notesPolicy,
    createTileFromUrl: (url, position) => ({ id: `tile-${++tileId}`, url: url.href, ...position }),
    titleFromUrl: (url) => url.hostname,
    saveProfileRecords: async (profiles, options) => {
      assert.deepEqual(Array.from(options.summaries, summary => summary.id), [...records.keys()]);
      assert.equal(options.activeProfileId, controls.storedActiveId);
      events.push('save');
      if (controls.conflicts > 0) {
        controls.conflicts--;
        throw Object.assign(new Error('another tab wrote'), { name: 'StorageConflictError' });
      }
      if (controls.failSave) throw new Error('save failed');
      profiles.forEach((profile) => records.set(profile.id, profile));
    },
    markNewShortcuts: (ids) => marked.push(...ids),
    acknowledgePendingAddRequests: async (ids) => {
      events.push('ack');
      if (controls.failAck) return false;
      for (let index = queue.length - 1; index >= 0; index -= 1) {
        if (ids.includes(queue[index].id)) queue.splice(index, 1);
      }
      return true;
    },
    activateIconView() {}, updateGridLayout() {}, renderSearchWidget() {}, renderTiles() {}, renderProfilesMenu() {}
  });
  return { ...harness, state, records, queue, errors, events, marked, controls, notesInput };
}

for (const outcome of ['rejection', 'superseded']) {
  test(`pending additions still drain after Notes ${outcome} without erasing its draft`, async () => {
    const error = new Error('notes failed');
    const h = createHarness({ notesError: outcome === 'rejection' ? error : null, notesResult: false });
    await h.policy.processExternalStorageChanges({ activeProfile: { newValue: 'b' }, pendingAdds: { newValue: h.queue } });
    assert.equal(h.state.activeProfileId, 'a');
    assert.equal(h.records.get('a').tiles.length, 1);
    assert.equal(h.records.get('a').notesWidget.text, 'saved');
    assert.equal(h.state.notesDraft, 'unsaved draft');
    assert.equal(h.notesInput.value, 'unsaved draft');
    assert.equal(h.queue.length, 0);
    assert.deepEqual(h.events, ['save', 'ack']);
    assert.deepEqual(h.errors, outcome === 'rejection' ? [error] : []);
  });
}

test('a failed pending-add save remains queued and retries exactly once', async () => {
  const h = createHarness();
  h.controls.failSave = true;
  await assert.rejects(h.policy.processPendingAddRequests(), /save failed/);
  assert.equal(h.queue.length, 1);
  assert.equal(h.records.get('a').tiles.length, 0);
  assert.equal(h.state.tiles.length, 0);
  assert.deepEqual(h.events, ['save']);
  // A failed add shows no "new" dot.
  assert.deepEqual(h.marked, []);
  h.controls.failSave = false;
  await h.policy.processPendingAddRequests();
  await h.policy.processPendingAddRequests();
  assert.equal(h.records.get('a').tiles.length, 1);
  assert.equal(h.queue.length, 0);
  assert.deepEqual(h.marked, [h.records.get('a').tiles[0].id]);
});

test('an acknowledgement failure cannot duplicate a persisted addition on retry', async () => {
  const h = createHarness();
  h.controls.failAck = true;
  await h.policy.processPendingAddRequests();
  assert.equal(h.queue.length, 1);
  assert.equal(h.records.get('a').tiles.length, 1);
  h.controls.failAck = false;
  await h.policy.processPendingAddRequests();
  assert.equal(h.records.get('a').tiles.length, 1);
  assert.equal(h.queue.length, 0);
  // The retry finds the shortcut already added and marks nothing more.
  assert.equal(h.marked.length, 1);
});

test('a pending-add conflict retries without requiring another storage event', async () => {
  const h = createHarness();
  h.controls.conflicts = 1;
  await h.policy.processPendingAddRequests();
  assert.equal(h.records.get('a').tiles.length, 1);
  assert.equal(h.queue.length, 0);
  assert.deepEqual(h.events, ['save', 'save', 'ack']);
});

test('repeated pending-add conflicts stay unacknowledged after the bounded retry', async () => {
  const h = createHarness();
  h.controls.conflicts = 3;
  await assert.rejects(h.policy.processPendingAddRequests(), { name: 'StorageConflictError' });
  assert.equal(h.queue.length, 1);
  assert.equal(h.records.get('a').tiles.length, 0);
  assert.deepEqual(h.events, ['save', 'save']);
});

test('pending additions retain their requested inactive profile after refresh failure', async () => {
  const h = createHarness({ notesError: new Error('notes failed') });
  h.queue[0].profileId = 'b';
  await h.policy.processExternalStorageChanges({ activeProfile: { newValue: 'b' }, pendingAdds: { newValue: h.queue } });
  assert.equal(h.records.get('b').tiles.length, 1);
  assert.equal(h.records.get('a').tiles.length, 0);
  assert.equal(h.state.activeProfileId, 'a');
  assert.equal(h.state.notesDraft, 'unsaved draft');
});

test('a newly created remote profile remains the add destination when local summaries are stale', async () => {
  const h = createHarness({ notesError: new Error('notes failed') });
  h.state.profiles = [{ id: 'a' }];
  h.queue[0].profileId = 'b';
  await h.policy.processExternalStorageChanges({ activeProfile: { newValue: 'b' }, pendingAdds: { newValue: h.queue } });
  assert.equal(h.records.get('b').tiles.length, 1);
  assert.equal(h.records.get('a').tiles.length, 0);
  assert.equal(h.state.activeProfileId, 'a');
});


test('a removed destination falls back to the stored active profile without resurrecting a stale local profile', async () => {
  const h = createHarness({ notesError: new Error('notes failed') });
  h.controls.storedActiveId = 'b';
  h.records.delete('a');
  await h.policy.processExternalStorageChanges({ activeProfile: { newValue: 'b' }, pendingAdds: { newValue: h.queue } });
  assert.equal(h.records.has('a'), false);
  assert.equal(h.records.get('b').tiles.length, 1);
  assert.equal(h.queue.length, 0);
});

test('an unreadable destination record falls back to the stored active profile instead of dropping the request', async () => {
  const h = createHarness();
  h.queue[0].profileId = 'b';
  h.queue.push({ ...h.queue[0], id: 'request-2' });
  h.controls.unreadable = new Set(['b']);
  await h.policy.processPendingAddRequests();
  assert.equal(h.records.get('a').tiles.length, 2);
  assert.equal(h.records.get('b').tiles.length, 0);
  assert.equal(h.queue.length, 0);
});

test('an unreadable stored active record still leaves the other destinations unaffected', async () => {
  const h = createHarness();
  h.queue[0].profileId = 'b';
  h.controls.unreadable = new Set(['a']);
  await h.policy.processPendingAddRequests();
  assert.equal(h.records.get('b').tiles.length, 1);
  assert.equal(h.queue.length, 0);
});

test('an incomplete stored profile selection leaves additions queued without writes', async () => {
  const h = createHarness();
  h.controls.storedActiveId = 'missing';
  await h.policy.processPendingAddRequests();
  assert.equal(h.queue.length, 1);
  assert.deepEqual(h.events, []);
});


test('an index-only refresh must flush Notes before committing a different stored selection', async () => {
  const error = new Error('notes failed');
  const h = createHarness({ notesError: error });
  h.controls.refreshCandidateId = 'b';
  await h.policy.processExternalStorageChanges({ profilesIndex: { newValue: [{ id: 'a' }, { id: 'b' }] } });
  assert.deepEqual(h.errors, [error]);
  assert.equal(h.state.activeProfileId, 'a');
  assert.equal(h.state.notesDraft, 'unsaved draft');
});

for (const destinations of [['a', 'a', 'a'], ['b', 'b', 'b'], ['a', 'b', 'a', 'b']]) {
  test(`queued batch accumulates distinct positions for ${destinations.join(',')}`, async () => {
    const h = createHarness();
    h.queue.splice(0, h.queue.length, ...destinations.map((profileId, index) => ({
      id: `batch-${index}`, profileId, url: `https://example.test/${index}`, title: '😀'.repeat(30)
    })));
    h.controls.failAck = true;
    await h.policy.processPendingAddRequests();
    for (const id of ['a', 'b']) {
      const tiles = h.records.get(id).tiles;
      assert.equal(tiles.length, destinations.filter(value => value === id).length);
      assert.equal(new Set(tiles.map(tile => `${tile.x}:${tile.y}`)).size, tiles.length);
      assert.ok(tiles.every(tile => tile.title === '😀'.repeat(30)));
    }
    h.controls.failAck = false;
    await h.policy.processPendingAddRequests();
    assert.equal(h.queue.length, 0);
    assert.equal([...h.records.values()].reduce((sum, profile) => sum + profile.tiles.length, 0), destinations.length);
  });
}

test('batch capacity counts previous additions and preserves successful requests across failed writes', async () => {
  const h = createHarness();
  h.records.get('a').settings = { columns: 1, rows: 1 };
  h.queue.push({ ...h.queue[0], id: 'request-2' });
  h.controls.failSave = true;
  await assert.rejects(h.policy.processPendingAddRequests(), /save failed/);
  assert.equal(h.queue.length, 2);
  h.controls.failSave = false;
  await h.policy.processPendingAddRequests();
  assert.equal(h.records.get('a').tiles.length, 1);
  assert.equal(h.records.get('a').tiles[0].pendingAddRequestId, 'request-1');
  assert.equal(h.queue.length, 0);
});

test('a page that does not fit is named, later ones are counted, and a retry counts once', async () => {
  const h = createHarness();
  h.records.get('a').settings = { columns: 1, rows: 1 };
  const [first] = h.queue;
  h.queue.push({ ...first, id: 'request-2', title: ' Weather ' });
  h.controls.failAck = true;
  await h.policy.processPendingAddRequests();
  assert.equal(h.controls.notice.message, '"Weather" was not added because the grid is full.');
  // The request is still queued, so the next drain refuses it again.
  h.controls.failAck = false;
  await h.policy.processPendingAddRequests();
  assert.equal(h.controls.notice.message, '"Weather" was not added because the grid is full.');
  h.queue.push({ ...first, id: 'request-3', title: 'News' });
  await h.policy.processPendingAddRequests();
  assert.equal(h.controls.notice.message, '2 pages were not added because the grid is full.');
});

for (const failSave of [false, true]) {
  test(`pending-add drain uses the imported store after replacement (${failSave ? 'failed save remains queued' : 'saved and acknowledged'})`, async () => {
    const h = createHarness();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const importing = h.policy.enqueueActiveProfileSave(async () => {
      await gate;
      h.records.delete('a');
      h.controls.storedActiveId = 'b';
      h.state.activeProfileId = 'b';
      h.state.activeProfile = h.records.get('b');
      h.state.profiles = [{ id: 'b' }];
      h.state.searchWidget = h.state.activeProfile.searchWidget;
      h.state.notesWidget = h.state.activeProfile.notesWidget;
      h.state.profileStoreGeneration = 1;
    });
    h.controls.failSave = failSave;
    const draining = h.policy.processPendingAddRequests();
    assert.equal(h.policy.processPendingAddRequests(), draining, 'concurrent drains share one outcome');
    assert.deepEqual(h.events, []);
    release();
    await importing;
    if (failSave) {
      await assert.rejects(draining, /save failed/);
      assert.equal(h.queue.length, 1);
      assert.deepEqual(h.events, ['save']);
      h.controls.failSave = false;
      await h.policy.processPendingAddRequests();
    } else {
      await draining;
    }
    assert.equal(h.queue.length, 0);
    assert.equal(h.records.get('b').tiles.length, 1);
    assert.equal(h.records.get('b').tiles[0].pendingAddRequestId, 'request-1');
    await h.policy.processPendingAddRequests();
    assert.equal(h.records.get('b').tiles.length, 1);
    assert.deepEqual(h.events, failSave ? ['save', 'save', 'ack'] : ['save', 'ack']);
  });
}
