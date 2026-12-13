const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const urlPolicy = require("../url-policy.js");

const WORKER_MODULES = {
  "url-policy.js": ["LiaUrlPolicy", urlPolicy],
  "remote-fetch.js": ["LiaRemoteFetch", require("../remote-fetch.js")],
  "cache-policy.js": ["LiaCachePolicy", require("../cache-policy.js")],
  "connected-features-policy.js": [
    "LiaConnectedFeaturesPolicy",
    require("../connected-features-policy.js")
  ]
};

function createBackgroundHarness({
  failStorage = false,
  consoleOverride = null,
  initialStored = {},
  fetch: fetchOverride = null,
  caches = undefined,
  openPages = []
} = {}) {
  const installedListeners = [];
  const clickListeners = [];
  const messageListeners = [];
  const storageChangeListeners = [];
  const menuItems = [];
  const menuUpdates = [];
  const runtime = { lastError: null };
  const stored = {
    "liaActiveProfileId:v1": "profile-1",
    "liaPendingAddRequests:v1": [],
    ...initialStored
  };
  let nextId = 0;
  const context = {
    console: consoleOverride ?? console,
    crypto: {
      randomUUID: () => `request-${++nextId}`
    },
    importScripts: (...resources) => {
      for (const resource of resources) {
        assert.ok(WORKER_MODULES[resource], `unexpected worker import ${resource}`);
        const [name, policy] = WORKER_MODULES[resource];
        context[name] = policy;
      }
    },
    URL, Response, Blob, AbortController, setTimeout, clearTimeout,
    // remote-fetch.js calls the global fetch, so the stub replaces it there.
    caches,
    self: { clients: { matchAll: async () => openPages.map((url) => ({ url })) } },
    chrome: {
      runtime: {
        get lastError() { return runtime.lastError; },
        onInstalled: {
          addListener: (listener) => installedListeners.push(listener)
        },
        onMessage: {
          addListener: (listener) => messageListeners.push(listener)
        }
      },
      contextMenus: {
        removeAll: (callback) => {
          menuItems.length = 0;
          callback();
        },
        create: (item, callback) => {
          menuItems.push(item);
          callback?.();
        },
        update: (id, properties, callback) => {
          menuUpdates.push({ id, ...properties });
          runtime.lastError = runtime.menuMissing ? { message: "Cannot find menu item" } : null;
          callback?.();
          runtime.lastError = null;
        },
        onClicked: {
          addListener: (listener) => clickListeners.push(listener)
        }
      },
      storage: {
        onChanged: {
          addListener: (listener) => storageChangeListeners.push(listener)
        },
        local: {
          get: async (keys) => {
            if (failStorage) throw new Error("storage read failed");
            return Object.fromEntries([].concat(keys).map((key) => [key, stored[key]]));
          },
          set: async (items) => {
            if (failStorage) throw new Error("storage write failed");
            Object.assign(stored, items);
          }
        }
      }
    }
  };
  vm.createContext(context);
  if (fetchOverride) globalThis.fetch = fetchOverride;
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, "..", "background.js"), "utf8"),
    context
  );
  return {
    click: clickListeners[0],
    install: installedListeners[0],
    menuItems,
    menuUpdates,
    runtime,
    storageChangeListeners,
    messageListeners,
    stored
  };
}

test("the context menu is restricted to HTTP/S pages", () => {
  const harness = createBackgroundHarness();
  harness.install();
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.menuItems)),
    [
      {
        id: "add-page-to-lia",
        title: "Add page to Lia",
        contexts: ["page"],
        documentUrlPatterns: ["http://*/*", "https://*/*"]
      }
    ]
  );
});

test("context-menu clicks queue only HTTP/S pages", async () => {
  const harness = createBackgroundHarness();
  await harness.click({
    menuItemId: "add-page-to-lia",
    pageUrl: "https://example.com/page"
  }, {
    title: "Example page"
  });
  const queued = harness.stored["liaPendingAddRequests:v1"];
  assert.equal(queued.length, 1);
  assert.equal(queued[0].url, "https://example.com/page");

  for (const value of ["brave://extensions/", "file:///tmp/example.txt"]) {
    await harness.click({
      menuItemId: "add-page-to-lia",
      pageUrl: value
    }, {
      title: "Ignored"
    });
  }
  await harness.click({
    menuItemId: "add-link-to-lia",
    linkUrl: "https://example.net/link"
  }, {
    title: "Ignored"
  });
  await harness.click({
    menuItemId: "unknown-menu",
    pageUrl: "https://example.org/"
  }, {
    title: "Ignored"
  });
  assert.equal(harness.stored["liaPendingAddRequests:v1"].length, 1);
});

