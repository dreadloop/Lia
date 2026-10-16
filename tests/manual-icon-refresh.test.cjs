const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");

const { extractFunction } = require("./app-source-helper.cjs");

test("manual refresh bypasses failed-URL backoff but keeps the shared queue", async () => {
  const imageUrl = "https://icons.example/icon.png";
  const calls = [];
  let saves = 0;
  const context = {
    state: { failedIconUrls: new Map([[imageUrl, Date.now()]]) },
    scheduleFailedIconUrlsSave: () => { saves += 1; },
    queueIconRefresh: (url, options) => {
      calls.push([url, options]);
      return Promise.resolve("refreshed");
    }
  };
  vm.runInNewContext([
    extractFunction("requestManualIconRefresh"),
    "this.policy = { requestManualIconRefresh };"
  ].join("\n"), context);

  assert.equal(await context.policy.requestManualIconRefresh(imageUrl), "refreshed");
  assert.equal(context.state.failedIconUrls.has(imageUrl), false);
  assert.equal(saves, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], imageUrl);
  assert.equal(calls[0][1].allowAuxiliary, true);
});

test("same-URL refreshes share one queued completion", async () => {
  const imageUrl = "https://icons.example/icon.png";
  const state = {
    failedIconUrls: new Map(),
    pendingIconUrls: new Set(),
    activeIconRequests: new Map(),
    iconFetchQueue: [],
    iconViewGeneration: 3,
    activeIconViewUrls: new Set([imageUrl]),
    activeIconFetches: 0
  };
  const context = {
    state,
    MAX_CONCURRENT_ICON_FETCHES: 0,
    iconUrlIsNeeded: (url) => state.activeIconViewUrls.has(url)
  };
  vm.runInNewContext([
    extractFunction("settleIconRequest"),
    extractFunction("processIconFetchQueue"),
    extractFunction("queueIconRefresh"),
    "this.policy = { queueIconRefresh, settleIconRequest };"
  ].join("\n"), context);

  const first = context.policy.queueIconRefresh(imageUrl);
  const second = context.policy.queueIconRefresh(imageUrl);
  assert.equal(first, second);
  assert.equal(state.iconFetchQueue.length, 1);

  context.policy.settleIconRequest(state.iconFetchQueue[0], "refreshed");
  assert.equal(await first, "refreshed");
});

test("queue dedupe ignores queued entries whose URL is no longer pending", async () => {
  const imageUrl = "https://icons.example/icon.png";
  const staleQueued = {
    url: imageUrl,
    generation: 1,
    allowAuxiliary: false,
    controller: null,
    obsolete: false,
    completion: Promise.resolve("stale"),
    resolveCompletion: null
  };
  const state = {
    failedIconUrls: new Map(),
    pendingIconUrls: new Set(),
    activeIconRequests: new Map(),
    iconFetchQueue: [staleQueued],
    iconViewGeneration: 2,
    activeIconViewUrls: new Set([imageUrl]),
    activeIconFetches: 0
  };
  const context = {
    state,
    MAX_CONCURRENT_ICON_FETCHES: 0,
    iconUrlIsNeeded: (url) => state.activeIconViewUrls.has(url)
  };
  vm.runInNewContext([
    extractFunction("settleIconRequest"),
    extractFunction("processIconFetchQueue"),
    extractFunction("queueIconRefresh"),
    "this.policy = { queueIconRefresh, settleIconRequest };"
  ].join("\n"), context);

  const completion = context.policy.queueIconRefresh(imageUrl);
  assert.notEqual(completion, staleQueued.completion);
  assert.equal(state.iconFetchQueue.length, 2);
  assert.equal(state.pendingIconUrls.has(imageUrl), true);
});

test("queue dedupe resolves through the pending-request map index", async () => {
  const imageUrl = "https://icons.example/icon.png";
  const queued = {
    url: imageUrl,
    generation: 3,
    allowAuxiliary: false,
    controller: null,
    obsolete: false,
    completion: Promise.resolve("queued"),
    resolveCompletion: null
  };
  const state = {
    failedIconUrls: new Map(),
    pendingIconUrls: new Set([imageUrl]),
    pendingIconRequests: new Map([[imageUrl, queued]]),
    activeIconRequests: new Map(),
    iconFetchQueue: [queued],
    iconViewGeneration: 3,
    activeIconViewUrls: new Set([imageUrl]),
    activeIconFetches: 0
  };
  const context = {
    state,
    MAX_CONCURRENT_ICON_FETCHES: 0,
    iconUrlIsNeeded: (url) => state.activeIconViewUrls.has(url)
  };
  vm.runInNewContext([
    extractFunction("settleIconRequest"),
    extractFunction("processIconFetchQueue"),
    extractFunction("queueIconRefresh"),
    "this.policy = { queueIconRefresh, settleIconRequest };"
  ].join("\n"), context);

  const completion = context.policy.queueIconRefresh(imageUrl);
  assert.equal(completion, queued.completion);
  assert.equal(state.iconFetchQueue.length, 1);
});

