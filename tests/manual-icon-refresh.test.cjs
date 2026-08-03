const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appSource = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

function extractFunction(name) {
  const markers = [`function ${name}(`, `async function ${name}(`];
  const start = markers.reduce((found, marker) => {
    const index = appSource.indexOf(marker);
    return index === -1 || (found !== -1 && found < index) ? found : index;
  }, -1);
  assert.notEqual(start, -1, `Expected app.js to define ${name}`);
  const parametersStart = appSource.indexOf("(", start);
  let parameterDepth = 0;
  let bodyStart = -1;
  for (let index = parametersStart; index < appSource.length; index += 1) {
    if (appSource[index] === "(") parameterDepth += 1;
    if (appSource[index] === ")") {
      parameterDepth -= 1;
      if (parameterDepth === 0) {
        bodyStart = appSource.indexOf("{", index + 1);
        break;
      }
    }
  }
  let depth = 0;
  for (let index = bodyStart; index < appSource.length; index += 1) {
    if (appSource[index] === "{") depth += 1;
    if (appSource[index] === "}") depth -= 1;
    if (depth === 0) return appSource.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name}`);
}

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

test("a failed icon cache write keeps the fingerprint so the next save retries", async () => {
  const writes = [];
  const timers = new Map();
  let timerId = 0;
  const reported = [];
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
    reportStorageError: (error) => {
      reported.push(error);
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
  assert.equal(reported.length, 1);
  assert.equal(state.iconCacheMetadataFingerprint, JSON.stringify(Object.fromEntries([
    ["https://a.example/icon.png", { cachedAt: 1, byteSize: 10, contentType: "image/png" }]
  ])));

  context.policy.scheduleIconCacheSave();
  timers.get(3)();
  await Promise.resolve();
  assert.equal(reported.length, 2);
});

test("manual refresh keeps the validated stale icon until replacement succeeds", () => {
  const source = extractFunction("refreshIconCache");
  const cacheWrite = source.indexOf("await responseCache.put");
  const liveReplacement = source.indexOf("el.style.backgroundImage", cacheWrite);
  const failureRetention = source.indexOf("if (!state.iconCache[imageUrl]", liveReplacement);

  assert.ok(cacheWrite !== -1 && liveReplacement > cacheWrite);
  assert.ok(failureRetention > liveReplacement);
  assert.doesNotMatch(source.slice(failureRetention), /delete state\.iconCache\[imageUrl\]/);
});
