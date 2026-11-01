const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Context-menu additions queued by the service worker.
// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("a service-worker pending add is routed, persisted, and acknowledged", async ({ liaPage }) => {
  const profileId = await liaPage.evaluate(async () => (
    await chrome.storage.local.get("liaActiveProfileId:v1")
  )["liaActiveProfileId:v1"]);
  await liaPage.evaluate(async ({ profileId }) => {
    await chrome.storage.local.set({
      "liaPendingAddRequests:v1": [{
        id: "e2e-context-request",
        title: "Context menu page",
        url: "https://context-menu.test/page",
        profileId
      }]
    });
  }, { profileId });

  await expect(liaPage.getByText("Context menu page", { exact: true })).toBeVisible();
  await expect.poll(() => liaPage.evaluate(async () => (
    await chrome.storage.local.get("liaPendingAddRequests:v1")
  )["liaPendingAddRequests:v1"])).toEqual([]);
  const profile = await readActiveProfile(liaPage);
  expect(profile.tiles.some((tile) => tile.pendingAddRequestId === "e2e-context-request")).toBe(true);
});

test('pending context-menu additions drain immediately after an overlapping configuration import', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const previousId = state.activeProfileId;
    const incoming = structuredClone(state.activeProfile);
    incoming.id = crypto.randomUUID();
    incoming.tiles = [];
    const config = {
      profiles: [incoming], activeProfileId: incoming.id, profilesEnabled: false,
      controlBarPosition: state.controlBarPosition, autoHideControlBar: false,
      profileKeyboardShortcutsEnabled: true
    };
    const original = externalizeProfilesAssets;
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    externalizeProfilesAssets = async (...args) => { entered(); await gate; return original(...args); };
    try {
      const importing = applyImportedConfig(config);
      await started;
      await storageSet(PENDING_ADD_REQUESTS_KEY, [{
        id: 'import-overlap-request', profileId: previousId,
        title: 'Queued during import', url: 'https://import-overlap.test/'
      }]);
      const draining = processPendingAddRequests();
      release();
      await Promise.all([importing, draining]);
      const stored = await storageGet(profileRecordKey(incoming.id));
      return {
        pending: await storageGet(PENDING_ADD_REQUESTS_KEY),
        ids: stored.tiles.map(tile => tile.pendingAddRequestId),
        activeId: state.activeProfileId, importedId: incoming.id
      };
    } finally { externalizeProfilesAssets = original; }
  });
  expect(result.pending).toEqual([]);
  expect(result.ids).toEqual(['import-overlap-request']);
  expect(result.activeId).toBe(result.importedId);
  await expect(liaPage.getByText('Queued during import', { exact: true })).toBeVisible();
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

test("a queued batch including Unicode titles survives reload without overlaps", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await storageSet(PENDING_ADD_REQUESTS_KEY, [0, 1, 2].map(index => ({
      id: `batch-${index}`, profileId: state.activeProfileId,
      url: `https://batch.test/${index}`, title: '😀'.repeat(30)
    })));
    await processPendingAddRequests();
  });
  await liaPage.reload();
  await expect(liaPage.locator('.tile')).toHaveCount(8);
  const profile = await readActiveProfile(liaPage);
  expect(profile.tiles.filter(tile => tile.pendingAddRequestId?.startsWith('batch-'))).toHaveLength(3);
  expect(new Set(profile.tiles.map(tile => `${tile.x}:${tile.y}`)).size).toBe(8);
});
