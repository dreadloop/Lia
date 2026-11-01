const { test, expect } = require("./fixtures.cjs");
const { revealControls, addShortcut } = require("./page-helpers.cjs");

// Profiles: independent collections, duplication, keyboard switching, and cross-tab changes.
// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("profiles preserve independent shortcut collections", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#enableProfilesToggle")).toBeChecked();
  await expect(liaPage.locator("#profilesContainer")).toBeVisible();

  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#addProfileButton").click();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await expect(liaPage.locator(".tile")).toHaveCount(0);

  await addShortcut(liaPage, "profile-two.test", "Profile two shortcut");
  await revealControls(liaPage);
  await liaPage.locator("#profilesButton").click();
  await liaPage.getByRole("button", { name: "Default", exact: true }).click();
  await expect(liaPage.locator(".tile")).toHaveCount(5);

  await revealControls(liaPage);
  await liaPage.locator("#profilesButton").click();
  await liaPage.getByRole("button", { name: "Profile 2", exact: true }).click();
  await expect(liaPage.getByText("Profile two shortcut", { exact: true })).toBeVisible();

  const mirror = await liaPage.evaluate(async () => {
    const activeId = (await chrome.storage.local.get("liaActiveProfileId:v1"))["liaActiveProfileId:v1"];
    const recordKey = `liaProfile:v2:${activeId}`;
    const stored = await chrome.storage.local.get([recordKey, "liaHotProfileRecord:v1"]);
    return {
      activeId,
      canonical: stored[recordKey],
      hot: stored["liaHotProfileRecord:v1"]
    };
  });
  expect(mirror.hot).toEqual(mirror.canonical);
  expect(mirror.hot.id).toBe(mirror.activeId);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await expect(liaPage.getByText("Profile two shortcut", { exact: true })).toBeVisible();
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

test("profile duplication waits for a queued rename", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const id = state.activeProfileId;
    let release, entered;
    const started = new Promise(resolve => { entered = resolve; });
    const blocker = enqueueProfileIndexMutation(async () => {
      entered();
      await new Promise(resolve => { release = resolve; });
    });
    await started;
    const renaming = renameProfile(id, "Renamed profile");
    const copying = handleDuplicateProfile(id);
    release();
    await Promise.all([blocker, renaming, copying]);
    return state.activeProfile.name;
  });
  expect(result).toBe("Renamed profile copy");
});

test("the default-on Option or Alt number shortcut can be disabled and remains safe", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeDisabled();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeChecked();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeEnabled();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#addProfileButton").click();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");

  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Default");
  await liaPage.keyboard.press("Alt+Digit2");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Switch profiles with" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).not.toBeChecked();
  await expect.poll(async () => liaPage.evaluate(async () => {
    const stored = await chrome.storage.local.get("liaProfileKeyboardShortcuts:v1");
    return stored["liaProfileKeyboardShortcuts:v1"];
  })).toBe(false);
  await liaPage.locator("#settingsButton").click();

  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Switch profiles with" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeChecked();
  await liaPage.locator("#settingsButton").click();

  await liaPage.locator("#searchInput").focus();
  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await liaPage.locator("#searchInput").blur();

  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Default");
  await expect(liaPage.locator(".tile")).toHaveCount(5);

  await revealControls(liaPage);
  await liaPage.locator("#addTileButton").click();
  await liaPage.getByRole("button", { name: "Cancel" }).focus();
  await liaPage.keyboard.press("Alt+Digit2");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Default");
  await liaPage.getByRole("button", { name: "Cancel" }).click();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeChecked();
  await liaPage.keyboard.press("Alt+Digit2");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
});

