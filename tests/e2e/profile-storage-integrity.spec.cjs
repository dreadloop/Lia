const { test, expect } = require("./fixtures.cjs");
const { problems, dialogError } = require("./page-helpers.cjs");

const INDEX_KEY = "liaProfilesIndex:v3";
const HOT_KEY = "liaHotProfileRecord:v1";
const recordKey = (id) => `liaProfile:v2:${id}`;

async function openLia(context, extensionId) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  return page;
}

// Leaves the first profile visible and stored active, with a second profile stored.
async function addSecondProfile(page) {
  return page.evaluate(async () => {
    const first = state.activeProfileId;
    await handleAddProfile();
    const second = state.activeProfileId;
    await switchProfile(first);
    return { first, second };
  });
}

const storedNames = (page, id) => page.evaluate(async ({ id: profileId, indexKey, hotKey }) => {
  const key = `liaProfile:v2:${profileId}`;
  const stored = await chrome.storage.local.get([indexKey, hotKey, key]);
  return {
    index: stored[indexKey].find((summary) => summary.id === profileId)?.name,
    record: stored[key]?.name,
    hot: stored[hotKey]?.id === profileId ? stored[hotKey].name : null
  };
}, { id, indexKey: INDEX_KEY, hotKey: HOT_KEY });

test("renaming the stored-active profile from a lagging tab survives a fresh load", async ({
  context, extensionId, liaPage
}) => {
  const { first, second } = await addSecondProfile(liaPage);
  const otherTab = await openLia(context, extensionId);
  // Tab 1 keeps showing the first profile, as when a slow preload or a failed
  // Notes draft defers its refresh.
  await liaPage.evaluate(() => { globalThis.synchronizeExternalStorageChanges = async () => false; });
  await otherTab.evaluate((id) => switchProfile(id), second);
  await expect.poll(() => otherTab.evaluate(() => state.activeProfileId)).toBe(second);
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(first);

  await liaPage.evaluate((id) => renameProfile(id, "Renamed"), second);

  const freshTab = await openLia(context, extensionId);
  expect(await freshTab.evaluate(() => state.activeProfile.name)).toBe("Renamed");
  expect(await storedNames(freshTab, second)).toEqual({ index: "Renamed", record: "Renamed", hot: "Renamed" });
});

test("startup ignores a stale hot mirror instead of rewriting the index from it", async ({
  context, extensionId, liaPage
}) => {
  const { second } = await addSecondProfile(liaPage);
  await liaPage.evaluate(async (id) => {
    await switchProfile(id);
    await renameProfile(id, "Renamed");
  }, second);
  await liaPage.evaluate(async ({ hotKey }) => {
    const stored = await chrome.storage.local.get(hotKey);
    await chrome.storage.local.set({ [hotKey]: { ...stored[hotKey], name: "Profile 2" } });
  }, { hotKey: HOT_KEY });

  const freshTab = await openLia(context, extensionId);
  expect(await freshTab.evaluate(() => state.activeProfile.name)).toBe("Renamed");
  expect(await storedNames(freshTab, second)).toEqual({ index: "Renamed", record: "Renamed", hot: "Renamed" });
});

test("an unreadable inactive profile is reported by export and switching, not dropped silently", async ({
  liaPage
}) => {
  const { first, second } = await addSecondProfile(liaPage);
  await liaPage.evaluate((id) => chrome.storage.local.set({ [`liaProfile:v2:${id}`]: "damaged" }), second);
  await liaPage.locator("#controlBar").hover();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  const downloadPromise = liaPage.waitForEvent("download");
  await liaPage.locator("#exportConfigButton").click();
  const exported = JSON.parse(require("node:fs").readFileSync(await (await downloadPromise).path(), "utf8"));
  await expect(liaPage.getByRole("alertdialog", { name: "This export is incomplete" })).toBeVisible();
  await expect(liaPage.locator("#noticeBody li")).toHaveText(["1 profile that could not be read"]);
  await liaPage.locator("#closeNoticeButton").click();
  expect(exported.profiles.map((profile) => profile.id)).toEqual([first]);

  await liaPage.evaluate((id) => switchProfile(id), second);
  await expect(problems(liaPage)).toHaveText(["Lia could not open this profile. Its saved data may be damaged."]);
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(first);
  expect(await liaPage.evaluate(async () => (await chrome.storage.local.get("liaActiveProfileId:v1"))["liaActiveProfileId:v1"])).toBe(first);
});

test("deleting the open profile skips a damaged neighbor, and says so when none is left", async ({ liaPage }) => {
  const { first, second } = await addSecondProfile(liaPage);
  await liaPage.evaluate(() => handleAddProfile());
  const deleteOpenProfile = async () => {
    await liaPage.evaluate(() => openProfileDeleteDialog(state.activeProfileId));
    await liaPage.locator("#confirmProfileDeleteButton").click();
  };
  const profiles = () => liaPage.evaluate(() => ({ active: state.activeProfileId, ids: state.profiles.map((p) => p.id) }));

  await liaPage.evaluate((id) => chrome.storage.local.set({ [`liaProfile:v2:${id}`]: "damaged" }), second);
  await deleteOpenProfile();
  await expect(liaPage.locator("#profileDeleteDialog")).toBeHidden();
  expect(await profiles()).toEqual({ active: first, ids: [first, second] });

  await deleteOpenProfile();
  await expect(dialogError(liaPage)).toHaveText(
    "This profile was not deleted, because Lia could not open another one to replace it. Add a new profile, then delete this one."
  );
  await expect(liaPage.locator("#confirmProfileDeleteButton")).toBeEnabled();
  expect(await profiles()).toEqual({ active: first, ids: [first, second] });
});

test.describe("with saved shortcuts", () => {
  test.use({ seedShortcuts: true });

  test('queued mode and Notes color changes preserve preceding layout saves', async ({ liaPage }) => {
    const result = await liaPage.evaluate(async () => {
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      const blocker = enqueueActiveProfileSave(() => gate);
      // The default grid has 11 columns, indexed 0 through 10.
      const tiles = state.tiles.map((tile, index) => index ? tile : { ...tile, x: 10, y: 5 });
      const move = saveTiles(tiles);
      const mode = handleSearchModeChange('chat');
      release();
      await Promise.all([blocker, move, mode]);
      const tile = { x: state.tiles[0].x, y: state.tiles[0].y };
      const searchMove = persistSearchLayout(profile => prepareSearchDrop(
        profile.tiles, profile.searchWidget, notesCellKeys(profile.notesWidget), { x: 0, y: 0 }, gridBounds()
      ));
      notesColorModeInputs.find(input => input.value === 'custom').checked = true;
      notesCustomColorInput.value = '#abcdef';
      const color = handleNotesConfigSave({ preventDefault() {} });
      await Promise.all([searchMove, color]);
      return { tile, mode: state.searchWidget.mode, searchX: state.searchWidget.x,
        searchY: state.searchWidget.y, color: state.notesWidget.customColor };
    });
    expect(result).toEqual({ tile: { x: 10, y: 5 }, mode: 'chat', searchX: 0, searchY: 0, color: '#abcdef' });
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
        profilesEnabled: true, controlBarPosition: state.controlBarPosition, autoHideControlBar: true }).then(() => 'saved', error => error.name);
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
});
