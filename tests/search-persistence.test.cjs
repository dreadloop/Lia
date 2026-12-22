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
      x: 3,
      y: 2
    }
  };
  return {
    state,
    harness: loadFunctions(["persistSearchLayout"], {
      state,
      prepareWidgetLayoutRecord: (profile, candidate) => ({ ...profile, tiles: candidate.tiles || profile.tiles, searchWidget: candidate.searchWidget || profile.searchWidget }),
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
    prepareWidgetLayoutRecord: (profile, candidate) => ({ ...profile, tiles: candidate.tiles || profile.tiles, searchWidget: candidate.searchWidget || profile.searchWidget }),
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
  assert.equal(state.searchSelectionSaving, true);

  pending.resolve();
  assert.equal(await change, true);
  assert.equal(state.searchWidget.mode, "chat");
  assert.equal(state.searchSelectionSaving, false);
  assert.equal(renders, 2);
});

test("pointer mode activation focuses the input while keyboard activation does not redirect focus", async () => {
  const focused = [];
  const openedMenus = [];
  const context = loadFunctions(["handleSearchModeClick"], {
    searchSelectionChangeOperation: Promise.resolve(true),
    state: { searchWidget: { mode: "search" } },
    searchProviderMenu: { hidden: true, dataset: {} },
    closeSearchProviderMenu: () => {},
    openSearchProviderMenu: (mode) => openedMenus.push(mode),
    handleSearchModeChange: async (mode) => mode === "chat",
    searchInput: {
      focus: (options) => focused.push(options)
    }
  });

  context.policy.handleSearchModeClick({ detail: 1 }, "chat");
  assert.equal(focused.length, 1);
  assert.equal(focused[0].preventScroll, true);
  assert.equal(await context.searchSelectionChangeOperation, true);

  context.state.searchWidget.mode = "chat";
  context.policy.handleSearchModeClick({ detail: 0 }, "search");
  assert.equal(focused.length, 1);
  assert.equal(await context.searchSelectionChangeOperation, false);

  context.state.searchWidget.mode = "search";
  context.policy.handleSearchModeClick({ detail: 0 }, "search");
  assert.deepEqual(openedMenus, ["search"]);

  context.searchProviderMenu.hidden = false;
  context.searchProviderMenu.dataset.mode = "search";
  context.policy.handleSearchModeClick({ detail: 1 }, "search");
  assert.equal(focused.length, 2);
  assert.equal(focused[1].preventScroll, true);
});

test("provider changes remain visually uncommitted until profile storage succeeds", async () => {
  const pending = deferred();
  const { state } = createHarness(() => pending.promise);
  let renders = 0;
  const context = loadFunctions([
    "persistSearchLayout",
    "searchProviderOptions",
    "handleSearchProviderChange"
  ], {
    state,
    prepareWidgetLayoutRecord: (profile, candidate) => ({ ...profile, tiles: candidate.tiles || profile.tiles, searchWidget: candidate.searchWidget || profile.searchWidget }),
    enqueueActiveProfileSave: (operation) => operation(),
    assertActiveProfileWithinStorageLimit: () => {},
    saveProfileRecord: () => pending.promise,
    SEARCH_ENGINES: [
      { id: "duckduckgo", name: "DuckDuckGo" },
      { id: "brave", name: "Brave Search" }
    ],
    CHATBOTS: [{ id: "chatgpt", name: "ChatGPT" }],
    CUSTOM_PROVIDER_ID: "custom",
    customProviderUrlError: () => "Enter a custom URL.",
    customProviderNameFromUrl: () => "",
    sanitizeSearchWidget: (widget) => ({ ...widget }),
    gridBounds: () => ({ columns: 12, rows: 6 }),
    renderSearchWidget: () => {
      renders += 1;
    }
  });

  const change = context.policy.handleSearchProviderChange("search", "brave");
  await Promise.resolve();
  assert.equal(state.searchWidget.engine, "duckduckgo");
  assert.equal(state.searchSelectionSaving, true);

  pending.resolve();
  assert.equal(await change, true);
  assert.equal(state.searchWidget.engine, "brave");
  assert.equal(state.activeProfile.searchWidget.engine, "brave");
  assert.equal(state.searchSelectionSaving, false);
  assert.equal(renders, 2);
});

test("invalid or wrong-mode quick-provider selections are ignored", async () => {
  const { state } = createHarness(async () => {
    throw new Error("Unexpected storage write");
  });
  const context = loadFunctions(["searchProviderOptions", "handleSearchProviderChange"], {
    state,
    SEARCH_ENGINES: [{ id: "duckduckgo", name: "DuckDuckGo" }],
    CHATBOTS: [{ id: "chatgpt", name: "ChatGPT" }],
    CUSTOM_PROVIDER_ID: "custom",
    customProviderUrlError: () => "Enter a custom URL.",
    customProviderNameFromUrl: () => ""
  });

  assert.equal(await context.policy.handleSearchProviderChange("chat", "chatgpt"), false);
  assert.equal(await context.policy.handleSearchProviderChange("search", "unknown"), false);
  assert.equal(state.searchWidget.engine, "duckduckgo");
});

test("a failed quick-provider write leaves the committed provider untouched", async () => {
  const failure = new Error("storage unavailable");
  const { state } = createHarness(async () => {
    throw failure;
  });
  let renders = 0;
  const context = loadFunctions([
    "persistSearchLayout",
    "searchProviderOptions",
    "handleSearchProviderChange"
  ], {
    state,
    prepareWidgetLayoutRecord: (profile, candidate) => ({ ...profile, tiles: candidate.tiles || profile.tiles, searchWidget: candidate.searchWidget || profile.searchWidget }),
    enqueueActiveProfileSave: (operation) => operation(),
    assertActiveProfileWithinStorageLimit: () => {},
    saveProfileRecord: async () => {
      throw failure;
    },
    SEARCH_ENGINES: [
      { id: "duckduckgo", name: "DuckDuckGo" },
      { id: "brave", name: "Brave Search" }
    ],
    CHATBOTS: [{ id: "chatgpt", name: "ChatGPT" }],
    CUSTOM_PROVIDER_ID: "custom",
    customProviderUrlError: () => "Enter a custom URL.",
    customProviderNameFromUrl: () => "",
    sanitizeSearchWidget: (widget) => ({ ...widget }),
    gridBounds: () => ({ columns: 12, rows: 6 }),
    renderSearchWidget: () => {
      renders += 1;
    }
  });

  await assert.rejects(
    context.policy.handleSearchProviderChange("search", "brave"),
    failure
  );
  assert.equal(state.searchWidget.engine, "duckduckgo");
  assert.equal(state.activeProfile.searchWidget.engine, "duckduckgo");
  assert.equal(state.searchSelectionSaving, false);
  assert.equal(renders, 2);
});

test("submission waits for an in-flight mode change before navigating the current tab", async () => {
  const pending = deferred();
  const state = {
    searchSelectionSaving: true,
    searchWidget: {
      mode: "search",
      openInNewTab: true
    }
  };
  const destinations = [];
  const assigned = [];
  const context = loadFunctions(["handleSearchSubmit", "searchSubmissionAllowed"], {
    state,
    searchSelectionChangeOperation: pending.promise,
    searchInput: { value: "Keep typing" },
    searchSubmissionNeedsOnlineFeatures: () => true,
    connectedFeaturesEnabled: () => true,
    searchWidgetSubmission: (widget, query) => {
      destinations.push({ mode: widget.mode, query });
      return { kind: "url", url: `https://example.com/${widget.mode}` };
    },
    window: {
      location: {
        assign: (destination) => assigned.push(destination)
      }
    }
  });

  const submission = context.policy.handleSearchSubmit({
    preventDefault: () => {}
  });
  await Promise.resolve();
  assert.equal(destinations.length, 0);

  state.searchWidget.mode = "chat";
  state.searchSelectionSaving = false;
  pending.resolve(true);
  await submission;

  assert.deepEqual(destinations, [{ mode: "chat", query: "Keep typing" }]);
  assert.deepEqual(assigned, ["https://example.com/chat"]);
  assert.equal(context.searchInput.value, "Keep typing");
});

test("submission is cancelled when an in-flight mode change fails or does not commit", async () => {
  for (const outcome of ["uncommitted", "failed"]) {
    const pending = deferred();
    let destinationBuilt = false;
    const context = loadFunctions(["handleSearchSubmit", "searchSubmissionAllowed"], {
      state: {
        searchSelectionSaving: true,
        searchWidget: {
          mode: "search"
        }
      },
      searchSelectionChangeOperation: pending.promise,
      searchInput: { value: "Do not submit" },
      searchSubmissionNeedsOnlineFeatures: () => true,
      searchWidgetSubmission: () => {
        destinationBuilt = true;
        return { kind: "url", url: "https://example.com/search" };
      },
      window: {
        location: {
          assign: () => {
            throw new Error("A failed mode change must not navigate");
          }
        }
      }
    });

    const submission = context.policy.handleSearchSubmit({
      preventDefault: () => {}
    });
    if (outcome === "failed") pending.reject(new Error("storage unavailable"));
    else pending.resolve(false);
    await submission;

    assert.equal(destinationBuilt, false);
  }
});
