const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");

const { extractFunction, loadFunctions } = require("./app-source-helper.cjs");

function indexElements(elements) {
  const index = new Map();
  for (const element of elements) {
    const url = element.dataset?.remoteIconUrl;
    if (!url) continue;
    if (!index.has(url)) index.set(url, new Set());
    index.get(url).add(element);
  }
  return index;
}

function loadIconWorkPolicy(state, elements = []) {
  // Each context observes only the elements passed to it (mirroring the
  // per-context document.querySelectorAll stub this replaces) while all
  // other state reads and writes still land on the caller's shared object.
  const remoteIconElements = indexElements(elements);
  const policyState = new Proxy(state, {
    get: (target, prop) => prop === "remoteIconElements"
      ? remoteIconElements
      : target[prop],
    set: (target, prop, value) => {
      if (prop !== "remoteIconElements") target[prop] = value;
      return true;
    }
  });
  const context = {
    state: policyState,
    isHttpUrl: (value) => /^https?:\/\//.test(value),
    isProfileAssetRef: (value) => /^lia-asset:v1:/.test(value),
    processIconFetchQueue: () => {
      context.queueProcessed = true;
    },
    releaseInactiveIconObjectUrls: () => {
      context.objectUrlsReleased = true;
    },
    releaseInactiveProfileAssetObjectUrls: () => {
      context.profileAssetObjectUrlsReleased = true;
    },
    queueProcessed: false
  };
  vm.runInNewContext([
    extractFunction("activateIconView"),
    extractFunction("stageIconView"),
    extractFunction("clearStagedIconView"),
    extractFunction("iconRequestIsCurrent"),
    extractFunction("iconUrlIsNeeded"),
    extractFunction("iconElementStillNeedsUrl"),
    extractFunction("settleIconRequest"),
    extractFunction("pruneObsoleteAuxiliaryIconWork"),
    extractFunction("activeRemoteIconUrls"),
    extractFunction("visibleRemoteIconUrls"),
    "this.policy = { activateIconView, stageIconView, clearStagedIconView, iconRequestIsCurrent, iconUrlIsNeeded, iconElementStillNeedsUrl, pruneObsoleteAuxiliaryIconWork, activeRemoteIconUrls, visibleRemoteIconUrls };"
  ].join("\n"), context);
  return context;
}

function request(url, generation, allowAuxiliary = false) {
  const signal = { aborted: false };
  return {
    url,
    generation,
    allowAuxiliary,
    obsolete: false,
    controller: {
      signal,
      abort() {
        signal.aborted = true;
      }
    }
  };
}

test("changing icon views drops old queued work and aborts old active work", () => {
  const oldQueued = request("https://old.example/icon.png", 4);
  const sharedQueued = request("https://shared.example/icon.png", 4);
  const oldActive = request("https://old.example/active.png", 4);
  const sharedActive = request("https://shared.example/icon.png", 4);
  const state = {
    iconViewGeneration: 4,
    iconPreloadRequestId: 8,
    activeIconViewUrls: new Set(["https://old.example/icon.png"]),
    iconFetchQueue: [oldQueued, sharedQueued],
    activeIconRequests: new Map([
      [oldActive.url, oldActive],
      [sharedActive.url, sharedActive]
    ]),
    pendingIconUrls: new Set([
      oldQueued.url,
      sharedQueued.url,
      oldActive.url
    ])
  };
  const context = loadIconWorkPolicy(state);

  context.policy.activateIconView([
    { image: "https://shared.example/icon.png" },
    { image: "https://new.example/icon.png" }
  ]);

  assert.equal(state.iconViewGeneration, 5);
  assert.deepEqual(
    Array.from(state.activeIconViewUrls),
    ["https://shared.example/icon.png", "https://new.example/icon.png"]
  );
  assert.deepEqual(
    state.iconFetchQueue.map((candidate) => candidate.url),
    ["https://shared.example/icon.png"]
  );
  assert.equal(sharedQueued.generation, 5);
  assert.equal(sharedActive.generation, 5);
  assert.equal(sharedActive.controller.signal.aborted, false);
  assert.equal(oldActive.obsolete, true);
  assert.equal(oldActive.controller.signal.aborted, true);
  assert.equal(context.queueProcessed, true);
});

test("late icon results are current only while their requested URL is needed", () => {
  const state = {
    iconViewGeneration: 2,
    activeIconViewUrls: new Set(["https://active.example/icon.png"])
  };
  const context = loadIconWorkPolicy(state);
  const active = request("https://active.example/icon.png", 2);
  const stale = request("https://old.example/icon.png", 1);

  assert.equal(context.policy.iconRequestIsCurrent(active), true);
  assert.equal(context.policy.iconRequestIsCurrent(stale), false);
  active.obsolete = true;
  assert.equal(context.policy.iconRequestIsCurrent(active), false);
});

