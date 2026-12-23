const { test, expect } = require("./fixtures.cjs");
const { revealControls, addShortcut, openShortcutEditor, readActiveProfile, dialogError } = require("./page-helpers.cjs");

// Configuration import and export.
// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("an invalid configuration import leaves the current profile untouched", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  await liaPage.locator("#importConfigButton").click();
  await liaPage.locator("#importFileInput").setInputFiles({
    name: "invalid-lia-config.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"format":"not-lia","version":2}')
  });

  await expect(dialogError(liaPage)).toHaveText("This isn't a Lia export file.");
  await expect(liaPage.locator(".tile")).toHaveCount(5);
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

test('configuration replacement wins over saves queued during asset preparation with reused IDs', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const incoming = structuredClone(state.activeProfile);
    incoming.settings.theme = 'dark';
    const config = {
      profiles: [incoming], activeProfileId: incoming.id, profilesEnabled: false,
      controlBarPosition: state.controlBarPosition, autoHideControlBar: false
    };
    const original = externalizeProfilesAssets;
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    externalizeProfilesAssets = async (...args) => { entered(); await gate; return original(...args); };
    try {
      const importing = applyImportedConfig(config);
      await started;
      state.settings.theme = 'light';
      const staleSave = saveSettings();
      const staleRename = renameProfile(incoming.id, 'Stale name');
      release();
      await Promise.all([importing, staleSave, staleRename]);
      const stored = await storageGet(profileRecordKey(incoming.id));
      return { live: state.settings.theme, stored: stored.settings.theme, name: stored.name, expectedName: incoming.name };
    } finally { externalizeProfilesAssets = original; }
  });
  expect(result.live).toBe('dark');
  expect(result.stored).toBe('dark');
  expect(result.name).toBe(result.expectedName);
});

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
    const messages = [];
    const original = { confirmConfigImport, showProfileCopyNotification, reportProblem };
    confirmConfigImport = async () => true;
    showProfileCopyNotification = message => messages.push(message);
    reportProblem = message => messages.push(message);
    try {
      importKind = 'config';
      await handleImportFile(new File([JSON.stringify(payload)], 'synthetic.json', { type: 'application/json' }));
      const stored = await storageGet(profileRecordKey(payload.profiles[0].id));
      return { messages, title: stored.tiles[0].title };
    } finally { ({ confirmConfigImport, showProfileCopyNotification, reportProblem } = original); }
  }, payload);
  expect(result).toEqual({ messages: ['Configuration imported.'], title: 'Imported title' });
});

test('a rejected asset-bearing configuration import writes no orphan asset batch', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const profile = structuredClone(state.activeProfile);
    profile.tiles[0].image = 'data:image/png;base64,synthetic';
    // Startup keeps saving disposable caches (failed icons, cache metadata) on
    // timers, so compare everything except those.
    const disposable = new Set([ICON_CACHE_KEY, BACKGROUND_CACHE_KEY, BACKGROUND_DERIVATIVE_CACHE_KEY,
      FAILED_ICON_URLS_KEY, CONTEXT_MENU_STATE_KEY]);
    const snapshot = async () => JSON.stringify(Object.entries(await chrome.storage.local.get(null))
      .filter(([key]) => !disposable.has(key)));
    const before = await snapshot();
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
    return { error, combined, unchanged: await snapshot() === before };
  });
  expect(result).toEqual({ error: 'StorageConflictError', combined: true, unchanged: true });
});

test("a cancelled configuration import keeps the existing view and reports no success", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const oldProfile = state.activeProfileId;
    const profiles = structuredClone(await loadAllProfileRecords());
    const payload = { format: EXPORT_FORMAT, version: EXPORT_VERSION, type: "config", assets: [], profiles,
      activeProfileId: oldProfile, profilesEnabled: state.profilesEnabled,
      controlBarPosition: state.controlBarPosition, autoHideControlBar: state.autoHideControlBar };
    const originalFlush = flushNotesDraft;
    const messages = [];
    flushNotesDraft = async () => false;
    const original = { confirmConfigImport, showProfileCopyNotification, reportProblem };
    confirmConfigImport = async () => true;
    showProfileCopyNotification = message => messages.push(message);
    reportProblem = message => messages.push(message);
    try {
      openImportDialog("config");
      await handleImportFile(new File([JSON.stringify(payload)], "synthetic.json"));
      return { messages, sameProfile: state.activeProfileId === oldProfile, stillOpen: importDialog.open };
    } finally { flushNotesDraft = originalFlush; ({ confirmConfigImport, showProfileCopyNotification, reportProblem } = original); }
  });
  expect(result).toEqual({ messages: [], sameProfile: true, stillOpen: true });
});

