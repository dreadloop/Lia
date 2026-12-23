const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const {
  searchSubmissionNeedsOnlineFeatures,
  searchWidgetSubmission
} = require("../search-policy.js");

function keyboardEvent(overrides = {}) {
  return {
    key: "Enter", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false,
    isComposing: false, repeat: false, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
    ...overrides
  };
}

function harness(overrides = {}) {
  const created = [];
  const assigned = [];
  const alerts = [];
  const queries = [];
  const removed = [];
  let disclosures = 0;
  let nextTabId = 100;
  const tabs = new Map();
  const context = loadFunctions([
    "hasSearchNewTabModifier", "isSearchNewTabShortcut", "handleSearchSubmitKeydown",
    "handleSearchSubmitClick", "handleSearchSubmit", "searchSubmissionAllowed",
    "openBrowserSearch", "backgroundTabPlacement", "openBackgroundSearchTab",
    "runBrowserSearchInTab", "waitForTab"
  ], {
    backgroundSearchTabIds: new Set(),
    setTimeout,
    Date,
    navigator: { userAgentData: { platform: "macOS" }, platform: "MacIntel" },
    state: { searchSelectionSaving: false, searchWidget: { mode: "search", engine: "duckduckgo" } },
    searchInput: { value: "Keep & reuse this draft" },
    searchSubmissionNeedsOnlineFeatures,
    searchWidgetSubmission,
    connectedFeaturesEnabled: () => true,
    showConnectedFeaturesDialog: () => { disclosures += 1; },
    chrome: {
      tabs: {
        create: async (options) => {
          created.push({ ...options });
          const tab = { id: nextTabId++, status: "complete", url: "about:blank" };
          tabs.set(tab.id, tab);
          return { ...tab };
        },
        get: async (id) => ({ ...tabs.get(id) }),
        getCurrent: async () => ({ id: 7 }),
        query: async () => [],
        remove: async (id) => { removed.push(id); }
      },
      search: {
        query: async (options) => {
          queries.push({ ...options });
          const tab = tabs.get(options.tabId);
          if (tab) tab.url = `https://search.test/?q=${encodeURIComponent(options.text)}`;
        }
      }
    },
    window: { location: { assign: (url) => assigned.push(url) } },
    showProblemNotification: (message) => alerts.push(message),
    showProfileCopyNotification: (message, { action }) => alerts.push(message, action),
    openSearchConfigDialog() {},
    ...overrides
  });
  return {
    context, created, assigned, alerts, queries, removed, disclosures: () => disclosures
  };
}

const BROWSER_WIDGET = { mode: "search", engine: "browser" };

for (const platform of ["macOS", "MacIntel", "Windows", "Linux x86_64"]) {
  test(`${platform} uses its primary modifier for one background submission`, async () => {
    const mac = /mac/i.test(platform);
    const { context, created, assigned } = harness({ navigator: { platform } });
    const event = keyboardEvent({ metaKey: mac, ctrlKey: !mac });
    await context.policy.handleSearchSubmitKeydown(event);
    assert.equal(event.defaultPrevented, true);
    assert.deepEqual(created, [{
      url: "https://duckduckgo.com/?q=Keep%20%26%20reuse%20this%20draft", active: false
    }]);
    assert.deepEqual(assigned, []);
    assert.equal(context.searchInput.value, "Keep & reuse this draft");
  });
}

test("the user-agent platform takes precedence over the legacy platform", async () => {
  const { context, created } = harness({
    navigator: { userAgentData: { platform: "Windows" }, platform: "MacIntel" }
  });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent({ metaKey: false, ctrlKey: true }));
  assert.equal(created.length, 1);
});

function clickEvent(overrides = {}) {
  return keyboardEvent({ key: undefined, type: "click", button: 0, detail: 1, ...overrides });
}

test("modified and middle clicks on the submit button open one background tab", async () => {
  for (const overrides of [{}, { type: "auxclick", button: 1, metaKey: false }]) {
    const { context, created, assigned } = harness();
    const event = clickEvent(overrides);
    await context.policy.handleSearchSubmitClick(event);
    assert.equal(event.defaultPrevented, true);
    assert.deepEqual(created, [{
      url: "https://duckduckgo.com/?q=Keep%20%26%20reuse%20this%20draft", active: false
    }]);
    assert.deepEqual(assigned, []);
  }
});

test("plain, mixed-modifier, and right clicks leave submission to the form", async () => {
  for (const overrides of [
    { metaKey: false }, { metaKey: false, ctrlKey: true }, { shiftKey: true },
    { altKey: true }, { type: "auxclick", button: 2, metaKey: false }
  ]) {
    const { context, created, assigned } = harness();
    const event = clickEvent(overrides);
    await context.policy.handleSearchSubmitClick(event);
    assert.equal(event.defaultPrevented, false);
    assert.equal(created.length, 0);
    assert.equal(assigned.length, 0);
  }
});

