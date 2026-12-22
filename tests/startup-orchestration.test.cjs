const test = require("node:test");
const assert = require("node:assert/strict");
const { extractFunction, loadFunctions, readSource: read } = require("./app-source-helper.cjs");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test("cache storage opens start before profile state is awaited", async () => {
  const profile = deferred();
  const restorations = {
    iconCache: deferred(),
    failedIconUrls: deferred(),
    backgroundCache: deferred()
  };
  const calls = [];
  const cacheState = {
    iconCache: { current: true },
    failedIconUrls: [["https://example.com/icon.png", 1]],
    backgroundCache: { current: true }
  };
  const harness = loadFunctions(["loadStartupPrerequisites"], {
    state: {},
    ICON_CACHE_KEY: "icons-metadata",
    recordStoredCacheMetadata() {},
    ICON_RESPONSE_CACHE_NAME: "icons",
    BACKGROUND_RESPONSE_CACHE_NAME: "backgrounds",
    console,
    caches: {
      open: (name) => {
        calls.push(["open", name]);
        return Promise.resolve({ name });
      }
    },
    prepareInitialProfileState: () => {
      calls.push("profile");
      return profile.promise.then(() => cacheState);
    },
    loadIconCache: (value) => {
      calls.push(["icon-cache", value]);
      return restorations.iconCache.promise;
    },
    loadFailedIconUrls: (value) => {
      calls.push(["failed-icons", value]);
      return restorations.failedIconUrls.promise;
    },
    loadBackgroundState: (value) => {
      calls.push(["background-cache", value]);
      return restorations.backgroundCache.promise;
    }
  });

  const startup = harness.policy.loadStartupPrerequisites();
  assert.deepEqual(calls, [["open", "icons"], ["open", "backgrounds"], "profile"]);

  profile.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls.slice(3).map(([name]) => name), [
    "icon-cache",
    "failed-icons",
    "background-cache"
  ]);
  assert.equal(calls[3][1], cacheState.iconCache);
  assert.equal(calls[4][1], cacheState.failedIconUrls);
  assert.equal(calls[5][1], cacheState);

  let completed = false;
  startup.then(() => { completed = true; });
  restorations.iconCache.resolve();
  restorations.failedIconUrls.resolve();
  await Promise.resolve();
  assert.equal(completed, false);
  restorations.backgroundCache.resolve();
  await startup;
  assert.equal(completed, true);
});

test("startup does not process cache state when profile restoration fails", async () => {
  const failure = new Error("profile read failed");
  let cacheProcessed = false;
  const harness = loadFunctions(["loadStartupPrerequisites"], {
    state: {},
    ICON_RESPONSE_CACHE_NAME: "icons",
    BACKGROUND_RESPONSE_CACHE_NAME: "backgrounds",
    console,
    caches: {
      open: () => Promise.resolve({ name: "mock" })
    },
    prepareInitialProfileState: async () => { throw failure; },
    loadIconCache: () => { cacheProcessed = true; },
    loadFailedIconUrls: () => { cacheProcessed = true; },
    loadBackgroundState: () => { cacheProcessed = true; }
  });

  await assert.rejects(harness.policy.loadStartupPrerequisites(), failure);
  assert.equal(cacheProcessed, false);
});

test("loadProfilesState batches the profile record with cache metadata when includeCacheState is true", () => {
  const source = extractFunction("loadProfilesState");

  assert.match(source, /includeCacheState/);
  assert.match(source, /profileRecordKey\(state\.activeProfileId\)/);
  assert.match(source, /ICON_CACHE_KEY/);
  assert.doesNotMatch(source, /LEGACY_ICON_CACHE_KEY/);
  assert.match(source, /FAILED_ICON_URLS_KEY/);
  assert.match(source, /BACKGROUND_CACHE_KEY/);
  assert.match(source, /BACKGROUND_DERIVATIVE_CACHE_KEY/);
  assert.match(source, /HOT_PROFILE_RECORD_KEY/);
  assert.match(source, /extractCacheState/);
});

test("pending-add startup drain surfaces failures instead of swallowing them", () => {
  const source = extractFunction("bindSecondaryListeners");
  assert.match(
    source,
    /processPendingAddRequests\(\)\.then\(showPendingNotice\)\.catch\(reportStorageChangeError\)/
  );
  assert.doesNotMatch(source, /\.catch\(\(\) => \{\}\)/);
});

test("startup timing preserves the first atomic-view commit", () => {
  const source = extractFunction("updateProfilesVisibility");
  assert.match(source, /markStartupOnce\("lia:atomic-view-committed"\)/);
  assert.doesNotMatch(source, /performance\.mark\("lia:atomic-view-committed"\)/);
});

