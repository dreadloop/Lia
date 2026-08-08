const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { extractFunction } = require("./app-source-helper.cjs");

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
  const state = {
    activeProfileId: "A",
    activeProfile: profile("A"),
    profiles: [{ id: "A" }, { id: "B" }, { id: "C" }],
    settings: { columns: 12, rows: 6 },
    tiles: [{ id: "A-tile" }]
  };
  const context = {
    state,
    dismissShortcutUndoNotification: () => {},
    clearStagedIconView: (token) => clearedTokens.push(token),
    loadProfileRecord: loadProfileRecord || (async (id) => profile(id)),
    prepareProfileView: (candidate) => ({
      settings: candidate.settings,
      tiles: candidate.tiles,
      searchWidget: { enabled: true, x: 3, y: 2 }
    }),
    stageIconView: (tiles) => ({ tiles }),
    saveProfilesIndex: saveProfilesIndex || (async () => {}),
    storageRemove: async (key) => {
      removedRecords.push(key);
    },
    profileRecordKey: (id) => `liaProfile:v2:${id}`,
    preloadActiveIcons: async () => {},
    preloadActiveBackground: preloadActiveBackground || (async () => {}),
    commitProfileView: async (candidate) => {
      commits.push(candidate.id);
      state.activeProfileId = candidate.id;
      state.activeProfile = candidate;
    },
    renderProfilesMenu: () => {},
    scheduleProfileAssetCleanup: () => {}
  };
  vm.createContext(context);
  vm.runInContext([
    "let profileSwitchRequestId = 0;",
    "let profileSwitchStorageOperation = Promise.resolve();",
    "let activeProfileSaveOperation = Promise.resolve();",
    "this.bumpSwitchRequest = () => { profileSwitchRequestId += 1; };",
    extractFunction("handleDeleteProfile"),
    "this.handleDeleteProfile = handleDeleteProfile;"
  ].join("\n"), context);
  return { context, state, commits, clearedTokens, removedRecords };
}

test("deleting the active profile switches to the nearest one and removes its record", async () => {
  let savedOptions = null;
  const { context, state, commits, removedRecords, clearedTokens } = createDeleteHarness({
    saveProfilesIndex: async (options) => {
      savedOptions = options;
    }
  });

  await context.handleDeleteProfile("A");

  assert.equal(state.activeProfileId, "B");
  assert.equal(savedOptions.activeProfileId, "B");
  assert.equal(savedOptions.hotProfileRecord.id, "B");
  assert.deepEqual(commits, ["B"]);
  assert.deepEqual(removedRecords, ["liaProfile:v2:A"]);
  assert.equal(clearedTokens.length, 2);
});

test("a newer switch during the delete's preload supersedes the stale fallback commit", async () => {
  const indexSaved = deferred();
  const slowPreload = deferred();
  const { context, state, commits, removedRecords, clearedTokens } = createDeleteHarness({
    saveProfilesIndex: async () => {
      indexSaved.resolve();
    },
    preloadActiveBackground: () => slowPreload.promise
  });

  const deletion = context.handleDeleteProfile("A");
  await indexSaved.promise;
  // The delete has persisted the index and is preloading the fallback (B) when
  // a newer profile switch bumps the request id.
  context.bumpSwitchRequest();
  slowPreload.resolve();
  await deletion;

  assert.equal(state.activeProfileId, "A");
  assert.deepEqual(commits, []);
  assert.deepEqual(removedRecords, ["liaProfile:v2:A"]);
  assert.equal(clearedTokens.length, 2);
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