test("a staged profile protects its remote and uploaded icons until its token is cleared", () => {
  const state = {
    stagedIconViewToken: null,
    stagedIconViewUrls: new Set(),
    stagedProfileAssetRefs: new Set()
  };
  const context = loadIconWorkPolicy(state);
  const token = context.policy.stageIconView([
    { image: "https://next.example/icon.png" },
    { image: "lia-asset:v1:local:10" }
  ]);

  assert.deepEqual(
    Array.from(state.stagedIconViewUrls),
    ["https://next.example/icon.png"]
  );
  assert.deepEqual(
    Array.from(state.stagedProfileAssetRefs),
    ["lia-asset:v1:local:10"]
  );
  context.policy.clearStagedIconView({});
  assert.equal(state.stagedIconViewUrls.size, 1);
  assert.equal(state.stagedProfileAssetRefs.size, 1);
  context.policy.clearStagedIconView(token);
  assert.equal(state.stagedIconViewUrls.size, 0);
  assert.equal(state.stagedProfileAssetRefs.size, 0);
  assert.equal(state.stagedIconViewToken, null);
  assert.equal(context.profileAssetObjectUrlsReleased, true);
});

test("editor previews may finish without keeping inactive profile work alive", () => {
  const previewUrl = "https://preview.example/icon.png";
  const state = {
    iconViewGeneration: 7,
    activeIconViewUrls: new Set()
  };
  const preview = {
    dataset: { remoteIconUrl: previewUrl },
    closest: (selector) => selector === "dialog" ? { open: true } : null
  };
  const closedPreview = {
    dataset: { remoteIconUrl: previewUrl },
    closest: (selector) => selector === "dialog" ? { open: false } : null
  };
  const inactiveTile = {
    dataset: { remoteIconUrl: previewUrl },
    closest: () => ({})
  };
  const previewContext = loadIconWorkPolicy(state, [preview]);
  const closedPreviewContext = loadIconWorkPolicy(state, [closedPreview]);
  const tileContext = loadIconWorkPolicy(state, [inactiveTile]);

  assert.equal(previewContext.policy.iconRequestIsCurrent(
    request(previewUrl, 7, true)
  ), true);
  assert.equal(tileContext.policy.iconRequestIsCurrent(
    request(previewUrl, 7, true)
  ), false);
  assert.equal(closedPreviewContext.policy.iconRequestIsCurrent(
    request(previewUrl, 7, true)
  ), false);
});

test("cache protection includes active tiles and an open editor preview", () => {
  const activeUrl = "https://active.example/icon.png";
  const previewUrl = "https://preview.example/icon.png";
  const closedUrl = "https://closed.example/icon.png";
  const state = {
    tiles: [{ image: activeUrl }]
  };
  const elements = [
    {
      dataset: { remoteIconUrl: previewUrl },
      closest: (selector) => selector === "dialog" ? { open: true } : null
    },
    {
      dataset: { remoteIconUrl: closedUrl },
      closest: (selector) => selector === "dialog" ? { open: false } : null
    }
  ];
  const context = loadIconWorkPolicy(state, elements);

  assert.deepEqual(
    Array.from(context.policy.visibleRemoteIconUrls()),
    [activeUrl, previewUrl]
  );
});

test("detached icon elements cannot retain a late decoded object URL", () => {
  const iconUrl = "https://active.example/icon.png";
  const state = {
    iconViewGeneration: 2,
    activeIconViewUrls: new Set([iconUrl])
  };
  const context = loadIconWorkPolicy(state);
  const attached = {
    isConnected: true,
    dataset: { remoteIconUrl: iconUrl }
  };
  const detached = {
    isConnected: false,
    dataset: { remoteIconUrl: iconUrl }
  };

  assert.equal(context.policy.iconElementStillNeedsUrl(attached, iconUrl), true);
  assert.equal(context.policy.iconElementStillNeedsUrl(detached, iconUrl), false);
  attached.dataset.remoteIconUrl = "https://other.example/icon.png";
  assert.equal(context.policy.iconElementStillNeedsUrl(attached, iconUrl), false);
});