test("repeated clicks in a double click open only the first background tab", async () => {
  const { context, created, assigned } = harness();
  await context.policy.handleSearchSubmitClick(clickEvent());
  const second = clickEvent({ detail: 2 });
  await context.policy.handleSearchSubmitClick(second);
  assert.equal(second.defaultPrevented, true);
  assert.equal(created.length, 1);
  assert.equal(assigned.length, 0);
});

test("ordinary Enter remains a current-tab form submission", async () => {
  const { context, created, assigned } = harness();
  const event = keyboardEvent({ metaKey: false });
  await context.policy.handleSearchSubmitKeydown(event);
  assert.equal(event.defaultPrevented, false);
  await context.policy.handleSearchSubmit(event);
  assert.equal(assigned.length, 1);
  assert.equal(created.length, 0);
});

test("other keys, wrong or mixed modifiers, and handled events do not open tabs", async () => {
  for (const overrides of [
    { key: "a" }, { metaKey: false, ctrlKey: true }, { ctrlKey: true },
    { altKey: true }, { shiftKey: true }, { getModifierState: () => true },
    { defaultPrevented: true }
  ]) {
    const { context, created, assigned } = harness();
    const event = keyboardEvent(overrides);
    await context.policy.handleSearchSubmitKeydown(event);
    assert.equal(event.defaultPrevented, Boolean(overrides.defaultPrevented));
    assert.equal(created.length, 0);
    assert.equal(assigned.length, 0);
  }
});

test("modified composition and repeated Enter are cancelled while plain Enter stays native", async () => {
  for (const metaKey of [true, false]) {
    for (const overrides of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }]) {
      const { context, created, assigned } = harness();
      const event = keyboardEvent({ metaKey, ...overrides });
      await context.policy.handleSearchSubmitKeydown(event);
      assert.equal(event.defaultPrevented, metaKey);
      assert.equal(created.length, 0);
      assert.equal(assigned.length, 0);
    }
  }
});

test("empty queries do not create tabs", async () => {
  const { context, created } = harness({ searchInput: { value: "   " } });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent());
  assert.equal(created.length, 0);
});

for (const outcome of ["committed", "uncommitted", "failed", "revoked"]) {
  test(`background submission respects an in-flight selection save (${outcome})`, async () => {
    let resolve;
    let reject;
    let accepted = true;
    const pending = new Promise((res, rej) => { resolve = res; reject = rej; });
    const { context, created, assigned } = harness({
      state: { searchSelectionSaving: true, searchWidget: { mode: "search", engine: "duckduckgo" } },
      searchSelectionChangeOperation: pending,
      connectedFeaturesEnabled: () => accepted
    });
    const event = keyboardEvent();
    const submission = context.policy.handleSearchSubmitKeydown(event);
    assert.equal(event.defaultPrevented, true);
    assert.equal(created.length, 0);
    context.state.searchWidget = { mode: "chat", chatbot: "custom",
      customChatbotName: "Assistant", customChatbotUrl: "https://assistant.example/?q=%s" };
    if (outcome === "revoked") accepted = false;
    if (outcome === "failed") reject(new Error("storage unavailable"));
    else resolve(outcome !== "uncommitted");
    await submission;
    assert.deepEqual(created, outcome === "committed" ? [{
      url: "https://assistant.example/?q=Keep%20%26%20reuse%20this%20draft", active: false
    }] : []);
    assert.equal(assigned.length, 0);
    assert.equal(context.searchInput.value, "Keep & reuse this draft");
  });
}

test("local-only submission shows disclosure and does not create a tab", async () => {
  const { context, created, disclosures } = harness({ connectedFeaturesEnabled: () => false });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent());
  assert.equal(disclosures(), 1);
  assert.equal(created.length, 0);
});

test("tab-creation failure offers recovery without navigating or losing the draft", async () => {
  const { context, assigned, alerts } = harness({
    chrome: { tabs: { create: async () => { throw new Error("tab unavailable"); } } }
  });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent());
  assert.equal(assigned.length, 0);
  assert.equal(context.searchInput.value, "Keep & reuse this draft");
  assert.deepEqual(alerts, ["Lia could not open a new tab. Try again, or press Enter to open it here."]);
});

