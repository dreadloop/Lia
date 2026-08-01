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

test("manual refresh keeps the validated stale icon until replacement succeeds", () => {
  const source = extractFunction("refreshIconCache");
  const cacheWrite = source.indexOf("await responseCache.put");
  const liveReplacement = source.indexOf("el.style.backgroundImage", cacheWrite);
  const failureRetention = source.indexOf("if (!state.iconCache[imageUrl]", liveReplacement);

  assert.ok(cacheWrite !== -1 && liveReplacement > cacheWrite);
  assert.ok(failureRetention > liveReplacement);
  assert.doesNotMatch(source.slice(failureRetention), /delete state\.iconCache\[imageUrl\]/);
});