test("a stale storage refresh cannot repaint the profile selected by keyboard", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#addProfileButton").click();
  // Wait for the add/switch to Profile 2 to commit before issuing the
  // keyboard switch back; the aria-label updates atomically with
  // state.activeProfileId inside commitProfileView.
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator(".tile")).toHaveCount(5);

  await liaPage.evaluate(async () => {
    let releasePreload;
    const preloadGate = new Promise((resolve) => {
      releasePreload = resolve;
    });
    const originalPreloadActiveIcons = preloadActiveIcons;
    const originalCommitProfileView = commitProfileView;
    let shouldDelay = true;
    globalThis.__profileRaceCommits = [];
    globalThis.__releaseStaleProfilePreload = releasePreload;
    globalThis.__staleProfilePreloadEntered = false;
    globalThis.__staleProfilePreloadCompleted = false;
    preloadActiveIcons = async (...args) => {
      if (shouldDelay) {
        shouldDelay = false;
        globalThis.__staleProfilePreloadEntered = true;
        await preloadGate;
        const result = await originalPreloadActiveIcons(...args);
        globalThis.__staleProfilePreloadCompleted = true;
        return result;
      }
      return originalPreloadActiveIcons(...args);
    };
    commitProfileView = async (profile, view, options) => {
      const result = await originalCommitProfileView(profile, view, options);
      globalThis.__profileRaceCommits.push({
        profileId: profile.id,
        tileCount: view.tiles.length
      });
      return result;
    };

    const active = await chrome.storage.local.get("liaActiveProfileId:v1");
    const profileId = active["liaActiveProfileId:v1"];
    const recordKey = `liaProfile:v2:${profileId}`;
    const stored = await chrome.storage.local.get(recordKey);
    await chrome.storage.local.set({
      [recordKey]: { ...stored[recordKey], name: "Externally refreshed Default" }
    });
  });
  await expect.poll(() => liaPage.evaluate(() => (
    globalThis.__staleProfilePreloadEntered
  ))).toBe(true);

  await liaPage.keyboard.press("Alt+Digit2");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await expect(liaPage.locator(".tile")).toHaveCount(0);

  await liaPage.evaluate(() => globalThis.__releaseStaleProfilePreload());
  await expect.poll(() => liaPage.evaluate(() => (
    globalThis.__staleProfilePreloadCompleted
  ))).toBe(true);
  await expect.poll(() => liaPage.evaluate(() => (
    globalThis.__staleProfilePreloadCompleted
    && globalThis.__profileRaceCommits.every(({ tileCount }) => tileCount === 0)
    && document.querySelector("#profilesButton")?.getAttribute("aria-label") === "Profiles: Profile 2"
    && document.querySelectorAll(".tile").length === 0
  ))).toBe(true);

  const profileRecords = await liaPage.evaluate(async () => {
    const active = await chrome.storage.local.get("liaActiveProfileId:v1");
    const activeId = active["liaActiveProfileId:v1"];
    const records = {};
    for (const summary of state.profiles) {
      const recordKey = `liaProfile:v2:${summary.id}`;
      const stored = await chrome.storage.local.get(recordKey);
      records[summary.name] = {
        active: summary.id === activeId,
        tiles: (stored[recordKey]?.tiles || []).map((tile) => tile.title)
      };
    }
    return records;
  });
  expect(profileRecords["Profile 2"].active).toBe(true);
  expect(profileRecords["Profile 2"].tiles).toEqual([]);
  expect(profileRecords["Externally refreshed Default"].active).toBe(false);
  expect(profileRecords["Externally refreshed Default"].tiles).toEqual([
    "Google", "YouTube", "Wikipedia", "GitHub", "Reddit"
  ]);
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

