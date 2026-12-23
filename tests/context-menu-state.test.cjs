const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const searchPolicy = require("../search-policy.js");
const notesPolicy = require("../widget-layout-policy.js");

const KEY = "ctx";
const NOTICE_KEY = "notice";

function tilesFilling(columns, rows, skip = () => false) {
  const tiles = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      if (!skip(x, y)) tiles.push({ id: `${x}:${y}`, x, y });
    }
  }
  return tiles;
}

function profileWith({ columns = 6, rows = 3, search = false, notes = false, tiles = [] } = {}) {
  const settings = { columns, rows };
  return {
    id: "a",
    settings,
    tiles,
    searchWidget: { ...searchPolicy.createDefaultSearchWidget(settings), enabled: search },
    notesWidget: { ...notesPolicy.createDefaultNotesWidget(settings), enabled: notes }
  };
}

function createHarness({ profile = profileWith(), initialStored = {}, active = true } = {}) {
  const stored = new Map(Object.entries(initialStored));
  const writes = [];
  const notices = [];
  const reported = [];
  const warnings = [];
  const lock = { queue: Promise.resolve() };
  const state = { activeProfileId: profile.id, activeProfile: profile };
  const controls = { failWrite: false };
  const harness = loadFunctions([
    "profileGridIsFull", "syncContextMenuState", "startContextMenuStateSync", "syncPendingNotice",
    "findOpenPositionForProfile", "positionKey"
  ], {
    state,
    CONTEXT_MENU_STATE_KEY: KEY, PENDING_NOTICE_KEY: NOTICE_KEY,
    contextMenuStateSync: Promise.resolve(), contextMenuStateSyncActive: active,
    chrome: { storage: { local: {} } },
    isTile: () => true,
    sanitizeSettings: (value) => ({ ...value }),
    ...searchPolicy, ...notesPolicy,
    storageGet: async (key) => stored.get(key) ?? null,
    storageSet: async (key, value) => {
      if (controls.failWrite) throw new Error("write failed");
      writes.push([key, JSON.parse(JSON.stringify(value))]);
      stored.set(key, value);
    },
    storageRemove: async (key) => { stored.delete(key); },
    withProfileStorageLock: (operation) => {
      const run = lock.queue.then(async () => {
        return operation();
      });
      lock.queue = run.catch(() => {});
      return run;
    },
    removePendingNotice: () => {},
    showProblemNotification: (message, { onDismiss }) => {
      const notice = { message, close: onDismiss };
      notices.push(notice);
      return () => notices.splice(notices.indexOf(notice), 1);
    },
    reportStorageChangeError: (error) => reported.push(error),
    console: { warn: (...args) => warnings.push(args) }
  });
  return { ...harness, state, stored, writes, notices, reported, warnings, controls };
}

test("a grid with no free cell is full", () => {
  const h = createHarness();
  assert.equal(h.policy.profileGridIsFull(profileWith({ tiles: tilesFilling(6, 3) })), true);
  assert.equal(h.policy.profileGridIsFull(profileWith({ tiles: tilesFilling(6, 3, (x, y) => x === 5 && y === 2) })), false);
  assert.equal(h.policy.profileGridIsFull(profileWith({ tiles: [] })), false);
});

test("visible Search and Notes footprints count toward a full grid", () => {
  const h = createHarness();
  const searchCells = new Set();
  const searchProfile = profileWith({ columns: 6, rows: 3, search: true });
  for (const key of searchPolicy.searchCellKeys(searchProfile.searchWidget)) searchCells.add(key);
  assert.equal(searchCells.size, 5);
  const fillAround = (profile, hidden) => tilesFilling(6, 3, (x, y) => hidden.has(`${x}:${y}`));
  assert.equal(h.policy.profileGridIsFull({ ...searchProfile, tiles: fillAround(searchProfile, searchCells) }), true);
  // The same tiles leave Search's cells free once Search is hidden.
  assert.equal(h.policy.profileGridIsFull(
    { ...searchProfile, searchWidget: { ...searchProfile.searchWidget, enabled: false }, tiles: fillAround(searchProfile, searchCells) }
  ), false);

  const notesProfile = profileWith({ columns: 6, rows: 4, notes: true });
  const notesCells = new Set(notesPolicy.notesCellKeys(notesProfile.notesWidget));
  assert.equal(notesCells.size, 9);
  assert.equal(h.policy.profileGridIsFull({ ...notesProfile, tiles: tilesFilling(6, 4, (x, y) => notesCells.has(`${x}:${y}`)) }), true);
});