test("a configuration export round-trips multiple profiles and widget state", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#profilesContainer")).toBeVisible();
  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#addProfileButton").click();
  await expect(liaPage.locator(".profile-row")).toHaveCount(2);
  await liaPage.evaluate(async () => {
    state.settings.glassMode = "glass";
    applyGlassMode();
    await saveSettings();
    await persistWidgetLayout(profile => ({
      notesWidget: { ...profile.notesWidget, colorMode: "default", customColor: "#204060" }
    }));
  });

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  const downloadPromise = liaPage.waitForEvent("download");
  await liaPage.locator("#exportConfigButton").click();
  const download = await downloadPromise;
  const exportPath = await download.path();
  expect(exportPath).toBeTruthy();

  await addShortcut(liaPage, "roundtrip-change.test", "Temporary change");
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  await liaPage.locator("#importConfigButton").click();
  await liaPage.locator("#importFileInput").setInputFiles(exportPath);
  await expect(liaPage.locator("#importSummaryNow")).toHaveText("2 profiles, 6 shortcuts");
  await expect(liaPage.locator("#importSummaryFile")).toHaveText(/^2 profiles, 5 shortcuts, exported /);
  await liaPage.locator("#importConfirmDialog").getByRole("button", { name: "Replace everything" }).click();
  await expect(liaPage.locator("#profileCopyMessage")).toHaveText("Configuration imported.");

  await expect.poll(() => liaPage.evaluate(async () => {
    const values = await chrome.storage.local.get("liaProfilesIndex:v3");
    return values["liaProfilesIndex:v3"]?.length;
  })).toBe(2);
  await expect(liaPage.getByText("Temporary change", { exact: true })).toHaveCount(0);
  const restored = await readActiveProfile(liaPage);
  expect(restored.searchWidget.enabled).toBe(true);
  expect(restored.notesWidget.enabled).toBe(false);
  expect(restored.notesWidget).toMatchObject({ colorMode: "default", customColor: "#204060" });
  expect(restored.settings.glassMode).toBe("glass");
});

test('an unsuccessful Notes save prevents an incomplete export', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    let downloaded = false;
    const originalSave = saveProfileRecord, originalDownload = downloadExport;
    saveProfileRecord = async () => { throw namedError('StorageError', 'Quota exceeded'); };
    downloadExport = () => { downloaded = true; };
    try {
      state.notesDraft = 'Keep this draft';
      state.notesDraftRevision++;
      await exportConfig();
      return { downloaded, draft: state.notesDraft, committed: state.notesWidget.text, failed: state.notesSaveFailed };
    } finally { saveProfileRecord = originalSave; downloadExport = originalDownload; }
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

test('padded JPEG uploads survive reload and a failed configuration write', async ({ liaPage }) => {
  const jpeg = await liaPage.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 8;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#426780'; ctx.fillRect(0, 0, 8, 8);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'));
    return [...new Uint8Array(await blob.arrayBuffer()), 0, 255, 0, 255];
  });
  const upload = { name: 'padded.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg) };
  await openShortcutEditor(liaPage, 'https://padded-jpeg.test/');
  await liaPage.locator('#tileTitle').fill('Padded JPEG');
  await liaPage.getByRole('radio', { name: 'Image', exact: true }).click();
  await liaPage.locator('#tileFile').setInputFiles(upload);
  await liaPage.waitForFunction(() => Boolean(editorLocalIcon?.blob));
  await liaPage.locator('#saveTileButton').click();
  await expect(liaPage.locator('#tileDialog')).not.toHaveAttribute('open', '');
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  await revealControls(liaPage);
  await liaPage.locator('#settingsButton').click();
  await liaPage.locator('#bgTypeSelect').selectOption('image');
  await liaPage.locator('#bgUploadInput').setInputFiles(upload);
  await expect.poll(() => liaPage.evaluate(() => document.querySelector('#backgroundImageLayer').style.backgroundImage)).toContain('blob:');
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.bgVal).toMatch(/^lia-asset:/);
  const baseline = await readActiveProfile(liaPage);
  expect(baseline.tiles.find(tile => tile.title === 'Padded JPEG').image).toMatch(/^lia-asset:/);

  const result = await liaPage.evaluate(async () => {
    const keys = [PROFILES_INDEX_KEY, ACTIVE_PROFILE_KEY, HOT_PROFILE_RECORD_KEY, profileRecordKey(state.activeProfileId)];
    const before = await chrome.storage.local.get(keys);
    const original = structuredClone(state.activeProfile);
    const incoming = { ...structuredClone(original), id: 'synthetic-import', name: 'Incoming', tiles: [] };
    const write = storageSetItems;
    storageSetItems = async () => { throw namedError('StorageError', 'Synthetic import failure'); };
    let errorName;
    try { await applyImportedConfig({ profiles: [incoming], activeProfileId: incoming.id }); }
    catch (error) { errorName = error.name; }
    finally { storageSetItems = write; }
    const refs = [original.settings.bgVal, original.tiles.find(tile => tile.title === 'Padded JPEG').image];
    const readable = await Promise.all(refs.map(async ref => (await readProfileAssetBlob(ref)).size > 0));
    return { before, after: await chrome.storage.local.get(keys), errorName, readable, activeId: state.activeProfileId };
  });
  expect(result.errorName).toBe('StorageError');
  expect(result.after).toEqual(result.before);
  expect(result.activeId).toBe(baseline.id);
  expect(result.readable).toEqual([true, true]);
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  expect(await readActiveProfile(liaPage)).toEqual(baseline);
  await expect(liaPage.getByText('Padded JPEG', { exact: true })).toBeVisible();
  expect(await liaPage.evaluate(() => document.querySelector('#backgroundImageLayer').style.backgroundImage)).toContain('blob:');
});

