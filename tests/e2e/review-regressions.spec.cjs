const { test, expect } = require('./fixtures.cjs');

// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test('confirmed configuration replacement works after reload with unopened inactive profiles', async ({ liaPage }) => {
  const payload = await liaPage.evaluate(async () => {
    await handleAddProfile();
    const profiles = structuredClone(await loadAllProfileRecords());
    profiles[0].tiles[0].title = 'Imported title';
    return { format: 'lia-export', version: 2, type: 'config', assets: [], profiles,
      activeProfileId: state.activeProfileId, profilesEnabled: true, controlBarPosition: state.controlBarPosition,
      autoHideControlBar: state.autoHideControlBar, profileKeyboardShortcutsEnabled: true };
  });
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  const result = await liaPage.evaluate(async payload => {
    const messages = [], originalAlert = alert, originalConfirm = confirm;
    globalThis.alert = message => messages.push(message);
    globalThis.confirm = () => true;
    try {
      importKind = 'config';
      await handleImportFile(new File([JSON.stringify(payload)], 'synthetic.json', { type: 'application/json' }));
      const stored = await storageGet(profileRecordKey(payload.profiles[0].id));
      return { messages, title: stored.tiles[0].title };
    } finally { globalThis.alert = originalAlert; globalThis.confirm = originalConfirm; }
  }, payload);
  expect(result).toEqual({ messages: ['Configuration imported.'], title: 'Imported title' });
});

test('onboarding rebases choices on preceding queued shortcut edits', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    let release, entered;
    const started = new Promise(resolve => { entered = resolve; });
    const blocker = enqueueActiveProfileSave(() => new Promise(resolve => { release = resolve; entered(); }));
    await started;
    onboardingDraft = { ...prepareOnboardingDraftFromControls(), settings: { ...state.settings, theme: 'dark' },
      searchWidget: { ...state.searchWidget, engine: 'google' } };
    const edit = saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'Queued edit' }));
    const setup = applyOnboardingSetup().then(() => 'saved', error => error.name);
    release();
    await Promise.all([blocker, edit]);
    const outcome = await setup;
    return { outcome, title: state.tiles[0].title, theme: state.settings.theme,
      engine: state.searchWidget.engine, storedEngine: (await storageGet(profileRecordKey(state.activeProfileId))).searchWidget.engine };
  });
  expect(result).toEqual({ outcome: 'saved', title: 'Queued edit', theme: 'dark', engine: 'google', storedEngine: 'google' });
});

test('onboarding reports cancellation when a queued import replaces its store generation', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    let release, entered;
    const started = new Promise(resolve => { entered = resolve; });
    const blocker = enqueueActiveProfileSave(() => new Promise(resolve => { release = resolve; entered(); }));
    await started;
    const config = { profiles: [structuredClone(state.activeProfile)], activeProfileId: state.activeProfileId,
      profilesEnabled: false, controlBarPosition: state.controlBarPosition, autoHideControlBar: true,
      profileKeyboardShortcutsEnabled: true };
    const importing = applyImportedConfig(config);
    await Promise.resolve();
    await Promise.resolve();
    onboardingDraft = prepareOnboardingDraftFromControls();
    const setup = applyOnboardingSetup().then(() => 'saved', error => error.name);
    release();
    await Promise.all([blocker, importing]);
    return { outcome: await setup, visibleError: !onboardingSetupError.hidden };
  });
  expect(result).toEqual({ outcome: 'StorageConflictError', visibleError: true });
});