test("Browser default searches the current tab through the browser without online features", async () => {
  const { context, created, assigned, queries, disclosures } = harness({
    state: { searchSelectionSaving: false, searchWidget: BROWSER_WIDGET },
    connectedFeaturesEnabled: () => false
  });
  await context.policy.handleSearchSubmit(keyboardEvent({ metaKey: false }));
  assert.deepEqual(queries, [{ text: "Keep & reuse this draft", tabId: 7 }]);
  assert.equal(disclosures(), 0);
  assert.equal(created.length, 0);
  assert.equal(assigned.length, 0);
});

test("Browser default opens a background search in an inactive blank tab", async () => {
  const { context, created, queries } = harness({
    state: { searchSelectionSaving: false, searchWidget: BROWSER_WIDGET },
    connectedFeaturesEnabled: () => false
  });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent());
  assert.deepEqual(created, [{ url: "about:blank", active: false }]);
  assert.deepEqual(queries, [{ text: "Keep & reuse this draft", tabId: 100 }]);
  assert.equal(context.searchInput.value, "Keep & reuse this draft");
});

test("a failed background browser search closes its blank tab and keeps the draft", async () => {
  const { context, alerts, removed } = harness({
    state: { searchSelectionSaving: false, searchWidget: BROWSER_WIDGET },
    chrome: {
      tabs: {
        create: async () => ({ id: 41 }),
        get: async (id) => ({ id, status: "complete" }),
        getCurrent: async () => ({ id: 7 }),
        query: async () => [],
        remove: async (id) => { removed.push(id); }
      },
      search: { query: async () => { throw new Error("search unavailable"); } }
    }
  });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent());
  assert.deepEqual(removed, [41]);
  assert.deepEqual(alerts, ["Lia could not open a new tab. Try again, or press Enter to open it here."]);
  assert.equal(context.searchInput.value, "Keep & reuse this draft");
});

test("a failed current-tab browser search reports it", async () => {
  const { context, alerts } = harness({
    state: { searchSelectionSaving: false, searchWidget: BROWSER_WIDGET },
    chrome: {
      tabs: { getCurrent: async () => ({ id: 7 }) },
      search: { query: async () => { throw new Error("search unavailable"); } }
    }
  });
  await context.policy.handleSearchSubmit(keyboardEvent({ metaKey: false }));
  assert.deepEqual(alerts, ["Lia could not open the search. Try again."]);
});

test("Browser default trims the query and ignores blank text", async () => {
  const { context, queries } = harness({
    state: { searchSelectionSaving: false, searchWidget: BROWSER_WIDGET },
    searchInput: { value: "  lia  " }
  });
  await context.policy.handleSearchSubmit(keyboardEvent({ metaKey: false }));
  context.searchInput.value = "   ";
  await context.policy.handleSearchSubmit(keyboardEvent({ metaKey: false }));
  assert.deepEqual(queries, [{ text: "lia", tabId: 7 }]);
});

test("chat and other engines still need online features", async () => {
  for (const searchWidget of [
    { mode: "chat", chatbot: "chatgpt" },
    { mode: "search", engine: "google" }
  ]) {
    const { context, created, assigned, queries, disclosures } = harness({
      state: { searchSelectionSaving: false, searchWidget },
      connectedFeaturesEnabled: () => false
    });
    await context.policy.handleSearchSubmit(keyboardEvent({ metaKey: false }));
    assert.equal(disclosures(), 1);
    assert.equal(created.length + assigned.length + queries.length, 0);
  }
});

test("a pending switch away from Browser default rechecks online features", async () => {
  let resolve;
  const { context, created, assigned, queries, disclosures } = harness({
    state: { searchSelectionSaving: true, searchWidget: BROWSER_WIDGET },
    searchSelectionChangeOperation: new Promise((res) => { resolve = res; }),
    connectedFeaturesEnabled: () => false
  });
  const submission = context.policy.handleSearchSubmit(keyboardEvent({ metaKey: false }));
  context.state.searchWidget = { mode: "search", engine: "duckduckgo" };
  resolve(true);
  await submission;
  assert.equal(disclosures(), 1);
  assert.equal(created.length + assigned.length + queries.length, 0);
});

test("a browser without chrome.search names the fix and opens nothing", async () => {
  const { context, alerts, created } = harness({
    state: { searchSelectionSaving: false, searchWidget: BROWSER_WIDGET },
    chrome: { tabs: { create: async (options) => { created.push(options); return { id: 1 }; } } }
  });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent());
  assert.deepEqual(created, []);
  const [message, action] = alerts;
  assert.equal(message, "Lia can't use this browser's own search.");
  assert.equal(action.label, "Choose an engine");
  assert.equal(action.run, context.openSearchConfigDialog);
  assert.equal(context.searchInput.value, "Keep & reuse this draft");
});

