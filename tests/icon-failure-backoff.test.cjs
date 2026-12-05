const test = require("node:test");
const assert = require("node:assert/strict");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");
const { classifyIconFailure, iconFailureKind } = require("../cache-policy.js");

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const url = "https://icons.example/icon.png";

test("only answers that repeat are lasting failures", () => {
  const table = [
    [["http", 404], "lasting"],
    [["http", 403], "lasting"],
    [["http", 410], "lasting"],
    [["http", 408], "temporary"],
    [["http", 429], "temporary"],
    [["http", 500], "temporary"],
    [["http", 503], "temporary"],
    [["http", undefined], "temporary"],
    [["validation"], "lasting"],
    [["network"], "temporary"],
    [["timeout"], "temporary"],
    [["storage"], "temporary"],
    [["unexpected"], "temporary"]
  ];
  for (const [args, expected] of table) {
    assert.equal(classifyIconFailure(...args), expected, args.join(" "));
  }
});

test("failure kinds follow what the icon pipeline throws", () => {
  assert.equal(iconFailureKind(new TypeError("Failed to fetch")), "network");
  assert.equal(iconFailureKind(Object.assign(new Error("status"), { iconHttpStatus: 404 })), "http");
  assert.equal(iconFailureKind(new Error("unsupported icon content type")), "validation");
  assert.equal(iconFailureKind(new DOMException("decode", "EncodingError")), "validation");
  assert.equal(iconFailureKind(new DOMException("aborted", "AbortError"), { timedOut: true }), "timeout");
  assert.equal(iconFailureKind(new TypeError("body"), { timedOut: true }), "timeout");
  assert.equal(iconFailureKind(new Error("quota"), { storage: true }), "storage");
});

function blockHarness(now) {
  const saves = [];
  const state = { failedIconUrls: new Map(), temporaryIconFailures: new Map() };
  const clock = { now };
  const { policy } = loadFunctions(["iconUrlIsBlocked", "recordIconFailure", "clearIconFailures"], {
    state, Date: { now: () => clock.now }, FAILED_ICON_URLS_TTL: 24 * HOUR,
    TEMPORARY_ICON_FAILURE_BACKOFF: 5 * MINUTE, MAX_FAILED_ICON_URLS: 3,
    scheduleFailedIconUrlsSave: () => saves.push(clock.now)
  });
  return { state, clock, saves, ...policy };
}

test("a lasting failure blocks for 24 hours, then leaves the persisted map", () => {
  const { state, clock, saves, recordIconFailure, iconUrlIsBlocked } = blockHarness(1_000_000);
  recordIconFailure(url, "lasting");
  assert.equal(saves.length, 1);
  clock.now += 24 * HOUR - 1;
  assert.equal(iconUrlIsBlocked(url), true);
  clock.now += 1;
  assert.equal(iconUrlIsBlocked(url), false);
  assert.equal(state.failedIconUrls.has(url), false, "expired entries are removed lazily");
  assert.equal(saves.length, 2, "the removal is persisted");
});

test("a temporary failure blocks for five minutes and is never persisted", () => {
  const { state, clock, saves, recordIconFailure, iconUrlIsBlocked } = blockHarness(1_000_000);
  recordIconFailure(url, "temporary");
  assert.equal(saves.length, 0);
  assert.equal(state.failedIconUrls.size, 0);
  clock.now += 5 * MINUTE - 1;
  assert.equal(iconUrlIsBlocked(url), true);
  clock.now += 1;
  assert.equal(iconUrlIsBlocked(url), false);
  assert.equal(state.temporaryIconFailures.size, 0);
  assert.equal(saves.length, 0);
});

test("a failure recorded in the future does not block", () => {
  const { state, iconUrlIsBlocked } = blockHarness(1_000_000);
  state.failedIconUrls.set(url, 1_000_000 + HOUR);
  assert.equal(iconUrlIsBlocked(url), false);
});

