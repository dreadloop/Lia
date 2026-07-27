const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const urlPolicy = require("../url-policy.js");

function createBackgroundHarness() {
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
    console,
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
          get: async (key) => ({ [key]: stored[key] }),
          set: async (items) => Object.assign(stored, items)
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

test("context menus are restricted to HTTP/S pages and link targets", () => {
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
      },
      {
        id: "add-link-to-lia",
        title: "Add link to Lia",
        contexts: ["link"],
        targetUrlPatterns: ["http://*/*", "https://*/*"]
      }
    ]
  );
});

test("context-menu clicks queue only HTTP/S destinations", async () => {
  const harness = createBackgroundHarness();
  await harness.click({
    menuItemId: "add-page-to-lia",
    pageUrl: "https://example.com/page"
  }, {
    title: "Example page"
  });
  await harness.click({
    menuItemId: "add-link-to-lia",
    linkUrl: "http://example.net/link"
  }, {
    title: "Source page"
  });

  const queued = harness.stored["liaPendingAddRequests:v1"];
  assert.equal(queued.length, 2);
  assert.equal(queued[0].url, "https://example.com/page");
  assert.equal(queued[1].url, "http://example.net/link");

  for (const [menuItemId, urlProperty, value] of [
    ["add-page-to-lia", "pageUrl", "brave://extensions/"],
    ["add-page-to-lia", "pageUrl", "file:///tmp/example.txt"],
    ["add-link-to-lia", "linkUrl", "mailto:user@example.com"],
    ["add-link-to-lia", "linkUrl", "steam://run/123"]
  ]) {
    await harness.click({ menuItemId, [urlProperty]: value }, { title: "Ignored" });
  }
  await harness.click({
    menuItemId: "unknown-menu",
    pageUrl: "https://example.org/"
  }, {
    title: "Ignored"
  });
  assert.equal(harness.stored["liaPendingAddRequests:v1"].length, 2);
});