test('replacement detects a same-size inactive record change during asset preparation', async ({ liaPage, context }) => {
  const originalId = await liaPage.evaluate(() => state.activeProfileId);
  await liaPage.evaluate(() => handleAddProfile());
  const second = await context.newPage();
  await second.goto(liaPage.url());
  await second.locator('#controlBar:not(.is-loading)').waitFor();
  await liaPage.evaluate(async () => {
    const profiles = structuredClone(await loadAllProfileRecords());
    const originalPrepare = externalizeProfilesAssets;
    externalizeProfilesAssets = async (...args) => {
      await new Promise(resolve => { globalThis.releaseImport = resolve; globalThis.importPaused = true; });
      return originalPrepare(...args);
    };
    globalThis.importOutcome = applyImportedConfig({ profiles, activeProfileId: state.activeProfileId,
      profilesEnabled: true, controlBarPosition: state.controlBarPosition, autoHideControlBar: true,
      profileKeyboardShortcutsEnabled: true }).then(() => 'saved', error => error.name);
  });
  await liaPage.waitForFunction(() => globalThis.importPaused);
  await second.evaluate(async id => {
    const baseline = await loadProfileRecord(id);
    const changed = { ...baseline, tiles: baseline.tiles.map((tile, index) => index ? tile : { ...tile, title: 'Edited' }) };
    await enqueueActiveProfileSave(() => saveProfileRecord(changed, { baselineProfiles: [baseline] }));
  }, originalId);
  const result = await liaPage.evaluate(async id => {
    releaseImport();
    const outcome = await importOutcome;
    return { outcome, title: (await storageGet(profileRecordKey(id))).tiles[0].title };
  }, originalId);
  expect(result).toEqual({ outcome: 'StorageConflictError', title: 'Edited' });
});

test('a context-menu conflict retries with fresh storage and acknowledges once', async ({ liaPage, context }) => {
  const second = await context.newPage();
  await second.goto(liaPage.url());
  await second.locator('#controlBar:not(.is-loading)').waitFor();
  await second.evaluate(() => { storageChangeProcessing = new Promise(resolve => { globalThis.releaseChanges = resolve; }); });
  await liaPage.evaluate(async () => {
    const originalRead = storageGetItems;
    let paused = false;
    storageGetItems = async keys => {
      const stored = await originalRead(keys);
      if (!paused && keys.length === 2 && keys.includes(PROFILES_INDEX_KEY) && keys.includes(ACTIVE_PROFILE_KEY)) {
        paused = true;
        globalThis.readPaused = true;
        await new Promise(resolve => { globalThis.releaseRead = resolve; });
      }
      return stored;
    };
    await storageSet(PENDING_ADD_REQUESTS_KEY, [{ id: 'conflict-retry', profileId: state.activeProfileId,
      url: 'https://queued.example.invalid', title: 'Queued addition' }]);
    globalThis.drainOutcome = processPendingAddRequests().then(() => 'saved', error => error.name);
  });
  await liaPage.waitForFunction(() => globalThis.readPaused);
  await second.evaluate(() => saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'External longer title' })));
  const result = await liaPage.evaluate(async () => {
    releaseRead();
    const outcome = await drainOutcome;
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    const pending = await storageGet(PENDING_ADD_REQUESTS_KEY);
    return { outcome, title: stored.tiles[0].title,
      additions: stored.tiles.filter(tile => tile.pendingAddRequestId === 'conflict-retry').length, pending: pending.length };
  });
  await second.evaluate(() => releaseChanges());
  expect(result).toEqual({ outcome: 'saved', title: 'External longer title', additions: 1, pending: 0 });
});

test('stale onboarding choices cannot overwrite another tab’s profile edit', async ({ liaPage, context }) => {
  const second = await context.newPage();
  await second.goto(liaPage.url());
  await second.locator('#controlBar:not(.is-loading)').waitFor();
  await second.evaluate(() => {
    storageChangeProcessing = new Promise(resolve => { globalThis.releaseStorageChanges = resolve; });
    onboardingDraft = { ...prepareOnboardingDraftFromControls(), settings: { ...state.settings, theme: 'dark' } };
  });
  await liaPage.evaluate(() => saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'Newer edit' })));
  const result = await second.evaluate(async () => {
    let outcome;
    try { await applyOnboardingSetup(); outcome = 'saved'; } catch (error) { outcome = error.name; }
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    releaseStorageChanges();
    return { outcome, title: stored.tiles[0].title, theme: stored.settings.theme };
  });
  expect(result).toEqual({ outcome: 'StorageConflictError', title: 'Newer edit', theme: 'auto' });
});