test("pruning auxiliary work drops stale queue entries from the pending map", async () => {
  const staleUrl = "https://preview.example/icon.png";
  const stale = {
    url: staleUrl,
    generation: 5,
    allowAuxiliary: true,
    controller: null,
    obsolete: false,
    completion: Promise.resolve("cancelled"),
    resolveCompletion: null
  };
  const state = {
    failedIconUrls: new Map(),
    pendingIconUrls: new Set([staleUrl]),
    pendingIconRequests: new Map([[staleUrl, stale]]),
    activeIconRequests: new Map(),
    iconFetchQueue: [stale],
    iconViewGeneration: 5,
    activeIconViewUrls: new Set(),
    activeIconFetches: 0
  };
  let needed = false;
  const context = {
    state,
    MAX_CONCURRENT_ICON_FETCHES: 0,
    iconUrlIsNeeded: () => needed,
    releaseInactiveIconObjectUrls: () => {},
    processIconFetchQueue: () => {}
  };
  vm.runInNewContext([
    extractFunction("settleIconRequest"),
    extractFunction("queueIconRefresh"),
    extractFunction("pruneObsoleteAuxiliaryIconWork"),
    "this.policy = { queueIconRefresh, pruneObsoleteAuxiliaryIconWork };"
  ].join("\n"), context);

  context.policy.pruneObsoleteAuxiliaryIconWork();
  assert.equal(state.iconFetchQueue.length, 0);
  assert.equal(state.pendingIconRequests.size, 0);

  needed = true;
  const completion = context.policy.queueIconRefresh(staleUrl, { allowAuxiliary: true });
  assert.notEqual(completion, stale.completion);
  assert.equal(state.iconFetchQueue.length, 1);
  assert.equal(state.pendingIconRequests.has(staleUrl), true);
});

test("stopping all icon work clears the pending-request index", async () => {
  const url = "https://icons.example/icon.png";
  const queued = {
    url,
    generation: 5,
    allowAuxiliary: false,
    controller: null,
    obsolete: false,
    completion: Promise.resolve("cancelled"),
    resolveCompletion: null
  };
  const state = {
    iconViewGeneration: 5,
    iconPreloadRequestId: 2,
    activeIconViewUrls: new Set([url]),
    iconFetchQueue: [queued],
    pendingIconRequests: new Map([[url, queued]]),
    pendingIconUrls: new Set([url]),
    activeIconRequests: new Map(),
    stagedIconViewToken: null,
    stagedIconViewUrls: new Set()
  };
  const context = {
    state,
    clearStagedIconView: () => {
      state.stagedIconViewToken = null;
      state.stagedIconViewUrls.clear();
    },
    releaseInactiveIconObjectUrls: () => {}
  };
  vm.runInNewContext([
    extractFunction("settleIconRequest"),
    extractFunction("stopAllIconWork"),
    "this.policy = { stopAllIconWork };"
  ].join("\n"), context);

  context.policy.stopAllIconWork();
  assert.equal(state.iconFetchQueue.length, 0);
  assert.equal(state.pendingIconRequests.size, 0);
});

test("icon cache metadata writes are skipped when their content is unchanged", async () => {
  const writes = [];
  const timers = new Map();
  let timerId = 0;
  const state = {
    iconCacheSaveTimer: 0,
    iconCacheMetadataFingerprint: ""
  };
  const context = {
    state,
    ICON_CACHE_KEY: "liaIconCacheMetadata:v2",
    setTimeout: (fn) => {
      timerId += 1;
      timers.set(timerId, fn);
      return timerId;
    },
    clearTimeout: (id) => {
      timers.delete(id);
    },
    storageSet: (key, value) => {
      writes.push([key, value]);
      return Promise.resolve();
    }
  };
  vm.runInNewContext([
    extractFunction("scheduleIconCacheSave"),
    "this.policy = { scheduleIconCacheSave };"
  ].join("\n"), context);

  state.iconCache = {
    "https://a.example/icon.png": { cachedAt: 1, byteSize: 10, contentType: "image/png" }
  };
  context.policy.scheduleIconCacheSave();
  timers.get(1)();
  await Promise.resolve();
  assert.equal(writes.length, 1);

  context.policy.scheduleIconCacheSave();
  timers.get(2)();
  await Promise.resolve();
  assert.equal(writes.length, 1);

  state.iconCache["https://a.example/icon.png"].byteSize = 20;
  context.policy.scheduleIconCacheSave();
  timers.get(3)();
  await Promise.resolve();
  assert.equal(writes.length, 2);
});