test("syncing writes the flag for the active profile and skips unchanged values", async () => {
  const h = createHarness({ profile: profileWith({ tiles: tilesFilling(6, 3) }) });
  await h.policy.syncContextMenuState();
  assert.deepEqual(h.writes, [[KEY, { profileId: "a", full: true }]]);
  await h.policy.syncContextMenuState();
  await h.policy.syncContextMenuState();
  assert.equal(h.writes.length, 1);

  h.state.activeProfile = profileWith({ tiles: tilesFilling(6, 3).slice(1) });
  await h.policy.syncContextMenuState();
  assert.deepEqual(h.writes.at(-1), [KEY, { profileId: "a", full: false }]);
  assert.equal(h.writes.length, 2);
});

test("syncing records a profile switch even when fullness is unchanged", async () => {
  const h = createHarness({ profile: profileWith({ tiles: tilesFilling(6, 3) }) });
  await h.policy.syncContextMenuState();
  h.state.activeProfileId = "b";
  h.state.activeProfile = { ...profileWith({ tiles: tilesFilling(6, 3) }), id: "b" };
  await h.policy.syncContextMenuState();
  assert.deepEqual(h.writes.at(-1), [KEY, { profileId: "b", full: true }]);
});

test("syncing writes nothing while the loaded profile is not the active one", async () => {
  const h = createHarness({ profile: profileWith({ tiles: tilesFilling(6, 3) }) });
  h.state.activeProfileId = "b";
  await h.policy.syncContextMenuState();
  assert.deepEqual(h.writes, []);
});

test("a failed flag write is logged, never reported as a profile-data save failure", async () => {
  const h = createHarness({ profile: profileWith({ tiles: tilesFilling(6, 3) }) });
  h.controls.failWrite = true;
  await h.policy.syncContextMenuState();
  assert.equal(h.reported.length, 0);
  assert.equal(h.warnings.length, 1);
  h.controls.failWrite = false;
  await h.policy.syncContextMenuState();
  assert.equal(h.writes.length, 1);
});

test("syncing does nothing outside the installed extension", async () => {
  const h = createHarness({ profile: profileWith({ tiles: tilesFilling(6, 3) }) });
  h.chrome.storage = undefined;
  await h.policy.syncContextMenuState();
  assert.deepEqual(h.writes, []);
});

test("a stored notice shows until it is closed, and closing it clears it for every tab", async () => {
  const notice = { message: '"Weather" was not added because the grid is full.' };
  const h = createHarness({ initialStored: { [NOTICE_KEY]: notice } });
  h.policy.syncPendingNotice(notice);
  assert.deepEqual(h.notices.map(({ message }) => message), [notice.message]);
  assert.equal(h.stored.has(NOTICE_KEY), true, "showing it does not clear it");
  h.notices[0].close();
  await new Promise(setImmediate);
  assert.equal(h.stored.has(NOTICE_KEY), false);
  // Another tab learns from the storage change.
  h.policy.syncPendingNotice(undefined);
  assert.deepEqual(h.notices, []);
});

test("a newer notice replaces the one on screen", () => {
  const h = createHarness();
  h.policy.syncPendingNotice({ message: "one" });
  h.policy.syncPendingNotice({ message: "two" });
  assert.deepEqual(h.notices.map(({ message }) => message), ["two"]);
});

test("a missing, oversized, or malformed notice shows nothing", () => {
  const h = createHarness();
  for (const notice of [null, undefined, "text", {}, { message: 5 }, { message: "" }, { message: "x".repeat(1_001) }]) {
    h.policy.syncPendingNotice(notice);
  }
  assert.deepEqual(h.notices, []);
});

test("nothing is written until the first view has started the sync", async () => {
  const h = createHarness({ profile: profileWith({ tiles: tilesFilling(6, 3) }), active: false });
  await h.policy.syncContextMenuState();
  assert.deepEqual(h.writes, []);
  await h.policy.startContextMenuStateSync();
  assert.deepEqual(h.writes, [[KEY, { profileId: "a", full: true }]]);
});
