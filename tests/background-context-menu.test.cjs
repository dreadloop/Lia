const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const urlPolicy = require("../url-policy.js");

function createBackgroundHarness({ failStorage = false, consoleOverride = null } = {}) {
  const installedListeners = [];
  const clickListeners = [];
  const messageListeners = [];
  const menuItems = [];
  const stored = {
    "liaActiveProfileId:v1": "profile-1",
    "liaPendingAddRequests:v1": []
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
        create: (item) => menuItems.push(item),
        onClicked: {
          addListener: (listener) => clickListeners.push(listener)
        }
      },
      storage: {
        local: {
          get: async (key) => {
            if (failStorage) throw new Error("storage read failed");
            return { [key]: stored[key] };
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