test("a failed icon cache write keeps the fingerprint but logs instead of alerting", async () => {
  const writes = [];
  const timers = new Map();
  let timerId = 0;
  const warned = [];
  const state = {
    iconCacheSaveTimer: 0,
    iconCacheMetadataFingerprint: ""
  };
  const context = {
    state,
    ICON_CACHE_KEY: "liaIconCacheMetadata:v2",
    setTimeout: (fn) => {
      timerId += 1;
      timers.set(timerId, fn);
      return timerId;
    },
    clearTimeout: (id) => {
      timers.delete(id);
    },
    storageSet: (key, value) => {
      if (writes.length > 0) return Promise.reject(new Error("boom"));
      writes.push([key, value]);
      return Promise.resolve();
    },
    console: {
      warn: (message, error) => {
        warned.push([message, error]);
      }
    }
  };
  vm.runInNewContext([
    extractFunction("scheduleIconCacheSave"),
    "this.policy = { scheduleIconCacheSave };"
  ].join("\n"), context);

  state.iconCache = {
    "https://a.example/icon.png": { cachedAt: 1, byteSize: 10, contentType: "image/png" }
  };
  context.policy.scheduleIconCacheSave();
  timers.get(1)();
  await Promise.resolve();
  assert.equal(writes.length, 1);
  assert.equal(state.iconCacheMetadataFingerprint.length > 0, true);

  state.iconCache["https://a.example/icon.png"].byteSize = 20;
  context.policy.scheduleIconCacheSave();
  timers.get(2)();
  await Promise.resolve();
  assert.equal(writes.length, 1);
  assert.equal(warned.length, 1);
  assert.equal(warned[0][0], "Failed to persist icon cache metadata");
  assert.equal(state.iconCacheMetadataFingerprint, JSON.stringify(Object.fromEntries([
    ["https://a.example/icon.png", { cachedAt: 1, byteSize: 10, contentType: "image/png" }]
  ])));

  context.policy.scheduleIconCacheSave();
  timers.get(3)();
  await Promise.resolve();
  assert.equal(warned.length, 2);
});

test("a failed failed-icon-URLs write logs instead of surfacing the storage alert", async () => {
  const timers = new Map();
  let timerId = 0;
  const warned = [];
  const state = {
    failedIconUrlsSaveTimer: 0,
    failedIconUrls: new Map([["https://a.example/icon.png", 1]])
  };
  const context = {
    state,
    MAX_FAILED_ICON_URLS: 150,
    FAILED_ICON_URLS_KEY: "liaFailedIconUrls:v1",
    setTimeout: (fn) => {
      timerId += 1;
      timers.set(timerId, fn);
      return timerId;
    },
    clearTimeout: (id) => {
      timers.delete(id);
    },
    storageSet: () => Promise.reject(new Error("boom")),
    console: {
      warn: (message, error) => {
        warned.push([message, error]);
      }
    }
  };
  vm.runInNewContext([
    extractFunction("scheduleFailedIconUrlsSave"),
    "this.policy = { scheduleFailedIconUrlsSave };"
  ].join("\n"), context);

  context.policy.scheduleFailedIconUrlsSave();
  timers.get(1)();
  await Promise.resolve();
  assert.equal(warned.length, 1);
  assert.equal(warned[0][0], "Failed to persist failed icon URLs");
  assert.equal(warned[0][1].message, "boom");
});

test("manual refresh keeps the validated stale icon until replacement succeeds", () => {
  const source = extractFunction("refreshIconCache");
  const cacheWrite = source.indexOf("await responseCache.put");
  const liveReplacement = source.indexOf("paintIconImage(el, replacementObjectUrl)", cacheWrite);
  const failureRetention = source.indexOf("if (!state.iconCache[imageUrl]", liveReplacement);

  assert.ok(cacheWrite !== -1 && liveReplacement > cacheWrite);
  assert.ok(failureRetention > liveReplacement);
  assert.doesNotMatch(source.slice(failureRetention), /delete state\.iconCache\[imageUrl\]/);
});