// Imports a dark configuration with uploaded icons and a background, and
// records what each frame showed while it was applied.
const importWithImages = (page, { preload = "normal" } = {}) => page.evaluate(async (preloadMode) => {
  const image = async (index, width, height) => {
    const canvas = new OffscreenCanvas(width, height);
    const drawing = canvas.getContext("2d");
    drawing.fillStyle = `hsl(${index * 40} 80% 50%)`;
    drawing.fillRect(0, 0, width, height);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  };
  const profile = structuredClone(state.activeProfile);
  profile.settings = { ...profile.settings, theme: "dark", bgType: "upload", bgVal: await image(8, 2400, 1350) };
  for (const [index, tile] of profile.tiles.entries()) {
    Object.assign(tile, { title: `Imported ${index}`, y: tile.y + 1, image: await image(index, 128, 128) });
  }
  const config = { profiles: [profile], activeProfileId: profile.id, profilesEnabled: true,
    controlBarPosition: state.controlBarPosition, autoHideControlBar: state.autoHideControlBar };
  if (preloadMode === "fails") globalThis.preloadActiveIcons = async () => { throw new Error("synthetic preload failure"); };
  if (preloadMode === "hangs") globalThis.preloadActiveIcons = () => new Promise(() => {});

  const frames = [];
  let sampling = true;
  const sample = () => {
    const tiles = [...document.querySelectorAll("#shortcutList .tile")];
    frames.push({
      imported: tiles.filter((tile) => tile.textContent.includes("Imported")).length,
      icons: tiles.filter((tile) => getComputedStyle(tile.querySelector(".icon-art")).backgroundImage.includes("blob:")).length,
      background: getComputedStyle(backgroundImageLayer).backgroundImage.includes("blob:"),
      dark: document.documentElement.dataset.theme === "dark",
      switcher: !profilesContainer.hidden,
      sliding: tiles.some((tile) => tile.getAnimations().some((animation) => animation.transitionProperty === "transform"))
    });
    if (sampling) requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
  const committed = await applyImportedConfig(config);
  await new Promise((resolve) => setTimeout(resolve, 400));
  sampling = false;
  return { committed, count: profile.tiles.length, frames };
}, preload);

test("an imported configuration appears in one frame with its icons and background", async ({ liaPage }) => {
  const { committed, count, frames } = await importWithImages(liaPage);
  expect(committed).toBe(true);
  const shown = frames.filter((frame) => frame.imported || frame.background || frame.dark || frame.switcher);
  expect(shown.length).toBeGreaterThan(0);
  const complete = { imported: count, icons: count, background: true, dark: true, switcher: true, sliding: false };
  expect(shown.filter((frame) => JSON.stringify(frame) !== JSON.stringify(complete))).toEqual([]);
});

for (const preload of ["fails", "hangs"]) {
  test(`a stored import still appears when preparing its images ${preload}`, async ({ liaPage }) => {
    const { committed, count, frames } = await importWithImages(liaPage, { preload });
    expect(committed).toBe(true);
    expect(frames.at(-1)).toEqual({ imported: count, icons: count, background: true, dark: true, switcher: true, sliding: false });
  });
}

test("closing the page before an import appears leaves its replaced data listed for cleanup", async ({ liaPage }) => {
  await importWithImages(liaPage);
  const old = await liaPage.evaluate(async () => {
    const replaced = { key: profileRecordKey(state.activeProfileId), refs: state.profiles.flatMap((p) => p.assetRefs) };
    const incoming = { ...structuredClone(state.activeProfile), id: "synthetic-import", name: "Incoming", tiles: [] };
    incoming.settings = { ...incoming.settings, bgType: "solid", bgVal: "#204060" };
    // Hold the import where a closing page would interrupt it.
    globalThis.preloadActiveIcons = () => new Promise(() => {});
    void applyImportedConfig({ profiles: [incoming], activeProfileId: incoming.id, profilesEnabled: true,
      controlBarPosition: state.controlBarPosition, autoHideControlBar: state.autoHideControlBar });
    return replaced;
  });
  expect(old.refs.length).toBeGreaterThan(1);
  const stored = () => liaPage.evaluate(async ({ key, refs }) => {
    const items = await chrome.storage.local.get(null);
    return { record: key in items, listed: refs.every((ref) => (items[PROFILE_ASSET_CLEANUP_KEY] || []).includes(ref)) };
  }, old);
  await expect.poll(stored).toEqual({ record: false, listed: true });

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe("synthetic-import");
  await expect.poll(() => liaPage.evaluate(async (refs) => {
    const items = await chrome.storage.local.get(null);
    return refs.filter((ref) => profileAssetStorageKey(profileAssetId(ref)) in items);
  }, old.refs), { timeout: 15_000 }).toEqual([]);
});
