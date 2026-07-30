const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createHarness(write) {
  const state = {
    activeProfileId: "profile-1",
    activeProfile: {
      id: "profile-1",
      name: "Default",
      tiles: [{ id: "tile-1", x: 0, y: 0 }],
      searchWidget: {
        enabled: true,
        mode: "search",
        engine: "duckduckgo",
        chatbot: "chatgpt",
        customSearchName: "",
        customSearchUrl: "",
        customChatbotName: "",
        customChatbotUrl: "",
        openInNewTab: false,
        x: 3,
        y: 2
      }
    },
    tiles: [{ id: "tile-1", x: 0, y: 0 }],
    searchWidget: {
      enabled: true,
      mode: "search",
      engine: "duckduckgo",
      chatbot: "chatgpt",
      customSearchName: "",
      customSearchUrl: "",
      customChatbotName: "",
      customChatbotUrl: "",
      openInNewTab: false,
      x: 3,
      y: 2
    }
  };
  return {
    state,
    harness: loadFunctions(["persistSearchLayout"], {
      state,
      enqueueActiveProfileSave: (operation) => operation(),
      assertActiveProfileWithinStorageLimit: () => {},
      saveProfileRecord: write
    })
  };
}

test("search layout remains uncommitted until profile storage succeeds", async () => {
  const pending = deferred();
  const { harness, state } = createHarness(() => pending.promise);
  const candidate = {
    tiles: [{ id: "tile-1", x: 3, y: 2 }],
    searchWidget: {
      enabled: true,
      mode: "search",
      engine: "custom",
      chatbot: "custom",
      customSearchName: "Private Finder",
      customSearchUrl: "https://search.example/?q=%s",
      customChatbotName: "My Assistant",
      customChatbotUrl: "https://assistant.example/?q=%s",
      openInNewTab: true,
      x: 0,
      y: 0
    }
  };

  const save = harness.policy.persistSearchLayout(candidate);
  await Promise.resolve();
  assert.equal(state.searchWidget.engine, "duckduckgo");
  assert.equal(state.tiles[0].x, 0);

  pending.resolve();
  await save;
  assert.equal(state.searchWidget.engine, "custom");
  assert.equal(state.searchWidget.chatbot, "custom");
  assert.equal(state.searchWidget.customSearchName, "Private Finder");
  assert.equal(state.searchWidget.customChatbotUrl, "https://assistant.example/?q=%s");
  assert.equal(state.tiles[0].x, 3);
  assert.equal(state.activeProfile.searchWidget.openInNewTab, true);
});

test("a failed search layout write leaves committed widget state untouched", async () => {
  const failure = new Error("storage unavailable");
  const { harness, state } = createHarness(async () => {
    throw failure;
  });

  await assert.rejects(harness.policy.persistSearchLayout({
    tiles: [],
    searchWidget: { ...state.searchWidget, enabled: false }
  }), failure);

  assert.equal(state.searchWidget.enabled, true);
  assert.equal(state.activeProfile.searchWidget.enabled, true);
  assert.equal(state.tiles.length, 1);
});

test("chat mode remains visually uncommitted until profile storage succeeds", async () => {
  const pending = deferred();
  const { state } = createHarness(() => pending.promise);
  let renders = 0;
  const context = loadFunctions(["persistSearchLayout", "handleSearchModeChange"], {
    state,
    enqueueActiveProfileSave: (operation) => operation(),
    assertActiveProfileWithinStorageLimit: () => {},
    saveProfileRecord: () => pending.promise,
    sanitizeSearchWidget: (widget) => ({ ...widget }),
    gridBounds: () => ({ columns: 12, rows: 6 }),
    renderSearchWidget: () => {
      renders += 1;
    }
  });

  const change = context.policy.handleSearchModeChange("chat");
  await Promise.resolve();
  assert.equal(state.searchWidget.mode, "search");
  assert.equal(state.searchModeSaving, true);

  pending.resolve();
  await change;
  assert.equal(state.searchWidget.mode, "chat");
  assert.equal(state.searchModeSaving, false);
  assert.equal(renders, 2);
});