test('queued shortcut saves preserve earlier title edits', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    let release;
    const blocker = enqueueActiveProfileSave(() => new Promise(resolve => { release = resolve; }));
    await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 0));
    const original = state.tiles;
    const first = saveTiles(original.map((tile, index) => index ? tile : { ...tile, title: 'First edit' }));
    const second = saveTiles(original.map((tile, index) => index === 1 ? { ...tile, title: 'Second edit' } : tile));
    release();
    await Promise.all([blocker, first, second]);
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    return stored.tiles.slice(0, 2).map(tile => tile.title);
  });
  expect(result).toEqual(['First edit', 'Second edit']);
});

test('shortcut edits reject collisions introduced by a preceding queued widget move', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    let release, entered;
    const started = new Promise(resolve => { entered = resolve; });
    const blocker = enqueueActiveProfileSave(() => new Promise(resolve => { release = resolve; entered(); }));
    await started;
    const originalTileY = state.tiles[0].y;
    const widgetMove = persistSearchLayout(profile => ({ searchWidget: { ...profile.searchWidget, x: 0, y: 1 } }));
    const shortcutMove = saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, x: 0, y: 1 }));
    const outcome = shortcutMove.catch(error => error.name);
    release();
    await Promise.all([blocker, widgetMove]);
    const name = await outcome;
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    return { name, tileMoved: stored.tiles[0].y !== originalTileY, searchY: stored.searchWidget.y };
  });
  expect(result).toEqual({ name: 'StorageConflictError', tileMoved: false, searchY: 1 });
});

test('an unsuccessful Notes save prevents an incomplete export', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    let downloaded = false;
    const originalSave = saveProfileRecord, originalDownload = downloadExport, originalAlert = alert;
    saveProfileRecord = async () => { throw namedError('StorageError', 'Quota exceeded'); };
    downloadExport = () => { downloaded = true; };
    globalThis.alert = () => {};
    try {
      state.notesDraft = 'Keep this draft';
      state.notesDraftRevision++;
      await exportConfig();
      return { downloaded, draft: state.notesDraft, committed: state.notesWidget.text, failed: state.notesSaveFailed };
    } finally { saveProfileRecord = originalSave; downloadExport = originalDownload; globalThis.alert = originalAlert; }
  });
  expect(result).toEqual({ downloaded: false, draft: 'Keep this draft', committed: '', failed: true });
});

test('exports wait for the latest Notes draft and pending profile writes', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    let payload;
    const originalDownload = downloadExport;
    downloadExport = value => { payload = value; };
    try {
      state.notesDraft = 'Latest unsaved draft';
      state.notesDraftRevision++;
      const saving = saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'Pending edit' }));
      await exportProfile();
      await saving;
      return { text: payload.profile.notesWidget.text, title: payload.profile.tiles[0].title };
    } finally { downloadExport = originalDownload; }
  });
  expect(result).toEqual({ text: 'Latest unsaved draft', title: 'Pending edit' });
});

test('simultaneous tab writes serialize validation with the storage write', async ({ liaPage, context }) => {
  const second = await context.newPage();
  await second.goto(liaPage.url());
  await second.locator('#controlBar:not(.is-loading)').waitFor();
  await second.evaluate(() => { storageChangeProcessing = new Promise(resolve => { globalThis.releaseStorageChanges = resolve; }); });
  await liaPage.evaluate(() => {
    const original = storageSetItems;
    storageSetItems = async items => {
      if (items[PROFILES_INDEX_KEY]) {
        globalThis.writeEntered = true;
        await new Promise(resolve => { globalThis.releaseWrite = resolve; });
      }
      return original(items);
    };
    globalThis.firstWrite = saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'First writer' }));
  });
  await expect.poll(() => liaPage.evaluate(() => globalThis.writeEntered)).toBe(true);
  await second.evaluate(() => {
    globalThis.secondWrite = setTheme('dark').then(() => 'saved', error => error.name);
  });
  await expect.poll(() => liaPage.evaluate(async () => (await navigator.locks.query()).pending.some(lock => lock.name === 'lia-profile-store'))).toBe(true);
  await liaPage.evaluate(async () => { releaseWrite(); await firstWrite; });
  const result = await second.evaluate(async () => {
    const outcome = await secondWrite;
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    releaseStorageChanges();
    return { outcome, title: stored.tiles[0].title, theme: stored.settings.theme };
  });
  expect(result).toEqual({ outcome: 'StorageConflictError', title: 'First writer', theme: 'auto' });
});