test("temporary failures stay bounded and keep the newest entries", () => {
  const { state, recordIconFailure } = blockHarness(1_000_000);
  for (let index = 0; index < 5; index += 1) recordIconFailure(`https://icons.example/${index}.png`, "temporary");
  assert.deepEqual([...state.temporaryIconFailures.keys()], [
    "https://icons.example/2.png", "https://icons.example/3.png", "https://icons.example/4.png"
  ]);
});

test("a manual or successful refresh clears both kinds of block", () => {
  const { state, saves, recordIconFailure, clearIconFailures, iconUrlIsBlocked } = blockHarness(1_000_000);
  recordIconFailure(url, "lasting");
  recordIconFailure(url, "temporary");
  clearIconFailures(url);
  assert.equal(iconUrlIsBlocked(url), false);
  assert.equal(state.failedIconUrls.size + state.temporaryIconFailures.size, 0);
  assert.equal(saves.length, 2);
});

test("queueIconRefresh stays blocked during a backoff and queues once it expires", async () => {
  const clock = { now: 1_000_000 };
  const state = {
    failedIconUrls: new Map(), temporaryIconFailures: new Map(), pendingIconUrls: new Set(),
    activeIconRequests: new Map(), iconFetchQueue: [], iconViewGeneration: 1,
    activeIconViewUrls: new Set([url]), activeIconFetches: 0
  };
  const { policy } = loadFunctions(["queueIconRefresh", "iconUrlIsBlocked", "recordIconFailure", "settleIconRequest"], {
    state, Date: { now: () => clock.now }, FAILED_ICON_URLS_TTL: 24 * HOUR,
    TEMPORARY_ICON_FAILURE_BACKOFF: 5 * MINUTE, MAX_FAILED_ICON_URLS: 150,
    scheduleFailedIconUrlsSave() {}, connectedFeaturesEnabled: () => true,
    iconUrlIsNeeded: (candidate) => state.activeIconViewUrls.has(candidate),
    processIconFetchQueue() {}
  });
  policy.recordIconFailure(url, "temporary");
  assert.equal(await policy.queueIconRefresh(url), "blocked");
  assert.equal(state.iconFetchQueue.length, 0);
  clock.now += 5 * MINUTE;
  const completion = policy.queueIconRefresh(url);
  assert.equal(state.iconFetchQueue.length, 1);
  policy.settleIconRequest(state.iconFetchQueue[0], "refreshed");
  assert.equal(await completion, "refreshed");
});

test("coming back online clears temporary failures and retries only those tiles", () => {
  const retried = [];
  const state = {
    temporaryIconFailures: new Map([[url, 1], ["https://other.example/i.png", 1]]),
    failedIconUrls: new Map([["https://lasting.example/i.png", 1]])
  };
  const { policy } = loadFunctions(["retryTemporaryIconFailures"], {
    state, refreshConnectedTileIcons: (urls) => retried.push([...urls])
  });
  policy.retryTemporaryIconFailures();
  assert.deepEqual(retried, [[url, "https://other.example/i.png"]]);
  assert.equal(state.temporaryIconFailures.size, 0);
  assert.equal(state.failedIconUrls.size, 1, "lasting failures keep their 24-hour block");
  policy.retryTemporaryIconFailures();
  assert.equal(retried.length, 1, "nothing to retry when no temporary failure exists");
  assert.match(appSource, /addEventListener\("online", retryTemporaryIconFailures\)/);
});

test("the online retry re-applies only the affected tiles, and nothing with online features off", () => {
  const applied = [];
  let enabled = true;
  const icon = (tile) => ({ tile });
  const { policy } = loadFunctions(["refreshConnectedTileIcons"], {
    state: { tiles: [
      { id: "a", image: url }, { id: "b", image: "https://cached.example/i.png" }, { id: "c", image: "data:image/png;x" }
    ] },
    connectedFeaturesEnabled: () => enabled,
    isHttpUrl: (value) => value.startsWith("https://"),
    tileElements: new Map([["a", "elA"], ["b", "elB"]]),
    tileChild: (element) => icon(element),
    applyIconToElement: (element, image) => applied.push([element.tile, image])
  });
  policy.refreshConnectedTileIcons(new Set([url]));
  assert.deepEqual(applied, [["elA", url]]);
  applied.length = 0;
  policy.refreshConnectedTileIcons();
  assert.deepEqual(applied.map(([element]) => element), ["elA", "elB"]);
  applied.length = 0;
  enabled = false;
  policy.refreshConnectedTileIcons(new Set([url]));
  assert.deepEqual(applied, []);
});