test("context-menu clicks queue pages up to the URL limit", async () => {
  const harness = createBackgroundHarness();
  const urlOfLength = (length) => `https://example.com/${"a".repeat(length - "https://example.com/".length)}`;
  for (const length of [urlPolicy.MAX_URL_LENGTH, urlPolicy.MAX_URL_LENGTH + 1]) {
    await harness.click({ menuItemId: "add-page-to-lia", pageUrl: urlOfLength(length) }, { title: "Long page" });
  }
  const queued = harness.stored["liaPendingAddRequests:v1"];
  assert.equal(queued.length, 1);
  assert.equal(queued[0].url.length, urlPolicy.MAX_URL_LENGTH);
});

test("context-menu clicks log a storage failure instead of throwing or dropping silently", async () => {
  const errors = [];
  const harness = createBackgroundHarness({
    failStorage: true,
    consoleOverride: {
      error: (...args) => {
        errors.push(args);
      }
    }
  });

  await harness.click({
    menuItemId: "add-page-to-lia",
    pageUrl: "https://example.com/page"
  }, {
    title: "Example page"
  });

  assert.equal(harness.stored["liaPendingAddRequests:v1"].length, 0);
  assert.ok(errors.some((args) => args[0] === "Failed to queue a shortcut from the context menu"));
});

test("pending context-menu additions are capped and drop the oldest request", async () => {
  const harness = createBackgroundHarness();
  for (let index = 0; index < 51; index += 1) {
    await harness.click({
      menuItemId: "add-page-to-lia",
      pageUrl: `https://example.com/${index}`
    }, { title: `Page ${index}` });
  }
  const queued = harness.stored["liaPendingAddRequests:v1"];
  assert.equal(queued.length, 50);
  assert.equal(queued[0].url, "https://example.com/1");
  assert.equal(queued.at(-1).url, "https://example.com/50");
});

const FULL_TITLE = "Add page to Lia (grid is full)";
const settle = () => new Promise((resolve) => setImmediate(resolve));
const lastUpdate = (harness) => harness.menuUpdates.at(-1);
const notifyChange = async (harness, changes) => {
  harness.storageChangeListeners.forEach((listener) => listener(changes, "local"));
  await settle();
};

test("the menu starts enabled when no grid-full flag exists", async () => {
  const harness = createBackgroundHarness();
  harness.install();
  await settle();
  assert.deepEqual(lastUpdate(harness), { id: "add-page-to-lia", enabled: true, title: "Add page to Lia" });
});

test("the menu is disabled while the flag says the active profile's grid is full", async () => {
  const harness = createBackgroundHarness({
    initialStored: { "liaContextMenuState:v1": { profileId: "profile-1", full: true } }
  });
  await settle();
  assert.deepEqual(lastUpdate(harness), { id: "add-page-to-lia", enabled: false, title: FULL_TITLE });

  harness.stored["liaContextMenuState:v1"] = { profileId: "profile-1", full: false };
  await notifyChange(harness, { "liaContextMenuState:v1": {} });
  assert.deepEqual(lastUpdate(harness), { id: "add-page-to-lia", enabled: true, title: "Add page to Lia" });
});

test("a full flag for another profile is ignored and a profile switch re-evaluates it", async () => {
  const harness = createBackgroundHarness({
    initialStored: { "liaContextMenuState:v1": { profileId: "profile-2", full: true } }
  });
  await settle();
  assert.equal(lastUpdate(harness).enabled, true);

  harness.stored["liaActiveProfileId:v1"] = "profile-2";
  await notifyChange(harness, { "liaActiveProfileId:v1": {} });
  assert.deepEqual(lastUpdate(harness), { id: "add-page-to-lia", enabled: false, title: FULL_TITLE });
});

test("malformed flags leave the menu enabled", async () => {
  for (const flag of ["full", 3, null, { profileId: "profile-1", full: "yes" }, { profileId: 1, full: true }]) {
    const harness = createBackgroundHarness({ initialStored: { "liaContextMenuState:v1": flag } });
    await settle();
    assert.equal(lastUpdate(harness).enabled, true, JSON.stringify(flag));
  }
});

test("unrelated storage changes and other areas do not touch the menu", async () => {
  const harness = createBackgroundHarness();
  await settle();
  const before = harness.menuUpdates.length;
  await notifyChange(harness, { "liaIconCacheMetadata:v2": {} });
  harness.storageChangeListeners.forEach((listener) => listener({ "liaContextMenuState:v1": {} }, "sync"));
  await settle();
  assert.equal(harness.menuUpdates.length, before);
});

test("installing applies the saved state after the menu exists", async () => {
  const harness = createBackgroundHarness({
    initialStored: { "liaContextMenuState:v1": { profileId: "profile-1", full: true } }
  });
  harness.install();
  await settle();
  assert.equal(harness.menuItems.length, 1);
  assert.equal(lastUpdate(harness).enabled, false);
});

test("a missing menu at worker start is not an error, but a later failure is logged", async () => {
  const errors = [];
  const harness = createBackgroundHarness({ consoleOverride: { error: (...args) => errors.push(args) } });
  harness.runtime.menuMissing = true;
  await settle();
  assert.deepEqual(errors, []);
  await notifyChange(harness, { "liaContextMenuState:v1": {} });
  assert.ok(errors.some((args) => args[0] === "Failed to update Lia context menu"));
});