test("an external active-profile preload cannot mix profile identity and content", async ({
  context,
  extensionId,
  liaPage
}) => {
  const secondPage = await context.newPage();
  await secondPage.goto(`chrome-extension://${extensionId}/newtab.html`);
  await secondPage.locator("#controlBar:not(.is-loading)").waitFor();

  await liaPage.evaluate(async () => {
    const activeKey = "liaActiveProfileId:v1";
    const indexKey = "liaProfilesIndex:v3";
    const hotKey = "liaHotProfileRecord:v1";
    const enabledKey = "liaProfilesEnabled:v1";
    const stored = await chrome.storage.local.get([activeKey, indexKey]);
    const activeId = stored[activeKey];
    const activeRecordKey = `liaProfile:v2:${activeId}`;
    const activeRecord = (await chrome.storage.local.get(activeRecordKey))[activeRecordKey];
    const profileB = {
      ...activeRecord,
      id: crypto.randomUUID(),
      name: "Profile 2",
      tiles: []
    };
    const profileC = {
      ...activeRecord,
      id: crypto.randomUUID(),
      name: "Profile 3",
      tiles: []
    };
    const summary = (profile) => ({
      id: profile.id,
      name: profile.name,
      metadataBytes: new TextEncoder().encode(JSON.stringify(profile)).length,
      assetRefs: []
    });
    await chrome.storage.local.set({
      [indexKey]: [summary(activeRecord), summary(profileB), summary(profileC)],
      [activeKey]: activeId,
      [enabledKey]: true,
      [hotKey]: activeRecord,
      [`liaProfile:v2:${profileB.id}`]: profileB,
      [`liaProfile:v2:${profileC.id}`]: profileC
    });
  });
  await Promise.all([liaPage.reload(), secondPage.reload()]);
  await Promise.all([
    liaPage.locator("#controlBar:not(.is-loading)").waitFor(),
    secondPage.locator("#controlBar:not(.is-loading)").waitFor()
  ]);

  await liaPage.evaluate(() => {
    let releasePreload;
    const preloadGate = new Promise((resolve) => { releasePreload = resolve; });
    const originalPreloadActiveIcons = preloadActiveIcons;
    let shouldDelay = true;
    globalThis.__externalSwitchPreloadEntered = false;
    globalThis.__releaseExternalSwitchPreload = releasePreload;
    preloadActiveIcons = async (...args) => {
      if (shouldDelay) {
        shouldDelay = false;
        globalThis.__externalSwitchPreloadEntered = true;
        await preloadGate;
      }
      return originalPreloadActiveIcons(...args);
    };
  });

  await secondPage.keyboard.press("Alt+Digit2");
  await expect(secondPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await expect.poll(() => liaPage.evaluate(() => globalThis.__externalSwitchPreloadEntered)).toBe(true);

  await liaPage.keyboard.press("Alt+Digit3");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 3");
  await liaPage.evaluate(() => globalThis.__releaseExternalSwitchPreload());
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 3");

  const records = await liaPage.evaluate(async () => {
    const storedIndex = await chrome.storage.local.get("liaProfilesIndex:v3");
    const result = {};
    for (const profile of storedIndex["liaProfilesIndex:v3"]) {
      const key = `liaProfile:v2:${profile.id}`;
      const record = (await chrome.storage.local.get(key))[key];
      result[profile.name] = record.tiles.map((tile) => tile.title);
    }
    return result;
  });
  expect(records.Default).toEqual([
    "Google", "YouTube", "Wikipedia", "GitHub", "Reddit"
  ]);
  expect(records["Profile 2"]).toEqual([]);
  expect(records["Profile 3"]).toEqual([]);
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

test("changes from one Lia tab synchronize into another", async ({ context, extensionId, liaPage }) => {
  const secondPage = await context.newPage();
  await secondPage.goto(`chrome-extension://${extensionId}/newtab.html`);
  await secondPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(secondPage.locator(".tile")).toHaveCount(5);

  await liaPage.locator("#settingsButton").click();
  await liaPage.getByText("Left", { exact: true }).click();
  await expect(secondPage.locator("#controlBar")).toHaveAttribute("data-position", "left");
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await expect(secondPage.locator("#profileKeyboardShortcutsToggle")).toBeEnabled();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Switch profiles with" })
    .locator("label.switch")
    .click();
  await expect(secondPage.locator("#profileKeyboardShortcutsToggle")).not.toBeChecked();

  await addShortcut(liaPage, "synchronized.test", "Synchronized shortcut");

  await expect(secondPage.locator(".tile")).toHaveCount(6);
  await expect(secondPage.getByText("Synchronized shortcut", { exact: true })).toBeVisible();
});

for (const phase of ['preload', 'frame']) {
  test(`a conflicting local edit can be retried after an external refresh during ${phase}`, async ({ liaPage }) => {
    await liaPage.evaluate(async (phase) => {
      const external = { ...state.activeProfile,
        tiles: state.tiles.map((tile, index) => index === 0 ? { ...tile, title: 'External title' } : tile) };
      await storageSet(profileRecordKey(external.id), external);
      let first = true;
      const holdOnce = async () => {
        if (!first) return;
        first = false;
        globalThis.refreshPaused = true;
        await new Promise(resolve => { globalThis.releaseRefresh = resolve; });
      };
      if (phase === 'preload') {
        const original = preloadActiveIcons;
        preloadActiveIcons = async (...args) => { await holdOnce(); return original(...args); };
      } else {
        const original = commitProfileView;
        commitProfileView = async (...args) => { await holdOnce(); return original(...args); };
      }
      globalThis.pendingRefresh = synchronizeExternalStorageChanges({
        [profileRecordKey(external.id)]: { newValue: external }
      });
    }, phase);
    await liaPage.waitForFunction(() => globalThis.refreshPaused);
    await liaPage.evaluate(async phase => {
      const edit = async () => {
        if (phase === 'preload') {
          await saveTiles([...state.tiles, { id: 'local-during-refresh', title: 'Local edit',
            url: 'https://local-edit.test', image: '', ...findOpenPosition() }]);
          renderTiles();
        } else await setTheme('dark');
      };
      const editing = edit().catch(error => { globalThis.conflictName = error.name; });
      releaseRefresh();
      await editing;
      await pendingRefresh;
      await storageChangeProcessing;
      if (globalThis.conflictName) await edit();
      await saveSettings();
    }, phase);
    const conflictName = await liaPage.evaluate(() => globalThis.conflictName);
    if (conflictName) expect(conflictName).toBe('StorageConflictError');
    expect(await liaPage.evaluate(() => state.tiles[0].title)).toBe('External title');
    if (phase === 'preload') await expect(liaPage.locator('.tile')).toHaveCount(6);
    else await expect(liaPage.locator('html')).toHaveAttribute('data-theme', 'dark');
    await liaPage.reload();
    if (phase === 'preload') await expect(liaPage.locator('.tile')).toHaveCount(6);
    else await expect(liaPage.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
}