test('a stale profile index cannot discard a profile created in another tab', async ({ liaPage, context }) => {
  const second = await context.newPage();
  await second.goto(liaPage.url());
  await second.locator('#controlBar:not(.is-loading)').waitFor();
  await second.evaluate(() => { storageChangeProcessing = new Promise(resolve => { globalThis.releaseStorageChanges = resolve; }); });
  await liaPage.evaluate(() => handleAddProfile());
  const result = await second.evaluate(async () => {
    let name;
    try { await renameProfile(state.activeProfileId, 'Stale rename'); } catch (error) { name = error.name; }
    const index = await storageGet(PROFILES_INDEX_KEY);
    releaseStorageChanges();
    return { name, count: index.length, originalName: index[0].name };
  });
  expect(result).toEqual({ name: 'StorageConflictError', count: 2, originalName: 'Default' });
  await expect.poll(() => second.evaluate(() => state.profiles.length)).toBe(2);
});

test('concurrent fresh tabs create one coherent default profile', async ({ context, extensionId }) => {
  const first = await context.newPage(), second = await context.newPage();
  await Promise.all([first.goto(`chrome-extension://${extensionId}/newtab.html`), second.goto(`chrome-extension://${extensionId}/newtab.html`)]);
  await Promise.all([first.locator('#controlBar:not(.is-loading)').waitFor(), second.locator('#controlBar:not(.is-loading)').waitFor()]);
  const ids = await Promise.all([first.evaluate(() => state.activeProfileId), second.evaluate(() => state.activeProfileId)]);
  expect(ids[0]).toBe(ids[1]);
  expect(await first.evaluate(async () => (await storageGet(PROFILES_INDEX_KEY)).length)).toBe(1);
});

test('public records missing newer optional fields remain writable', async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    const stored = structuredClone(state.activeProfile);
    delete stored.settings.glassMode;
    delete stored.notesWidget;
    delete stored.searchWidget.mode;
    delete stored.searchWidget.chatbot;
    await storageSetItems({ [profileRecordKey(stored.id)]: stored, [HOT_PROFILE_RECORD_KEY]: stored });
  });
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  await liaPage.evaluate(() => setTheme('dark'));
  expect(await liaPage.evaluate(async () => (await storageGet(profileRecordKey(state.activeProfileId))).settings.theme)).toBe('dark');
});

test('a recovered active profile uses its actual index when checking its record baseline', async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await handleAddProfile();
    const stored = structuredClone(state.activeProfile);
    delete stored.name;
    await storageSetItems({ [profileRecordKey(stored.id)]: stored, [HOT_PROFILE_RECORD_KEY]: stored });
  });
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  const result = await liaPage.evaluate(async () => {
    let outcome;
    try { await setTheme('dark'); outcome = 'saved'; } catch (error) { outcome = error.name; }
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    return { outcome, name: stored.name, theme: stored.settings.theme };
  });
  expect(result).toEqual({ outcome: 'saved', name: 'Profile 2', theme: 'dark' });
});

test('duplicating the active profile includes its latest Notes draft', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const sourceId = state.activeProfileId;
    state.notesDraft = 'Copy this latest draft';
    state.notesDraftRevision++;
    await handleDuplicateProfile(sourceId);
    const source = await storageGet(profileRecordKey(sourceId));
    const copy = await storageGet(profileRecordKey(state.activeProfileId));
    return { sourceText: source.notesWidget.text, copyText: copy.notesWidget.text, copied: copy.id !== sourceId };
  });
  expect(result).toEqual({ sourceText: 'Copy this latest draft', copyText: 'Copy this latest draft', copied: true });
});