test("a pending switch to Browser default searches without asking for online features", async () => {
  let resolve;
  const { context, queries, disclosures } = harness({
    state: { searchSelectionSaving: true, searchWidget: { mode: "search", engine: "duckduckgo" } },
    searchSelectionChangeOperation: new Promise((res) => { resolve = res; }),
    connectedFeaturesEnabled: () => false
  });
  const submission = context.policy.handleSearchSubmit(keyboardEvent({ metaKey: false }));
  context.state.searchWidget = BROWSER_WIDGET;
  resolve(true);
  await submission;
  assert.equal(disclosures(), 0);
  assert.deepEqual(queries, [{ text: "Keep & reuse this draft", tabId: 7 }]);
});

test("background tabs open right after Lia and behind search tabs it already opened", async () => {
  for (const [searchWidget, url] of [
    [BROWSER_WIDGET, "about:blank"],
    [{ mode: "search", engine: "duckduckgo" }, "https://duckduckgo.com/?q=Keep%20%26%20reuse%20this%20draft"]
  ]) {
    const { context, created } = harness({ state: { searchSelectionSaving: false, searchWidget } });
    const known = new Map([
      [8, { id: 8, index: 3, windowId: 3 }], [9, { id: 9, index: 4, windowId: 3 }],
      [11, { id: 11, index: 6, windowId: 3 }], [12, { id: 12, index: 5, windowId: 4 }]
    ]);
    context.backgroundSearchTabIds = new Set([8, 9, 11, 12, 13]);
    const get = context.chrome.tabs.get;
    context.chrome.tabs.getCurrent = async () => ({ id: 7, index: 2, windowId: 3 });
    context.chrome.tabs.get = async (id) => {
      if (known.has(id)) return known.get(id);
      if (id >= 100) return get(id);
      throw new Error("No tab with that ID");
    };
    await context.policy.handleSearchSubmitKeydown(keyboardEvent());
    // Index 5 is free in Lia's window: 11 sits apart and 12 is in another window.
    assert.deepEqual(created, [{ url, active: false, windowId: 3, index: 5, openerTabId: 7 }]);
    assert.equal(context.backgroundSearchTabIds.has(13), false);
    assert.equal(context.backgroundSearchTabIds.has(100), true);
  }
});

test("a background browser search that does not start is tried again, then reported", async () => {
  for (const [startsOn, expectedQueries, expectedAlerts] of [[2, 2, 0], [Infinity, 2, 1]]) {
    let calls = 0;
    const tabs = new Map();
    // Each poll advances a fake clock, so the two 1.5-second waits cost nothing.
    let now = 0;
    const { context, alerts, removed, created } = harness({
      Date: { now: () => now },
      setTimeout: (run, delay) => { now += delay; setImmediate(run); },
      state: { searchSelectionSaving: false, searchWidget: BROWSER_WIDGET },
      chrome: {
        tabs: {
          create: async (options) => {
            created.push(options);
            tabs.set(41, { id: 41, status: "complete", url: "about:blank" });
            return { id: 41 };
          },
          get: async (id) => ({ ...tabs.get(id) }),
          getCurrent: async () => ({ id: 7 }),
          query: async () => [],
          remove: async (id) => { removed.push(id); }
        },
        search: {
          query: async ({ tabId }) => {
            calls += 1;
            if (calls >= startsOn) tabs.get(tabId).pendingUrl = "https://search.test/?q=x";
          }
        }
      }
    });
    await context.policy.handleSearchSubmitKeydown(keyboardEvent());
    assert.equal(calls, expectedQueries);
    assert.equal(alerts.length, expectedAlerts);
    assert.deepEqual(removed, expectedAlerts ? [41] : []);
  }
});

test("closing the blank tab before the search runs shows no alert", async () => {
  for (const closeWhen of ["created", "searching"]) {
    let open = true;
    const { context, alerts, queries } = harness({
      state: { searchSelectionSaving: false, searchWidget: BROWSER_WIDGET },
      chrome: {
        tabs: {
          create: async () => {
            if (closeWhen === "created") open = false;
            return { id: 41 };
          },
          get: async (id) => {
            if (!open) throw new Error(`No tab with id: ${id}`);
            return { id, status: "complete", url: "about:blank" };
          },
          getCurrent: async () => ({ id: 7 }),
          remove: async () => {}
        },
        search: {
          query: async (options) => {
            queries.push(options);
            open = false;
            throw new Error("No tab with id: 41");
          }
        }
      }
    });
    await context.policy.handleSearchSubmitKeydown(keyboardEvent());
    assert.deepEqual(alerts, [], closeWhen);
    assert.equal(queries.length, closeWhen === "created" ? 0 : 1, closeWhen);
    assert.equal(context.backgroundSearchTabIds.size, 0, closeWhen);
  }
});