function createStartupStateHarness({ hot, record, indexName, retiredShortcutSwitch }) {
  const profile = { id: "b", name: "Renamed", tiles: [], settings: {} };
  const bytes = (value) => Buffer.byteLength(JSON.stringify(value));
  const writes = [];
  const reads = [];
  const stored = {
    "index": [
      { id: "a", name: "Default", metadataBytes: 10, assetRefs: [] },
      { id: "b", name: indexName, metadataBytes: bytes(profile), assetRefs: [] }
    ],
    "active": "b",
    "profile:b": record || profile
  };
  if (hot) stored.hot = hot;
  if (retiredShortcutSwitch !== undefined) stored.kbd = retiredShortcutSwitch;
  const removed = [];
  const state = { profiles: [], activeProfile: null };
  const harness = loadFunctions([
    "loadProfilesState", "normalizeProfilesIndex", "profilesIndexIsComplete", "profileSummariesMatch",
    "profileSummaryFromRecord", "profileIndexFingerprint", "profileStorageFingerprint",
    "storageValueFingerprint", "profileIndexValue", "unnamedMarker"
  ], {
    state, writes, reads, stored,
    storageRemove: async (key) => { removed.push(key); },
    ICON_CACHE_KEY: "icons", FAILED_ICON_URLS_KEY: "failed", BACKGROUND_CACHE_KEY: "bg",
    BACKGROUND_DERIVATIVE_CACHE_KEY: "bgd", PENDING_ADD_REQUESTS_KEY: "pending", UNSEEN_SHORTCUTS_KEY: "unseen",
    loadUnseenShortcuts() {},
    PROFILES_ENABLED_KEY: "enabled", CONTROL_BAR_POSITION_KEY: "pos", AUTO_HIDE_CONTROL_BAR_KEY: "hide",
    RETIRED_PROFILE_KEYBOARD_SHORTCUTS_KEY: "kbd", CONNECTED_FEATURES_CONSENT_KEY: "consent",
    ONBOARDING_STATUS_KEY: "onboarding", EMPTY_PROFILE_HINT_DISMISSED_KEY: "hint",
    PROFILES_INDEX_KEY: "index", ACTIVE_PROFILE_KEY: "active", HOT_PROFILE_RECORD_KEY: "hot",
    ONBOARDING_IN_PROGRESS: "in-progress", ONBOARDING_COMPLETED: "completed",
    MAX_STORED_ID_LENGTH: 128, MAX_PROFILES: 5, MAX_PROFILES_STORAGE_BYTES: 1_000_000,
    sanitizeControlBarPosition: (value) => value, sanitizeConnectedFeaturesConsent: (value) => value,
    sanitizeAutoHideControlBar: (value) => value,
    profileRecordKey: (id) => `profile:${id}`,
    isProfileAssetRef: () => false,
    utf8ByteLength: (value) => Buffer.byteLength(value),
    extractCacheState: () => ({}),
    storageGetItems: async (keys) => { reads.push(keys); return Object.fromEntries(keys.map((key) => [key, stored[key]])); },
    storageGet: async (key) => { reads.push([key]); return stored[key]; },
    sanitizeProfileRecord: (raw, id) => ({ ...structuredClone(raw), id }),
    profilesContainInlineAssets: () => false,
    saveProfilesIndex: async () => { writes.push(structuredClone(state.profiles)); },
    saveProfileRecord: async () => { throw new Error("unexpected record save"); },
    externalizeProfilesAssets: async () => {},
    recoverCurrentIndexedProfiles: async () => { throw new Error("unexpected recovery"); }
  });
  return Object.assign(harness, { profile, removed });
}

test("startup removes the retired profile shortcut switch, whatever it held, and keeps the keys on", async () => {
  for (const value of [false, true]) {
    const h = createStartupStateHarness({ indexName: "Renamed", retiredShortcutSwitch: value });
    await h.policy.loadProfilesState({ includeCacheState: true });
    assert.deepEqual(h.removed, ["kbd"]);
    assert.equal("profileKeyboardShortcutsEnabled" in h.state, false);
  }
  const clean = createStartupStateHarness({ indexName: "Renamed" });
  await clean.policy.loadProfilesState({ includeCacheState: true });
  assert.deepEqual(clean.removed, []);
});

test("startup trusts a hot mirror that agrees with the index with a single read", async () => {
  const h = createStartupStateHarness({
    hot: { id: "b", name: "Renamed", tiles: [], settings: {} }, indexName: "Renamed"
  });
  await h.policy.loadProfilesState({ includeCacheState: true });
  assert.equal(h.state.activeProfile.name, "Renamed");
  assert.equal(h.reads.length, 1);
  assert.equal(h.writes.length, 0);
});

test("startup ignores a stale hot mirror and rewrites the mirror, not the index, from the record", async () => {
  const h = createStartupStateHarness({
    hot: { id: "b", name: "Profile 2", tiles: [], settings: {} },
    indexName: "Renamed"
  });
  await h.policy.loadProfilesState({ includeCacheState: true });
  assert.equal(h.state.activeProfile.name, "Renamed");
  assert.equal(h.state.profiles[1].name, "Renamed");
  assert.deepEqual(h.reads[1], ["profile:b"]);
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0][1].name, "Renamed");
});

test("startup reads the full record when the mirror belongs to another profile", async () => {
  const h = createStartupStateHarness({
    hot: { id: "a", name: "Default", tiles: [], settings: {} }, indexName: "Renamed"
  });
  await h.policy.loadProfilesState({ includeCacheState: true });
  assert.equal(h.state.activeProfile.id, "b");
  assert.deepEqual(h.reads[1], ["profile:b"]);
});

test("startup failures and persisted page lifecycle have visible guarded handling", () => {
  const source = read("app.js");
  const html = read("newtab.html");
  assert.match(source, /showFatalStartupError/);
  assert.match(source, /pagehide[\s\S]*event\.persisted/);
  assert.match(source, /pageshow[\s\S]*event\.persisted/);
  assert.match(html, /<noscript>[\s\S]*fatal-startup-notice/);
});