test("a storage read failure while updating the menu is logged", async () => {
  const errors = [];
  createBackgroundHarness({ failStorage: true, consoleOverride: { error: (...args) => errors.push(args) } });
  await settle();
  assert.ok(errors.some((args) => args[0] === "Failed to read the Lia context-menu state"));
});

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);
const ICON_URL = "https://www.google.com/s2/favicons?domain=example.com&sz=128";

function createPrefetchCache() {
  const entries = new Map();
  const cache = {
    put: async (url, response) => { entries.set(url, response); },
    keys: async () => [...entries.keys()].map((url) => ({ url })),
    delete: async (request) => entries.delete(request.url ?? request)
  };
  return { entries, caches: { open: async (name) => { cache.name = name; return cache; } }, cache };
}

async function prefetchClick(options = {}) {
  const requests = [];
  const { entries, caches, cache } = createPrefetchCache();
  if (options.staleStagedCopy) entries.set(ICON_URL, new Response(PNG_1PX));
  const originalFetch = globalThis.fetch;
  try {
    const harness = createBackgroundHarness({
      caches,
      initialStored: { "liaConnectedFeaturesConsent:v1": "accepted", ...options.stored },
      openPages: options.openPages,
      fetch: async (url, init) => {
        requests.push({ url, init });
        return options.response?.() ?? new Response(PNG_1PX, { headers: { "content-type": "image/png" } });
      }
    });
    await harness.click({ menuItemId: "add-page-to-lia", pageUrl: "https://example.com/page" }, { title: "Example" });
    return { harness, requests, entries, cache };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("a context-menu add stages its favicon for the page without credentials", async () => {
  const { harness, requests, entries, cache } = await prefetchClick();
  assert.equal(harness.stored["liaPendingAddRequests:v1"].length, 1);
  assert.deepEqual(requests.map((request) => request.url), [ICON_URL]);
  assert.equal(requests[0].init.credentials, "omit");
  assert.equal(cache.name, "lia-icon-prefetch-v1");
  assert.equal((await entries.get(ICON_URL).blob()).size, PNG_1PX.length);
  assert.ok(Number(entries.get(ICON_URL).headers.get("x-lia-fetched-at")) > 0);
  // The worker never writes the page's trusted icon cache metadata.
  assert.equal(harness.stored["liaIconCacheMetadata:v2"], undefined);
});

test("the favicon prefetch respects online features, open pages, the cache, and failures", async () => {
  const cases = {
    "online features off": { stored: { "liaConnectedFeaturesConsent:v1": "declined" } },
    "a Lia page is open": { openPages: ["chrome-extension://lia-id/newtab.html"] },
    "already cached": { stored: { "liaIconCacheMetadata:v2": { [ICON_URL]: { cachedAt: 1 } } } },
    "recent lasting failure": { stored: { "liaFailedIconUrls:v1": [[ICON_URL, Date.now()]] } }
  };
  for (const [label, options] of Object.entries(cases)) {
    const { harness, requests, entries } = await prefetchClick(options);
    assert.equal(harness.stored["liaPendingAddRequests:v1"].length, 1, label);
    assert.equal(requests.length, 0, label);
    assert.equal(entries.size, 0, label);
  }
});

test("the favicon prefetch stores nothing for a rejected response", async () => {
  const responses = {
    "HTTP error": () => new Response("missing", { status: 404, headers: { "content-type": "image/png" } }),
    "unsupported type": () => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }),
    "too large": () => new Response(new Uint8Array(600_000), { headers: { "content-type": "image/png" } })
  };
  for (const [label, response] of Object.entries(responses)) {
    // A staged copy from an earlier add must not survive a failed download.
    const { harness, requests, entries } = await prefetchClick({ response, staleStagedCopy: true });
    assert.equal(harness.stored["liaPendingAddRequests:v1"].length, 1, label);
    assert.equal(requests.length, 1, label);
    assert.equal(entries.size, 0, label);
  }
});

test("the worker's icon constants match the page that validates its downloads", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const constant = (source, name) => source.match(new RegExp(`^const ${name} = ([^;]+);`, "m"))?.[1];
  const page = read("app.js");
  const worker = read("background.js");
  for (const name of [
    "CONNECTED_FEATURES_CONSENT_KEY",
    "ICON_CACHE_KEY",
    "FAILED_ICON_URLS_KEY",
    "FAILED_ICON_URLS_TTL",
    "ICON_FETCH_TIMEOUT_MS"
  ]) {
    assert.ok(constant(worker, name), name);
    assert.equal(constant(worker, name), constant(page, name), name);
  }
  assert.equal(constant(worker, "MAX_PREFETCHED_ICON_BYTES"), constant(page, "MAX_STORED_ICON_BYTES"));
  const types = (source) => source
    .match(/const SUPPORTED_ICON_TYPES = new Set\(\[([^\]]+)\]\)/)[1]
    .replace(/\s+/g, "");
  assert.equal(types(worker), types(page));
});