test("closing an editor drops queued preview work and aborts its active request", () => {
  const previewUrl = "https://preview.example/icon.png";
  const queued = request(previewUrl, 3, true);
  const active = request(previewUrl, 3, true);
  const state = {
    iconViewGeneration: 3,
    activeIconViewUrls: new Set(),
    iconFetchQueue: [queued],
    activeIconRequests: new Map([[previewUrl, active]]),
    pendingIconUrls: new Set([previewUrl])
  };
  const closedPreview = {
    dataset: { remoteIconUrl: previewUrl },
    closest: (selector) => selector === "dialog" ? { open: false } : null
  };
  const context = loadIconWorkPolicy(state, [closedPreview]);

  context.policy.pruneObsoleteAuxiliaryIconWork();

  assert.deepEqual(state.iconFetchQueue, []);
  assert.equal(active.obsolete, true);
  assert.equal(active.controller.signal.aborted, true);
});

for (const timesOut of [true, false]) {
  test(`icon body reads ${timesOut ? "abort at the fetch deadline and retain the cached icon" : "clear the fetch deadline after completion"}`, async () => {
    const url = "https://example.test/icon.png";
    const previous = { objectUrl: "blob:previous", static: true };
    const state = {
      iconCache: { [url]: previous }, activeIconRequests: new Map(),
      failedIconUrls: new Map(), temporaryIconFailures: new Map(),
      transientIconObjectUrls: new Map(), remoteIconElements: new Map()
    };
    const timers = new Map();
    let signal, finishRead, reads = 0, released = false, decoded = false;
    let notifyReadStarted;
    const readStarted = new Promise(resolve => { notifyReadStarted = resolve; });
    const { policy } = loadFunctions([
      "refreshIconCache", "prepareDownloadedIcon", "recordIconFailure", "clearIconFailures"
    ], {
      readLimitedImageBlob: require("../remote-fetch.js").readLimitedImageBlob, state, AbortController, ...require("../cache-policy.js"), MAX_FAILED_ICON_URLS: 150, Blob, Response, Uint8Array,
      connectedFeaturesEnabled: () => true,
      ICON_FETCH_TIMEOUT_MS: 1000, MAX_ICON_SOURCE_BYTES: 100, MAX_STORED_ICON_BYTES: 100,
      SUPPORTED_ICON_TYPES: new Set(["image/png"]), ICON_CACHE_BYTE_SIZE_HEADER: "size",
      setTimeout: (callback, delay) => { timers.set(1, { callback, delay }); return 1; },
      clearTimeout: id => timers.delete(id),
      fetchRemote: async (_url, options) => {
        signal = options.signal;
        return { ok: true, headers: { get: name => name === "content-type" ? "image/png" : null },
          body: { getReader: () => ({
            read: () => {
              if (reads++) return Promise.resolve({ done: true });
              return new Promise((resolve, reject) => {
                finishRead = () => resolve({ done: false, value: Uint8Array.of(1, 2, 3) });
                signal.addEventListener("abort", () => reject(signal.reason), { once: true });
                notifyReadStarted();
              });
            },
            releaseLock: () => { released = true; }
          }) }
        };
      },
      isSupportedStaticIconBytes: () => true,
      normalizeIconBlob: async blob => blob,
      decodeIconBlob: async () => { decoded = true; return "blob:replacement"; },
      iconRequestIsCurrent: () => true,
      getIconResponseCache: async () => ({ put: async () => {} }),
      URL: { revokeObjectURL() {} },
      revokeObjectUrlsAfterPaint() {}, scheduleFailedIconUrlsSave() {},
      scheduleIconCacheSave() {}, scheduleIconCacheMaintenance() {}
    });
    const request = { url };
    const refreshing = policy.refreshIconCache(request);
    await readStarted;
    assert.equal(timers.get(1)?.delay, 1000, "the timeout must survive the response headers");
    assert.equal(signal.aborted, false);
    if (timesOut) timers.get(1).callback();
    else finishRead();

    assert.equal(await refreshing, timesOut ? "failed" : "refreshed");
    assert.equal(signal.aborted, timesOut);
    assert.equal(decoded, !timesOut);
    assert.equal(released, true);
    assert.equal(timers.size, 0);
    assert.equal(state.activeIconRequests.size, 0);
    assert.equal(state.failedIconUrls.size, 0, "a timeout is never persisted");
    assert.equal(state.temporaryIconFailures.has(url), timesOut);
    if (timesOut) assert.equal(state.iconCache[url], previous);
    else assert.equal(state.iconCache[url].objectUrl, "blob:replacement");
  });
}

test("superseded profile preloads cannot retain late decoded icons", () => {
  const preloadSource = extractFunction("preloadActiveIcons");
  const switchSource = extractFunction("switchProfile");

  assert.match(
    preloadSource,
    /preloadRequestId === state\.iconPreloadRequestId\s*&& viewStillCurrent\(\)/
  );
  assert.match(
    switchSource,
    /retainIf:\s*\(\) => switchRequestId === profileSwitchRequestId/
  );
});