test("editor preview applies cached icons immediately without the debounce", () => {
  const source = extractFunction("updateFaviconPreview");
  const httpBranch = source.indexOf("isHttpUrl(imageSrc)");
  const idleCall = source.indexOf('setEditorIconRefreshState("idle")', httpBranch);
  const debounceFallback = source.indexOf("applyFallbackIcon(dialogIconPreview)", idleCall);
  const debounceMarker = source.indexOf("setRemoteIconUrl(dialogIconPreview", debounceFallback);

  const cacheCheck = source.indexOf("state.iconCache[imageSrc]", idleCall);
  const directApply = source.indexOf("applyIconToElement(dialogIconPreview", idleCall);

  assert.ok(cacheCheck > idleCall, "cache check must appear in the HTTP branch");
  assert.ok(cacheCheck < debounceFallback, "cache check must precede the debounce fallback path");
  assert.ok(directApply > cacheCheck, "direct applyIconToElement call must be after the cache check");
  assert.ok(directApply < debounceFallback, "direct applyIconToElement call must be before the debounce fallback");

  const scheduleIndex = source.indexOf("setTimeout", debounceMarker);
  assert.ok(scheduleIndex > debounceMarker, "debounce timer must still exist for uncached icons");
  assert.ok(directApply < scheduleIndex, "direct apply must not be inside the setTimeout callback");
});

test("editor preview defers remote fetches until the URL stabilizes", () => {
  const source = extractFunction("updateFaviconPreview");
  const debounceConst = source.indexOf("EDITOR_ICON_PREVIEW_DEBOUNCE_MS");
  const datasetWrite = source.indexOf("dataset.editorRemoteIconUrl");
  const fallbackApply = source.indexOf("applyFallbackIcon(dialogIconPreview)", datasetWrite);
  const remoteMarker = source.indexOf("setRemoteIconUrl(dialogIconPreview", fallbackApply);
  const scheduleIndex = source.indexOf("setTimeout", remoteMarker);
  const timerEnd = source.indexOf(", EDITOR_ICON_PREVIEW_DEBOUNCE_MS)", scheduleIndex);
  const applyInsideTimer = source.indexOf("applyIconToElement(dialogIconPreview", scheduleIndex);
  const applyBeforeTimerEnd = applyInsideTimer < timerEnd && applyInsideTimer !== -1;
  const guardInTimer = source.lastIndexOf("previewRequestId !== editorIconPreviewRequestId", timerEnd);
  const openGuardInTimer = source.lastIndexOf("!dialog.open", timerEnd);

  assert.notEqual(debounceConst, -1, "preview should reference the debounce constant");
  assert.ok(datasetWrite !== -1 && fallbackApply > datasetWrite);
  assert.ok(remoteMarker > fallbackApply);
  assert.ok(scheduleIndex > remoteMarker);
  assert.ok(applyBeforeTimerEnd, "applyIconToElement must be inside the setTimeout callback");
  assert.ok(guardInTimer > scheduleIndex, "preview request id guard must be inside the timer");
  assert.ok(openGuardInTimer > scheduleIndex, "dialog.open guard must be inside the timer");
  assert.match(source, /clearTimeout\(editorIconPreviewDebounceTimer\)/);
});

test("choosing Monogram aborts an obsolete preview download but retains icons needed by the grid", async () => {
  const { loadFunctions } = require("./app-source-helper.cjs");
  for (const gridNeedsIcon of [false, true]) {
    const controller = new AbortController();
    const request = { url: "https://preview.example/icon.png", allowAuxiliary: true, controller };
    const preview = { dataset: { remoteIconUrl: request.url } };
    const state = { iconFetchQueue: [], activeIconRequests: new Map([[request.url, request]]) };
    const { policy } = loadFunctions(["updateFaviconPreview", "pruneObsoleteAuxiliaryIconWork"], {
      state, editorIconPreviewRequestId: 0, editorIconPreviewDebounceTimer: 0,
      clearTimeout, queueMicrotask, resetEditorIconRefresh() {}, syncEditorFallbackIcon() {},
      document: { querySelector: () => ({ value: "monogram" }) },
      isHttpUrl: () => false,
      dialogIconPreview: preview,
      applyFallbackIcon: () => { delete preview.dataset.remoteIconUrl; },
      iconUrlIsNeeded: () => gridNeedsIcon || !!preview.dataset.remoteIconUrl,
      releaseInactiveIconObjectUrls() {}, processIconFetchQueue() {}
    });
    await policy.updateFaviconPreview();
    assert.equal(preview.dataset.remoteIconUrl, undefined);
    assert.equal(controller.signal.aborted, !gridNeedsIcon);
  }
});
