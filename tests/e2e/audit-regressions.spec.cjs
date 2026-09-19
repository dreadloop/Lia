const { test, expect } = require('./fixtures.cjs');

test('resize followed by a failed theme save preserves committed settings', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    await setTheme('light');
    const input = settingsElement('columnsInput');
    input.value = '13';
    await updateGridDimension('columns', input);
    const separate = state.settings !== state.activeProfile.settings;
    const original = saveProfileRecord;
    saveProfileRecord = async () => { throw new Error('Injected save failure'); };
    try { await setTheme('dark'); } catch {} finally { saveProfileRecord = original; }
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    return { separate, live: state.settings.theme, committed: state.activeProfile.settings.theme, stored: stored.settings.theme };
  });
  expect(result).toEqual({ separate: true, live: 'light', committed: 'light', stored: 'light' });
});

test('queued mode and Notes color changes preserve preceding layout saves', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const blocker = enqueueActiveProfileSave(() => gate);
    const tiles = state.tiles.map((tile, index) => index ? tile : { ...tile, x: 11, y: 5 });
    const move = saveTiles(tiles);
    const mode = handleSearchModeChange('chat');
    release();
    await Promise.all([blocker, move, mode]);
    const tile = { x: state.tiles[0].x, y: state.tiles[0].y };
    const searchMove = persistSearchLayout(profile => ({ searchWidget: { ...profile.searchWidget, x: 0, y: 0 } }));
    notesColorModeInputs.find(input => input.value === 'custom').checked = true;
    notesCustomColorInput.value = '#abcdef';
    const color = handleNotesConfigSave({ preventDefault() {} });
    await Promise.all([searchMove, color]);
    return { tile, mode: state.searchWidget.mode, searchX: state.searchWidget.x,
      searchY: state.searchWidget.y, color: state.notesWidget.customColor };
  });
  expect(result).toEqual({ tile: { x: 11, y: 5 }, mode: 'chat', searchX: 0, searchY: 0, color: '#abcdef' });
});

test('a save started during destination preload finishes before the profile view commits', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const sourceId = state.activeProfileId;
    await handleAddProfile();
    const destinationId = state.activeProfileId;
    await switchProfile(sourceId);
    const originalPreload = preloadActiveIcons;
    const originalSave = saveProfileRecord;
    let releasePreload, startedPreload, releaseSave, startedSave;
    const preloadGate = new Promise(resolve => { releasePreload = resolve; });
    const preloadStarted = new Promise(resolve => { startedPreload = resolve; });
    const saveGate = new Promise(resolve => { releaseSave = resolve; });
    const saveStarted = new Promise(resolve => { startedSave = resolve; });
    preloadActiveIcons = async (...args) => { startedPreload(); await preloadGate; return originalPreload(...args); };
    saveProfileRecord = async (...args) => { startedSave(); await saveGate; return originalSave(...args); };
    try {
      const switching = switchProfile(destinationId);
      await preloadStarted;
      const saving = saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'Saved during preload' }));
      await saveStarted;
      releasePreload();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      releaseSave();
      await Promise.all([switching, saving]);
      const source = await storageGet(profileRecordKey(sourceId));
      return { identity: state.activeProfileId === destinationId && state.activeProfile.id === destinationId,
        tiles: state.tiles.map(tile => tile.id).join(',') === state.activeProfile.tiles.map(tile => tile.id).join(','),
        saved: source.tiles[0].title };
    } finally { preloadActiveIcons = originalPreload; saveProfileRecord = originalSave; }
  });
  expect(result).toEqual({ identity: true, tiles: true, saved: 'Saved during preload' });
});

test('Notes preserves imported code points and restores a failed hide toggle', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    await persistWidgetLayout(profile => ({ notesWidget: { ...profile.notesWidget, enabled: true, text: profile.notesWidget.text } }));
    state.notesDraft = '😀'.repeat(MAX_NOTES_TEXT_LENGTH);
    state.notesDraftRevision++;
    await flushNotesDraft();
    const length = [...state.notesWidget.text].length;
    state.notesDraft += 'x';
    state.notesDraft = 'new draft';
    state.notesDraftRevision++;
    const original = saveProfileRecord;
    saveProfileRecord = async () => { throw new Error('Injected save failure'); };
    showNotesWidgetToggle.checked = false;
    let failed = false;
    try { await handleNotesVisibilityChange(); } catch { failed = true; } finally { saveProfileRecord = original; }
    return { length, failed, checked: showNotesWidgetToggle.checked, enabled: state.notesWidget.enabled };
  });
  expect(result).toEqual({ length: 10000, failed: true, checked: true, enabled: true });
});

test('configuration validators reject an invalid-input matrix without changing storage', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const profile = structuredClone(state.activeProfile);
    profile.searchWidget.enabled = false;
    profile.notesWidget.enabled = false;
    const baseline = { format: EXPORT_FORMAT, version: EXPORT_VERSION, type: 'config', assets: [],
      activeProfileId: profile.id, profiles: [profile] };
    const changes = [
      p => { p.version = 999; },
      p => { p.format = 'other'; },
      p => { p.profiles = []; },
      p => { p.profiles.push(structuredClone(p.profiles[0])); },
      p => { p.profiles[0].tiles[1].id = p.profiles[0].tiles[0].id; },
      p => { p.profiles[0].tiles[0].url = 'javascript:alert(1)'; },
      p => { p.profiles[0].tiles[0].x = 1000; },
      p => { Object.assign(p.profiles[0].tiles[1], { x: p.profiles[0].tiles[0].x, y: p.profiles[0].tiles[0].y }); },
      p => { p.profiles[0].searchWidget.customSearchUrl = 'https://example.test/?q=missing'; p.profiles[0].searchWidget.engine = 'custom'; },
      p => { p.assets = [{ id: 'asset-1', dataUrl: 'data:image/png;base64,AQID' }]; },
      p => { p.profiles[0].tiles[0].imageAssetId = 'asset-99'; },
      p => { p.profiles[0].notesWidget.text = 'x'.repeat(10001); }
    ];
    const before = JSON.stringify(await chrome.storage.local.get(null));
    const valid = validateConfigExport(baseline).profiles[0].id === profile.id;
    const rejected = changes.map(change => {
      const payload = structuredClone(baseline); change(payload);
      try { validateConfigExport(payload); return false; } catch { return true; }
    });
    return { valid, rejected, unchanged: before === JSON.stringify(await chrome.storage.local.get(null)) };
  });
  expect(result.valid).toBe(true);
  expect(result.rejected).toEqual(Array(12).fill(true));
  expect(result.unchanged).toBe(true);
});

test('a wholly malformed stored index is backed up without triggering onboarding', async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await storageSet(PROFILES_INDEX_KEY, [{ id: 123, name: 'damaged index' }]);
  });
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  const recovery = await liaPage.evaluate(async () => ({
    backup: await storageGet(CORRUPT_PROFILES_BACKUP_KEY),
    onboarding: state.shouldShowOnboarding,
    profiles: state.profiles.length
  }));
  expect(recovery.backup.profiles).toEqual([{ id: 123, name: 'damaged index' }]);
  expect(recovery.onboarding).toBe(false);
  expect(recovery.profiles).toBe(1);
});
