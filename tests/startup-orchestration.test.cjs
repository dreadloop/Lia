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
    loadBackgroundCache: (value) => {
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
  assert.equal(calls[5][1], cacheState.backgroundCache);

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
    loadBackgroundCache: () => { cacheProcessed = true; }
  });

  await assert.rejects(harness.policy.loadStartupPrerequisites(), failure);
  assert.equal(cacheProcessed, false);
});

test("loadProfilesState batches the profile record with cache metadata when includeCacheState is true", () => {
  const source = extractFunction("loadProfilesState");

  assert.match(source, /includeCacheState/);
  assert.match(source, /profileRecordKey\(state\.activeProfileId\)/);
  assert.match(source, /ICON_CACHE_KEY/);
  assert.match(source, /LEGACY_ICON_CACHE_KEY/);
  assert.match(source, /FAILED_ICON_URLS_KEY/);
  assert.match(source, /BACKGROUND_CACHE_KEY/);
  assert.match(source, /HOT_PROFILE_RECORD_KEY/);
  assert.match(source, /extractCacheState/);
});

test("readCacheMetadataKeysForStartup assembles icon and background cache state", async () => {
  const iconRead = deferred();
  const failedRead = deferred();
  const backgroundRead = deferred();
  const calls = [];
  const harness = loadFunctions(["readCacheMetadataKeysForStartup"], {
    ICON_CACHE_KEY: "icon-cache",
    LEGACY_ICON_CACHE_KEY: "legacy-icon-cache",
    FAILED_ICON_URLS_KEY: "failed-icons",
    BACKGROUND_CACHE_KEY: "background-cache",
    storageGetItems: (keys) => {
      calls.push(["items", [...keys]]);
      return iconRead.promise;
    },
    storageGet: (key) => {
      calls.push(["item", key]);
      return key === "failed-icons" ? failedRead.promise : backgroundRead.promise;
    }
  });

  const read = harness.policy.readCacheMetadataKeysForStartup();
  assert.equal(JSON.stringify(calls), JSON.stringify([
    ["items", ["icon-cache", "legacy-icon-cache"]],
    ["item", "failed-icons"],
    ["item", "background-cache"]
  ]));

  iconRead.resolve({ "icon-cache": { icon: true } });
  failedRead.resolve([["https://example.com/icon.png", 1]]);
  backgroundRead.resolve({ bg: true });
  const result = await read;
  assert.equal(JSON.stringify(result), JSON.stringify({
    iconCache: { "icon-cache": { icon: true } },
    failedIconUrls: [["https://example.com/icon.png", 1]],
    backgroundCache: { bg: true }
  }));
});

test("pending-add startup drain surfaces failures instead of swallowing them", () => {
  const source = extractFunction("bindSecondaryListeners");
  assert.match(
    source,
    /processPendingAddRequests\(\)\.then\(showPendingNotice\)\.catch\(reportStorageChangeError\)/
  );
  assert.doesNotMatch(source, /\.catch\(\(\) => \{\}\)/);
});
