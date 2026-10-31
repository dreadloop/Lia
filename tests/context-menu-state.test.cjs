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

function createHarness({ profile = profileWith(), visibility = "visible", initialStored = {}, active = true } = {}) {
  const stored = new Map(Object.entries(initialStored));
  const writes = [];
  const alerts = [];
  const reported = [];
  const warnings = [];
  const listeners = new Set();
  const lock = { queue: Promise.resolve() };
  const state = { activeProfileId: profile.id, activeProfile: profile };
  const controls = { failWrite: false };
  const document = {
    visibilityState: visibility,
    addEventListener: (type, listener) => { if (type === "visibilitychange") listeners.add(listener); },
    removeEventListener: (type, listener) => listeners.delete(listener)
  };
  const harness = loadFunctions([
    "profileGridIsFull", "syncContextMenuState", "startContextMenuStateSync", "showPendingNotice", "showPendingNoticeWhenVisible",
    "findOpenPositionForProfile", "positionKey"
  ], {
    state, document,
    CONTEXT_MENU_STATE_KEY: KEY, PENDING_NOTICE_KEY: NOTICE_KEY,
    contextMenuStateSync: Promise.resolve(), contextMenuStateSyncActive: active, pendingNoticeVisibilityHandler: null,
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
    alert: (message) => {
      assert.equal(stored.has(NOTICE_KEY), false, "the notice must be removed before the alert");
      alerts.push(message);
    },
    reportStorageChangeError: (error) => reported.push(error),
    console: { warn: (...args) => warnings.push(args) }
  });
  return { ...harness, state, stored, writes, alerts, reported, warnings, listeners, document, controls };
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

test("a visible tab claims the notice once and removes it before alerting", async () => {
  const h = createHarness({ initialStored: { [NOTICE_KEY]: { message: "Grid is full." } } });
  await Promise.all([h.policy.showPendingNoticeWhenVisible(), h.policy.showPendingNoticeWhenVisible()]);
  assert.deepEqual(h.alerts, ["Grid is full."]);
  assert.equal(h.stored.has(NOTICE_KEY), false);
});

test("a hidden tab waits and alerts when it becomes visible", async () => {
  const h = createHarness({ visibility: "hidden", initialStored: { [NOTICE_KEY]: { message: "Grid is full." } } });
  await h.policy.showPendingNoticeWhenVisible();
  await h.policy.showPendingNoticeWhenVisible();
  assert.deepEqual(h.alerts, []);
  assert.equal(h.listeners.size, 1);
  assert.equal(h.stored.has(NOTICE_KEY), true);

  for (const listener of [...h.listeners]) listener();
  assert.deepEqual(h.alerts, [], "still hidden");
  h.document.visibilityState = "visible";
  for (const listener of [...h.listeners]) listener();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(h.alerts, ["Grid is full."]);
  assert.equal(h.listeners.size, 0);
});

test("repeated drains in a hidden tab wait with one listener and alert nothing without a notice", async () => {
  const h = createHarness({ visibility: "hidden" });
  await h.policy.showPendingNoticeWhenVisible();
  await h.policy.showPendingNoticeWhenVisible();
  assert.equal(h.listeners.size, 1);
  h.document.visibilityState = "visible";
  for (const listener of [...h.listeners]) listener();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(h.listeners.size, 0);
  assert.deepEqual(h.alerts, []);
});

test("a tab that loses the claim shows nothing", async () => {
  const h = createHarness({ initialStored: { [NOTICE_KEY]: { message: "Grid is full." } } });
  h.stored.delete(NOTICE_KEY);
  await h.policy.showPendingNotice();
  assert.deepEqual(h.alerts, []);
});

test("an oversized or malformed notice is removed without an alert", async () => {
  const h = createHarness({ initialStored: { [NOTICE_KEY]: { message: "x".repeat(1_001) } } });
  await h.policy.showPendingNotice();
  assert.deepEqual(h.alerts, []);
  assert.equal(h.stored.has(NOTICE_KEY), false);
});

test("nothing is written until the first view has started the sync", async () => {
  const h = createHarness({ profile: profileWith({ tiles: tilesFilling(6, 3) }), active: false });
  await h.policy.syncContextMenuState();
  assert.deepEqual(h.writes, []);
  await h.policy.startContextMenuStateSync();
  assert.deepEqual(h.writes, [[KEY, { profileId: "a", full: true }]]);
});
