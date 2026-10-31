const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const urlPolicy = require("../url-policy.js");

function createBackgroundHarness({ failStorage = false, consoleOverride = null, initialStored = {} } = {}) {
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
    importScripts: (resource) => {
      assert.equal(resource, "url-policy.js");
      context.LiaUrlPolicy = urlPolicy;
    },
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