function refreshHarness({ fetchRemote, put = async () => {} }) {
  const state = {
    iconCache: {}, activeIconRequests: new Map(), failedIconUrls: new Map(),
    temporaryIconFailures: new Map(), transientIconObjectUrls: new Map(), remoteIconElements: new Map()
  };
  const blob = new Blob([new Uint8Array([1])], { type: "image/png" });
  const { policy } = loadFunctions(["refreshIconCache", "prepareDownloadedIcon", "recordIconFailure", "clearIconFailures"], {
    readLimitedImageBlob: require("../remote-fetch.js").readLimitedImageBlob, state, AbortController, Response, Blob, Uint8Array, ...require("../cache-policy.js"),
    connectedFeaturesEnabled: () => true, iconRequestIsCurrent: () => true,
    setTimeout: () => 1, clearTimeout() {}, ICON_FETCH_TIMEOUT_MS: 100, MAX_FAILED_ICON_URLS: 150,
    MAX_ICON_SOURCE_BYTES: 100, MAX_STORED_ICON_BYTES: 100,
    SUPPORTED_ICON_TYPES: new Set(["image/png"]), ICON_CACHE_BYTE_SIZE_HEADER: "size",
    fetchRemote, isSupportedStaticIconBytes: () => true, normalizeIconBlob: async () => blob,
    decodeIconBlob: async () => "blob:replacement",
    getIconResponseCache: async () => ({ put }),
    URL: { revokeObjectURL() {} }, console: { warn() {} },
    revokeObjectUrlsAfterPaint() {}, scheduleFailedIconUrlsSave() {},
    scheduleIconCacheSave() {}, scheduleIconCacheMaintenance() {}
  });
  return { state, refresh: () => policy.refreshIconCache({ url }) };
}

const pngResponse = (init = {}) => new Response(new Uint8Array([1, 2, 3]), {
  headers: { "content-type": "image/png" }, ...init
});

test("refreshIconCache sorts each failure into the lasting or temporary map", async () => {
  const cases = [
    ["404", async () => new Response("", { status: 404 }), "lasting"],
    ["410", async () => new Response("", { status: 410 }), "lasting"],
    ["408", async () => new Response("", { status: 408 }), "temporary"],
    ["429", async () => new Response("", { status: 429 }), "temporary"],
    ["503", async () => new Response("", { status: 503 }), "temporary"],
    ["offline fetch", async () => { throw new TypeError("Failed to fetch"); }, "temporary"],
    ["wrong content type", async () => new Response("x", { headers: { "content-type": "text/html" } }), "lasting"],
    ["oversized body", async () => pngResponse({ headers: { "content-type": "image/png", "content-length": "5000" } }), "lasting"]
  ];
  for (const [label, fetchRemote, expected] of cases) {
    const { state, refresh } = refreshHarness({ fetchRemote });
    assert.equal(await refresh(), "failed", label);
    assert.equal(state.failedIconUrls.has(url), expected === "lasting", `${label}: persisted map`);
    assert.equal(state.temporaryIconFailures.has(url), expected === "temporary", `${label}: memory map`);
  }
});

test("a failed Cache Storage write is a temporary failure", async () => {
  const quota = refreshHarness({ fetchRemote: async () => pngResponse(), put: async () => { throw new Error("quota"); } });
  assert.equal(await quota.refresh(), "failed");
  assert.equal(quota.state.temporaryIconFailures.has(url), true);
  assert.equal(quota.state.failedIconUrls.size, 0);
});

test("a successful refresh clears an earlier temporary failure", async () => {
  const { state, refresh } = refreshHarness({ fetchRemote: async () => pngResponse() });
  state.temporaryIconFailures.set(url, 1);
  assert.equal(await refresh(), "refreshed");
  assert.equal(state.temporaryIconFailures.size, 0);
});