test('a stale tab cannot overwrite another tab’s committed profile edit', async ({ liaPage, context }) => {
  const second = await context.newPage();
  await second.goto(liaPage.url());
  await second.locator('#controlBar:not(.is-loading)').waitFor();
  await second.evaluate(() => {
    storageChangeProcessing = new Promise(resolve => { globalThis.releaseStorageChanges = resolve; });
  });
  await liaPage.evaluate(() => saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'Saved in first tab' })));
  const result = await second.evaluate(async () => {
    let errorName = '';
    try { await setTheme('dark'); } catch (error) { errorName = error.name; }
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    releaseStorageChanges();
    return { errorName, title: stored.tiles[0].title, theme: stored.settings.theme };
  });
  expect(result).toEqual({ errorName: 'StorageConflictError', title: 'Saved in first tab', theme: 'auto' });
  await expect.poll(() => second.evaluate(() => state.tiles[0].title)).toBe('Saved in first tab');
  await second.evaluate(() => setTheme('dark'));
  await expect.poll(() => liaPage.evaluate(() => state.settings.theme)).toBe('dark');
});

test('widget layout saves canonicalize fields and reject overlaps before storage', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    await persistSearchLayout(profile => ({ searchWidget: { ...profile.searchWidget, enabled: false } }));
    await persistSearchLayout({ searchWidget: { x: 0, y: 0 } });
    const canonical = structuredClone(state.activeProfile);
    const stored = await storageGet(profileRecordKey(canonical.id));
    let error;
    try { await persistSearchLayout({ searchWidget: { ...state.searchWidget, enabled: true, x: state.tiles[0].x, y: state.tiles[0].y } }); }
    catch (failure) { error = failure.name; }
    return { canonical: JSON.stringify(sanitizeProfileRecord(canonical, canonical.id)) === JSON.stringify(canonical),
      storedCanonical: profileStorageFingerprint(stored) === profileStorageFingerprint(canonical), error,
      unchanged: JSON.stringify(state.activeProfile) === JSON.stringify(canonical) };
  });
  expect(result).toEqual({ canonical: true, storedCanonical: true, error: 'StorageConflictError', unchanged: true });
});

for (const kind of ['summaries', 'view']) {
  for (const initiallyHidden of [true, false]) {
    test(`${kind} commits release the save queue with suspended frames (${initiallyHidden ? 'already hidden' : 'becomes hidden'})`, async ({ liaPage }) => {
      try {
        await liaPage.evaluate(async ({ kind, initiallyHidden }) => {
          const fixture = globalThis.hiddenCommitFixture = {
            originalRAF: requestAnimationFrame, originalCancel: cancelAnimationFrame,
            hidden: initiallyHidden, callback: null, result: null
          };
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => fixture.hidden ? 'hidden' : 'visible' });
          globalThis.requestAnimationFrame = fn => { fixture.callback = fn; return 99999; };
          globalThis.cancelAnimationFrame = () => {};
          const commit = enqueueActiveProfileSave(() => kind === 'summaries'
            ? commitExternalProfileSummaries(state.profiles)
            : commitProfileView(state.activeProfile, prepareProfileView(state.activeProfile)));
          await Promise.resolve(); await Promise.resolve();
          fixture.hidden = true;
          document.dispatchEvent(new Event('visibilitychange'));
          const save = saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'After hidden commit' }));
          fixture.completion = Promise.all([commit, save]).then(() => {
            fixture.result = { settled: true, title: state.tiles[0].title };
          });
        }, { kind, initiallyHidden });
        await expect.poll(() => liaPage.evaluate(() => hiddenCommitFixture.result))
          .toEqual({ settled: true, title: 'After hidden commit' });
      } finally {
        await liaPage.evaluate(async () => {
          const fixture = globalThis.hiddenCommitFixture;
          if (!fixture) return;
          globalThis.requestAnimationFrame = fixture.originalRAF;
          globalThis.cancelAnimationFrame = fixture.originalCancel;
          delete document.visibilityState;
          fixture.callback?.();
          await fixture.completion;
          delete globalThis.hiddenCommitFixture;
        });
      }
    });
  }
}

