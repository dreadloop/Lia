const test = require("node:test");
const assert = require("node:assert/strict");
const { extractFunction, loadFunctions } = require("./app-source-helper.cjs");

test("the profile view is built exactly once per profile load", () => {
  const load = extractFunction("loadProfilesState");
  const prepare = extractFunction("prepareInitialProfileState");
  const external = extractFunction("processExternalStorageChanges");

  assert.doesNotMatch(load, /prepareProfileView\(/);
  assert.match(prepare, /prepareProfileView\(state\.activeProfile\)/);
  assert.match(external, /prepareProfileView\(synchronizedProfile\)/);
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test("startup overlaps profile restoration with independent cache reads", async () => {
  const profile = deferred();
  const cacheRead = deferred();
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
    prepareInitialProfileState: () => {
      calls.push("profile");
      return profile.promise;
    },
    readStartupCacheState: () => {
      calls.push("cache-read");
      return cacheRead.promise;
    },
    loadIconCache: (value) => {
      calls.push(["icon-cache", value]);
      return restorations.iconCache.promise;
    },
    loadFailedIconUrls: (value) => {
      calls.push(["failed-icons", value]);
      return restorations.failedIconUrls.promise;
    },
    loadBackgroundCache: (value) => {
      calls.push(["background-cache", value]);
      return restorations.backgroundCache.promise;
    }
  });

  const startup = harness.policy.loadStartupPrerequisites();
  assert.deepEqual(calls, ["profile", "cache-read"]);

  cacheRead.resolve(cacheState);
  await Promise.resolve();
  assert.deepEqual(calls, ["profile", "cache-read"]);

  profile.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls.slice(2).map(([name]) => name), [
    "icon-cache",
    "failed-icons",
    "background-cache"
  ]);
  assert.equal(calls[2][1], cacheState.iconCache);
  assert.equal(calls[3][1], cacheState.failedIconUrls);
  assert.equal(calls[4][1], cacheState.backgroundCache);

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
    prepareInitialProfileState: async () => { throw failure; },
    readStartupCacheState: async () => ({
      iconCache: {},
      failedIconUrls: [],
      backgroundCache: {}
    }),
    loadIconCache: () => { cacheProcessed = true; },
    loadFailedIconUrls: () => { cacheProcessed = true; },
    loadBackgroundCache: () => { cacheProcessed = true; }
  });

  await assert.rejects(harness.policy.loadStartupPrerequisites(), failure);
  assert.equal(cacheProcessed, false);
});

test("startup cache reads and persistent cache opens begin together", async () => {
  const iconRead = deferred();
  const failedRead = deferred();
  const backgroundRead = deferred();
  const calls = [];
  const state = {};
  const harness = loadFunctions(["readStartupCacheState"], {
    state,
    ICON_RESPONSE_CACHE_NAME: "icons",
    BACKGROUND_RESPONSE_CACHE_NAME: "backgrounds",
    ICON_CACHE_KEY: "icon-cache",
    LEGACY_ICON_CACHE_KEY: "legacy-icon-cache",
    FAILED_ICON_URLS_KEY: "failed-icons",
    BACKGROUND_CACHE_KEY: "background-cache",
    caches: {
      open: (name) => {
        calls.push(["open", name]);
        return Promise.resolve({ name });
      }
    },
    console,
    storageGetItems: (keys) => {
      calls.push(["items", [...keys]]);
      return iconRead.promise;
    },
    storageGet: (key) => {
      calls.push(["item", key]);
      return key === "failed-icons" ? failedRead.promise : backgroundRead.promise;
    }
  });

  const read = harness.policy.readStartupCacheState();
  assert.equal(JSON.stringify(calls), JSON.stringify([
    ["open", "icons"],
    ["open", "backgrounds"],
    ["items", ["icon-cache", "legacy-icon-cache"]],
    ["item", "failed-icons"],
    ["item", "background-cache"]
  ]));

  iconRead.resolve({ "icon-cache": { icon: true } });
  failedRead.resolve([["https://example.com/icon.png", 1]]);
  backgroundRead.resolve({ background: true });
  const result = await read;
  assert.equal(JSON.stringify(result), JSON.stringify({
    iconCache: { "icon-cache": { icon: true } },
    failedIconUrls: [["https://example.com/icon.png", 1]],
    backgroundCache: { background: true }
  }));
  assert.ok(state.iconResponseCachePromise);
  assert.ok(state.backgroundResponseCachePromise);
});