test("uploaded icons are decode-warmed inside the preload barrier", () => {
  const preloadSource = extractFunction("preloadActiveIcons");

  assert.match(
    preloadSource,
    /\[\.\.\.uploadedRefs\]\.map\(async \(ref\) => \{\s*const objectUrl = await getProfileAssetObjectUrl\(ref\);\s*await warmIconDecode\(objectUrl\);\s*if \(!retainIf\(\)\) releaseProfileAssetObjectUrlIfUnused\(ref\);\s*\}\)/
  );
});

test("applyIconToElement renders warmed uploaded icons synchronously", () => {
  const applySource = extractFunction("applyIconToElement");

  assert.match(
    applySource,
    /const objectUrl = state\.profileAssetObjectUrls\.get\(imageUrl\);\s*if \(objectUrl\)/
  );
  assert.match(
    applySource,
    /applyFallbackIcon\(el\);[\s\S]*el\.dataset\.profileAssetRef = imageUrl;/
  );
  assert.match(
    applySource,
    /!el\.isConnected \|\| el\.dataset\.profileAssetRef !== imageUrl[\s\S]*releaseProfileAssetObjectUrlIfUnused\(imageUrl\)/
  );
});

test("warmIconDecode treats decode failures as non-fatal", async () => {
  const context = {
    decodeBackgroundSource: async () => { throw new Error("decode failed"); }
  };
  vm.runInNewContext([
    extractFunction("warmIconDecode"),
    "this.policy = { warmIconDecode };"
  ].join("\n"), context);

  await context.policy.warmIconDecode("blob:example");
  assert.equal(await context.policy.warmIconDecode(""), undefined);
});

test("fetchRemote always omits credentials and keeps the caller's other options", async (t) => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => { calls.push({ url, options }); return "response"; };
  t.after(() => { globalThis.fetch = originalFetch; });
  const policy = require("../remote-fetch.js");
  const signal = new AbortController().signal;
  assert.equal(await policy.fetchRemote("https://example.test/a", { cache: "no-cache", signal }), "response");
  await policy.fetchRemote("https://example.test/b", { credentials: "include", headers: { Accept: "text/html" } });
  await policy.fetchRemote("https://example.test/c");
  assert.deepEqual(calls.map(call => call.url), [
    "https://example.test/a", "https://example.test/b", "https://example.test/c"
  ]);
  assert.deepEqual(calls.map(call => call.options.credentials), ["omit", "omit", "omit"]);
  assert.equal(calls[0].options.cache, "no-cache");
  assert.equal(calls[0].options.signal, signal);
  assert.equal(calls[1].options.headers.Accept, "text/html");
});

test("an icon cache write failure logs once, releases its decoded replacement, and keeps the last valid icon", async () => {
  const url = "https://example.test/icon.png";
  const previous = { objectUrl: "blob:previous" };
  const state = {
    activeIconRequests: new Map(), iconCache: { [url]: previous },
    failedIconUrls: new Map(), temporaryIconFailures: new Map(),
    remoteIconElements: new Map(), transientIconObjectUrls: new Map()
  };
  const warnings = [], revoked = [];
  const failure = new Error("cache unavailable");
  const blob = new Blob([new Uint8Array([1])], { type: "image/png" });
  const { policy } = loadFunctions(["refreshIconCache", "prepareDownloadedIcon", "recordIconFailure", "clearIconFailures"], {
    state, AbortController, Response, ...require("../cache-policy.js"), MAX_FAILED_ICON_URLS: 150,
    connectedFeaturesEnabled: () => true, iconRequestIsCurrent: () => true,
    setTimeout: () => 1, clearTimeout() {}, ICON_FETCH_TIMEOUT_MS: 100,
    MAX_ICON_SOURCE_BYTES: 100, MAX_STORED_ICON_BYTES: 100,
    SUPPORTED_ICON_TYPES: new Set(["image/png"]), ICON_CACHE_BYTE_SIZE_HEADER: "size",
    fetchRemote: async () => new Response(blob), readLimitedImageBlob: async () => blob,
    isSupportedStaticIconBytes: () => true, normalizeIconBlob: async () => blob,
    decodeIconBlob: async () => "blob:replacement",
    getIconResponseCache: async () => ({ put: async () => { throw failure; } }),
    URL: { revokeObjectURL: value => revoked.push(value) },
    console: { warn: (...args) => warnings.push(args) }, scheduleFailedIconUrlsSave() {}
  });
  assert.equal(await policy.refreshIconCache({ url }), "failed");
  assert.equal(state.iconCache[url], previous);
  assert.deepEqual(revoked, ["blob:replacement"]);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][1], failure);
  assert.equal(state.activeIconRequests.size, 0);
});
