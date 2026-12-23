const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { extractFunction, loadFunctions } = require("./app-source-helper.cjs");

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function profile(id) {
  return {
    id,
    name: id,
    settings: { columns: 12, rows: 6 },
    tiles: [{ id: `${id}-tile` }]
  };
}

function createDeleteHarness({
  saveProfilesIndex,
  preloadActiveBackground,
  loadProfileRecord
} = {}) {
  const commits = [];
  const clearedTokens = [];
  const removedRecords = [];
  const atlas = { objectUrl: "blob:atlas" };
  const atlases = [];
  const released = [];
  const alerts = [];
  const state = {
    activeProfileId: "A",
    activeProfile: profile("A"),
    profiles: [{ id: "A" }, { id: "B" }, { id: "C" }],
    settings: { columns: 12, rows: 6 },
    tiles: [{ id: "A-tile" }]
  };
  const context = {
    state,
    releaseIconAtlas: value => released.push(value),
    dismissShortcutUndoNotification: () => {},
    endStaleFadedShortcutUndo: () => {},
    clearStagedIconView: (token) => clearedTokens.push(token),
    loadProfileRecord: loadProfileRecord || (async (id) => profile(id)),
    prepareProfileView: (candidate) => ({
      settings: candidate.settings,
      tiles: candidate.tiles,
      searchWidget: { enabled: true, x: 3, y: 2 }
    }),
    stageIconView: (tiles) => ({ tiles }),
    saveProfilesIndex: saveProfilesIndex || (async () => {}),
    removeUnreferencedProfileRecords: async ([key]) => {
      removedRecords.push(key);
    },
    profileRecordKey: (id) => `liaProfile:v2:${id}`,
    preloadActiveIcons: async (_tiles, options) => {
      assert.ok(options.atlasTiles);
      assert.ok(options.settings);
      return atlas;
    },
    preloadActiveBackground: preloadActiveBackground || (async () => {}),
    commitProfileView: async (candidate, _destination, options) => {
      atlases.push(options.iconAtlas);
      commits.push(candidate.id);
      state.activeProfileId = candidate.id;
      state.activeProfile = candidate;
    },
    renderProfilesMenu: () => {},
    setDialogError: message => alerts.push(message),
    scheduleProfileAssetCleanup: () => {}
  };
  vm.createContext(context);
  vm.runInContext([
    "let profileSwitchRequestId = 0;",
    "let profileSwitchStorageOperation = Promise.resolve();",
    "let activeProfileSaveOperation = Promise.resolve();",
    "this.bumpSwitchRequest = () => { profileSwitchRequestId += 1; };",
    extractFunction("enqueueActiveProfileSave"),
    extractFunction("handleDeleteProfile"),
    "this.handleDeleteProfile = handleDeleteProfile;"
  ].join("\n"), context);
  return { context, state, commits, clearedTokens, removedRecords, atlas, atlases, released, alerts };
}

test("deleting the active profile switches to the nearest one and removes its record", async () => {
  let savedOptions = null;
  const { context, state, commits, removedRecords, clearedTokens, atlas, atlases, released } = createDeleteHarness({
    saveProfilesIndex: async (options) => {
      savedOptions = options;
    }
  });

  await context.handleDeleteProfile("A");

  assert.equal(state.activeProfileId, "B");
  assert.deepEqual(atlases, [atlas]);
  assert.deepEqual(released, []);
  assert.equal(savedOptions.activeProfileId, "B");
  assert.equal(savedOptions.hotProfileRecord.id, "B");
  assert.deepEqual(commits, ["B"]);
  assert.deepEqual(removedRecords, ["liaProfile:v2:A"]);
  assert.equal(clearedTokens.length, 2);
});

test("a newer switch during the delete's preload supersedes the stale fallback commit", async () => {
  const preloadStarted = deferred();
  const slowPreload = deferred();
  const { context, state, commits, removedRecords, clearedTokens, atlas, atlases, released } = createDeleteHarness({
    saveProfilesIndex: async () => {
      throw new Error("Superseded deletion must not persist");
    },
    preloadActiveBackground: () => { preloadStarted.resolve(); return slowPreload.promise; }
  });

  const deletion = context.handleDeleteProfile("A");
  await preloadStarted.promise;
  // The delete is preloading the fallback (B) when
  // a newer profile switch bumps the request id.
  context.bumpSwitchRequest();
  slowPreload.resolve();
  await deletion;

  assert.equal(state.activeProfileId, "A");
  assert.deepEqual(commits, []);
  assert.deepEqual(removedRecords, []);
  assert.deepEqual(released, [atlas]);
  assert.equal(clearedTokens.length, 2);
});