test('index repair retries skipped deferred record cleanup', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const index = await storageGet(PROFILES_INDEX_KEY);
    storageChangeProcessing = new Promise(() => {});
    await chrome.storage.local.set({ [PROFILES_INDEX_KEY]: [], 'liaProfile:v2:abandoned': { id: 'abandoned' } });
    const key = 'liaProfile:v2:abandoned';
    await removeUnreferencedProfileRecords([key, profileRecordKey(state.activeProfileId)]);
    const retained = state.profileRecordCleanupCandidates.size;
    await chrome.storage.local.set({ [PROFILES_INDEX_KEY]: index });
    for (let attempts = 0; attempts < 100 && state.profileRecordCleanupCandidates.size; attempts++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    return { retained, pending: state.profileRecordCleanupCandidates.size,
      removed: await storageGet(key) === null,
      activeRetained: Boolean(await storageGet(profileRecordKey(state.activeProfileId))) };
  });
  expect(result).toEqual({ retained: 2, pending: 0, removed: true, activeRetained: true });
});

test('a rejected asset-bearing configuration import writes no orphan asset batch', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const profile = structuredClone(state.activeProfile);
    profile.tiles[0].image = 'data:image/png;base64,synthetic';
    const before = await chrome.storage.local.get(null);
    const originalPrepare = prepareProfileAssetFromDataUrl, originalPersist = persistProfileStorage;
    prepareProfileAssetFromDataUrl = async () => ({ ref: profileAssetRef('synthetic-test', 1),
      storageKey: profileAssetStorageKey('synthetic-test'), dataUrlForStorage: 'synthetic bytes' });
    let combined = false;
    persistProfileStorage = async items => {
      combined = items[profileAssetStorageKey('synthetic-test')] === 'synthetic bytes'
        && items[profileRecordKey(profile.id)].tiles[0].image === profileAssetRef('synthetic-test', 1);
      throw namedError('StorageConflictError', 'Synthetic concurrent change', 'external-storage');
    };
    let error;
    try { await applyImportedConfig({ profiles: [profile], activeProfileId: profile.id }); }
    catch (failure) { error = failure.name; }
    finally { prepareProfileAssetFromDataUrl = originalPrepare; persistProfileStorage = originalPersist; }
    return { error, combined, unchanged: JSON.stringify(await chrome.storage.local.get(null)) === JSON.stringify(before) };
  });
  expect(result).toEqual({ error: 'StorageConflictError', combined: true, unchanged: true });
});

test('Notes layout sanitation retains committed text and draft while rejecting peer overlap', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    state.notesDraft = 'Fresh committed text'; state.notesDraftRevision++;
    await flushNotesDraft();
    state.notesDraft = 'Unsaved typing'; state.notesDraftRevision++;
    await persistWidgetLayout({ notesWidget: { enabled: false, text: 'Stale snapshot', customColor: '#ABCDEF' } });
    const before = profileStorageFingerprint(state.activeProfile);
    let code;
    try { await persistWidgetLayout({ notesWidget: { enabled: true, x: state.searchWidget.x, y: state.searchWidget.y } }); }
    catch (error) { code = error.code; }
    return { text: state.activeProfile.notesWidget.text, draft: state.notesDraft, color: state.notesWidget.customColor,
      code, unchanged: before === profileStorageFingerprint(state.activeProfile) };
  });
  expect(result).toEqual({ text: 'Fresh committed text', draft: 'Unsaved typing', color: '#abcdef', code: 'queued-layout', unchanged: true });
});

test('queued shortcut saves reject fractional grid cells without storage changes', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const before = profileStorageFingerprint(await storageGet(profileRecordKey(state.activeProfileId)));
    let code;
    try { await saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, x: 0.5 })); }
    catch (error) { code = error.code; }
    return { code, unchanged: before === profileStorageFingerprint(await storageGet(profileRecordKey(state.activeProfileId))) };
  });
  expect(result).toEqual({ code: 'queued-layout', unchanged: true });
});