for (const [deleted, order] of [["A", "BCDE"], ["C", "BDAE"], ["E", "DCBA"]]) {
  test(`deleting ${deleted} skips unreadable neighbors, nearest to it first`, async () => {
    const tried = [];
    const { context, state, removedRecords, alerts } = createDeleteHarness({
      loadProfileRecord: async (id) => {
        tried.push(id);
        return id === order.at(-1) ? profile(id) : null;
      }
    });
    state.profiles = [..."ABCDE"].map((id) => ({ id }));
    state.activeProfileId = deleted;
    state.activeProfile = profile(deleted);

    await context.handleDeleteProfile(deleted);

    assert.equal(tried.join(""), order);
    assert.equal(state.activeProfileId, order.at(-1));
    assert.deepEqual(removedRecords, [`liaProfile:v2:${deleted}`]);
    assert.deepEqual(alerts, []);
  });
}

test("deleting the active profile explains itself when no other profile can open", async () => {
  const { context, state, commits, removedRecords, alerts } = createDeleteHarness({
    loadProfileRecord: async () => null,
    saveProfilesIndex: async () => {
      throw new Error("Nothing may persist without a readable fallback");
    }
  });

  // false keeps the dialog open, with the reason in it.
  assert.equal(await context.handleDeleteProfile("A"), false);

  assert.equal(state.activeProfileId, "A");
  assert.deepEqual(commits, []);
  assert.deepEqual(removedRecords, []);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /This profile was not deleted/);
});

test("a newer switch while a fallback loads stops the delete without a message", async () => {
  const { context, commits, removedRecords, alerts } = createDeleteHarness({
    loadProfileRecord: async () => {
      context.bumpSwitchRequest();
      return null;
    }
  });

  await context.handleDeleteProfile("A");

  assert.deepEqual(commits, []);
  assert.deepEqual(removedRecords, []);
  assert.deepEqual(alerts, []);
});

test("deleting an inactive profile keeps the active view and serializes its index save", async () => {
  const { context, state, commits, removedRecords } = createDeleteHarness();
  state.activeProfileId = "C";
  state.activeProfile = profile("C");

  await context.handleDeleteProfile("A");

  assert.equal(state.activeProfileId, "C");
  assert.deepEqual(commits, []);
  assert.deepEqual(removedRecords, ["liaProfile:v2:A"]);
});

test('inactive deletion derives summaries after preceding queued mutations', async () => {
  let written;
  const { context, state, removedRecords } = createDeleteHarness({
    saveProfilesIndex: async options => { written = options.summaries; }
  });
  const barrier = deferred();
  context.barrier = barrier.promise;
  vm.runInContext('profileSwitchStorageOperation = barrier;', context);
  const deletion = context.handleDeleteProfile('C');
  await Promise.resolve();
  state.profiles = [{ id: 'B', name: 'Renamed' }, { id: 'A' }, { id: 'C' }];
  barrier.resolve();
  await deletion;
  assert.deepEqual(Array.from(written, p => p.id), ['B', 'A']);
  assert.equal(written[0].name, 'Renamed');
  assert.deepEqual(removedRecords, ['liaProfile:v2:C']);
});

for (const complete of [true, false]) {
  test(`deferred record cleanup respects the current ${complete ? 'complete' : 'incomplete'} index`, async () => {
    const removed = [];
    const { policy } = loadFunctions(['removeUnreferencedProfileRecords'], {
      state: { profileRecordCleanupCandidates: new Set() },
      PROFILES_INDEX_KEY: 'index',
      withProfileStorageLock: operation => operation(),
      storageGet: async () => [{ id: 'restored' }],
      normalizeProfilesIndex: raw => raw,
      profilesIndexIsComplete: () => complete,
      profileRecordKey: id => `profile:${id}`,
      storageRemoveItems: async keys => removed.push(...keys)
    });
    await policy.removeUnreferencedProfileRecords(['profile:restored', 'profile:deleted']);
    assert.deepEqual(removed, complete ? ['profile:deleted'] : []);
  });
}

test('deferred cleanup retains candidates until a complete index can be reread', async () => {
  const state = { profileRecordCleanupCandidates: new Set() };
  let complete = false;
  const removed = [];
  const { policy } = loadFunctions(['removeUnreferencedProfileRecords'], {
    state, PROFILES_INDEX_KEY: 'index', withProfileStorageLock: operation => operation(),
    storageGet: async () => [{ id: 'restored' }], normalizeProfilesIndex: raw => raw,
    profilesIndexIsComplete: () => complete, profileRecordKey: id => `profile:${id}`,
    storageRemoveItems: async keys => removed.push(...keys)
  });
  await policy.removeUnreferencedProfileRecords(['profile:restored', 'profile:deleted']);
  assert.equal(state.profileRecordCleanupCandidates.size, 2);
  complete = true;
  await policy.removeUnreferencedProfileRecords([]);
  assert.deepEqual(removed, ['profile:deleted']);
  assert.equal(state.profileRecordCleanupCandidates.size, 0);
});
