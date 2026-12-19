const test = require("node:test");
const assert = require("node:assert/strict");
const {
  CHATBOTS,
  CUSTOM_PROVIDER_ID,
  SEARCH_ENGINES,
  chatUrl,
  chatbotProvider,
  createDefaultSearchWidget,
  customProviderNameFromUrl,
  customProviderUrlError,
  normalizeSearchLayout,
  prepareSearchDrop,
  profileLayoutHasSpace,
  relocateTilesOutOfSearch,
  sanitizeSearchWidget,
  searchProvider,
  searchSubmissionNeedsOnlineFeatures,
  searchUrl,
  searchWidgetSubmission,
  searchWidgetUrl,
  usesBrowserSearch
} = require("../search-policy.js");
const { MAX_URL_LENGTH } = require("../url-policy.js");

const bounds = { columns: 12, rows: 6 };

function tile(id, x, y) {
  return { id, x, y };
}

test("new search widgets default on, centered, and use web search defaults", () => {
  assert.deepEqual(createDefaultSearchWidget(bounds), {
    enabled: true,
    mode: "search",
    engine: "browser",
    chatbot: "chatgpt",
    customSearchName: "",
    customSearchUrl: "",
    customChatbotName: "",
    customChatbotUrl: "",
    x: 3,
    y: 2,
    width: 5
  });
});

test("search engines retain the requested order and build encoded URLs", () => {
  assert.deepEqual(
    SEARCH_ENGINES.map((engine) => engine.id),
    ["browser", "duckduckgo", "google", "brave", "bing", "startpage", "kagi", "yandex"]
  );
  assert.equal(
    searchUrl("brave", "Lia search & widgets"),
    "https://search.brave.com/search?q=Lia%20search%20%26%20widgets"
  );
});

test("chatbots retain the requested order and build encoded URLs", () => {
  assert.deepEqual(
    CHATBOTS.map((provider) => provider.id),
    ["chatgpt", "claude", "grok", "perplexity"]
  );
  assert.equal(
    chatUrl("claude", "Review Lia & suggest changes"),
    "https://claude.ai/new?q=Review%20Lia%20%26%20suggest%20changes"
  );
  assert.equal(
    chatUrl("grok", "  "),
    ""
  );
});

test("widget URLs use the selected mode and safe provider fallbacks", () => {
  assert.equal(
    searchWidgetUrl({ mode: "chat", chatbot: "perplexity" }, "Lia widgets"),
    "https://www.perplexity.ai/search?q=Lia%20widgets"
  );
  assert.equal(
    searchWidgetUrl({ mode: "chat", chatbot: "unknown" }, "Lia widgets"),
    "https://chatgpt.com/?q=Lia%20widgets"
  );
  assert.equal(
    searchWidgetUrl({ mode: "search", engine: "brave" }, "Lia widgets"),
    "https://search.brave.com/search?q=Lia%20widgets"
  );
});

test("custom provider templates require one HTTPS query placeholder without credentials", () => {
  assert.equal(customProviderUrlError("https://search.example.com/?q=%s"), "");
  assert.equal(
    customProviderUrlError("http://search.example.com/?q=%s"),
    "Enter a valid HTTPS URL."
  );
  assert.equal(
    customProviderUrlError("https://search.example.com/"),
    "Include exactly one %s placeholder for your query or prompt."
  );
  assert.equal(
    customProviderUrlError("https://search.example.com/?q=%s&again=%s"),
    "Include exactly one %s placeholder for your query or prompt."
  );
  assert.equal(
    customProviderUrlError("https://user:secret@search.example.com/?q=%s"),
    "Custom URLs cannot include a username or password."
  );
  for (const template of [
    "https://search.example.com/?q=%%s",
    "https://search.example.com/?q=%s&legacy={query}",
    "https://search.example.com/?q=%s&literal=%GG"
  ]) {
    assert.equal(customProviderUrlError(template), "Use %s once for your query or prompt. Use valid percent-encoding for other URL characters.");
  }
  assert.equal(
    customProviderUrlError("https://%s.search.example.com/"),
    "Place %s after the URL's hostname."
  );
  const base = "https://search.example.com/?q=%s&x=";
  assert.equal(customProviderUrlError(`${base}${"a".repeat(MAX_URL_LENGTH - base.length)}`), "");
  assert.equal(
    customProviderUrlError(`${base}${"a".repeat(MAX_URL_LENGTH + 1 - base.length)}`),
    "Custom URLs must be 8,192 characters or fewer."
  );
});

test("custom provider names default to the registrable hostname label", () => {
  assert.equal(
    customProviderNameFromUrl("https://search.private-finder.com/?q=%s"),
    "Private Finder"
  );
  assert.equal(
    customProviderNameFromUrl("https://search.private-finder.co.uk/?q=%s"),
    "Private Finder"
  );
});

test("custom search and chatbot providers are sanitized and encode submitted text", () => {
  const widget = sanitizeSearchWidget({
    enabled: true,
    mode: "search",
    engine: CUSTOM_PROVIDER_ID,
    chatbot: CUSTOM_PROVIDER_ID,
    customSearchName: "",
    customSearchUrl: " https://search.private-finder.com/?q=%s ",
    customChatbotName: "  My   Assistant  ",
    customChatbotUrl: "https://assistant.example/chat/%s",
    x: 1,
    y: 2
  }, bounds);

  assert.equal(widget.customSearchName, "Private Finder");
  assert.equal(widget.customSearchUrl, "https://search.private-finder.com/?q=%s");
  assert.equal(widget.customChatbotName, "My Assistant");
  assert.equal(searchProvider(widget).name, "Private Finder");
  assert.equal(chatbotProvider(widget).name, "My Assistant");
  assert.equal(
    searchWidgetUrl(widget, "Lia & custom"),
    "https://search.private-finder.com/?q=Lia%20%26%20custom"
  );
  assert.equal(
    searchWidgetUrl({ ...widget, mode: "chat" }, "Lia & custom"),
    "https://assistant.example/chat/Lia%20%26%20custom"
  );
});

test("invalid search settings recover to bounded defaults", () => {
  assert.deepEqual(sanitizeSearchWidget({
    enabled: "yes",
    mode: "unknown",
    engine: "unknown",
    chatbot: "unknown",
    x: 99,
    y: -4
  }, bounds), {
    enabled: true,
    mode: "search",
    engine: "browser",
    chatbot: "chatgpt",
    customSearchName: "",
    customSearchUrl: "",
    customChatbotName: "",
    customChatbotUrl: "",
    x: 7,
    y: 0,
    width: 5
  });
});

test("unsafe custom provider records are cleared and cannot remain selected", () => {
  const widget = sanitizeSearchWidget({
    engine: CUSTOM_PROVIDER_ID,
    chatbot: CUSTOM_PROVIDER_ID,
    customSearchName: "Unsafe Search",
    customSearchUrl: "javascript:alert(1)?q=%s",
    customChatbotName: "Unsafe Chat",
    customChatbotUrl: "https://user:secret@example.com/?q=%s"
  }, bounds);

  assert.equal(widget.engine, "browser");
  assert.equal(widget.chatbot, "chatgpt");
  assert.equal(widget.customSearchName, "");
  assert.equal(widget.customSearchUrl, "");
  assert.equal(widget.customChatbotName, "");
  assert.equal(widget.customChatbotUrl, "");
});

test("legacy widgets gain chat defaults and discard the removed opening preference", () => {
  assert.deepEqual(sanitizeSearchWidget({
    enabled: false,
    engine: "kagi",
    openInNewTab: true,
    x: 2,
    y: 1
  }, bounds), {
    width: 5,
    enabled: false,
    mode: "search",
    engine: "kagi",
    chatbot: "chatgpt",
    customSearchName: "",
    customSearchUrl: "",
    customChatbotName: "",
    customChatbotUrl: "",
    x: 2,
    y: 1
  });
});

test("enabling search relocates only colliding shortcuts", () => {
  const widget = createDefaultSearchWidget(bounds);
  const result = relocateTilesOutOfSearch([
    tile("stationary", 0, 0),
    tile("left", 3, 2),
    tile("right", 7, 2)
  ], widget, bounds);

  assert.deepEqual(result.tiles, [
    tile("stationary", 0, 0),
    tile("left", 1, 0),
    tile("right", 2, 0)
  ]);
});

test("a widget is disabled rather than dropping shortcuts when the profile is full", () => {
  const smallBounds = { columns: 5, rows: 1 };
  const tiles = [tile("only", 0, 0)];
  const result = normalizeSearchLayout(
    tiles,
    createDefaultSearchWidget(smallBounds),
    smallBounds
  );

  assert.equal(result.searchWidget.enabled, false);
  assert.deepEqual(result.tiles, tiles);
  assert.equal(profileLayoutHasSpace(tiles, result.searchWidget, smallBounds), true);
});

test("a non-overlapping search drop moves destination shortcuts into the old footprint", () => {
  const widget = { ...createDefaultSearchWidget(bounds), x: 0, y: 1 };
  const result = prepareSearchDrop([
    tile("a", 6, 3),
    tile("b", 8, 3),
    tile("stationary", 11, 5)
  ], widget, { x: 5, y: 3 }, bounds);

  assert.deepEqual(result.searchWidget, { ...widget, x: 5, y: 3 });
  assert.deepEqual(result.tiles, [
    tile("a", 0, 1),
    tile("b", 1, 1),
    tile("stationary", 11, 5)
  ]);
});

test("an overlapping search drop maps newly covered shortcuts to newly vacated cells", () => {
  const widget = { ...createDefaultSearchWidget(bounds), x: 2, y: 2 };
  const result = prepareSearchDrop([
    tile("newly-covered", 7, 2),
    tile("stationary", 10, 2)
  ], widget, { x: 3, y: 2 }, bounds);

  assert.deepEqual(result.tiles, [
    tile("newly-covered", 2, 2),
    tile("stationary", 10, 2)
  ]);
});

test("search drops outside the grid are rejected", () => {
  const widget = createDefaultSearchWidget(bounds);
  assert.equal(prepareSearchDrop([], widget, { x: 8, y: 2 }, bounds), null);
  assert.equal(prepareSearchDrop([], widget, { x: 3, y: 6 }, bounds), null);
});

test("search drops reject every cell in a rectangular peer footprint", () => {
  const widget = { ...createDefaultSearchWidget(bounds), x: 0, y: 0 };
  const peerCells = new Set(["6:2", "7:2", "8:2", "6:3"]);
  assert.equal(prepareSearchDrop([], widget, peerCells, { x: 2, y: 2 }, bounds), null);
  assert.ok(prepareSearchDrop([], widget, peerCells, { x: 2, y: 4 }, bounds));
});

test("boolean search coordinates fall back while numeric strings remain supported", () => {
  const defaults = createDefaultSearchWidget(bounds);
  for (const value of [true, false]) {
    const widget = sanitizeSearchWidget({ x: value, y: value }, bounds);
    assert.equal(widget.x, defaults.x);
    assert.equal(widget.y, defaults.y);
  }
  const widget = sanitizeSearchWidget({ x: "2", y: "3" }, bounds);
  assert.equal(widget.x, 2);
  assert.equal(widget.y, 3);
});

test("search relocation excludes peers even in an invalid starting layout", () => {
  const widget = { ...createDefaultSearchWidget(bounds), enabled: true, x: 0, y: 0 };
  const tiles = [{ id: "covered", x: 0, y: 1 }];
  const moved = prepareSearchDrop(tiles, widget, new Set(["0:0"]), { x: 0, y: 1 }, bounds);
  assert.equal(moved.tiles[0].x, 1);
  assert.equal(moved.tiles[0].y, 0);
  assert.equal(prepareSearchDrop(tiles, widget,
    new Set(["0:0", "1:0", "2:0", "3:0", "4:0"]), { x: 0, y: 1 }, bounds), null);
  assert.deepEqual(tiles, [{ id: "covered", x: 0, y: 1 }]);
});

function screenOrder(tiles) {
  return [...tiles].sort((left, right) => left.y - right.y || left.x - right.x)
    .map((item) => `${item.id}@${item.x},${item.y}`);
}

test("a search drop keeps covered shortcuts in on-screen order whatever the array order", () => {
  const dropBounds = { columns: 8, rows: 4 };
  const widget = { ...createDefaultSearchWidget(dropBounds), x: 0, y: 0 };
  const row = [tile("A", 0, 1), tile("B", 1, 1), tile("C", 2, 1), tile("D", 3, 1), tile("E", 4, 1)];
  const shuffles = [
    ["E", "B", "D", "A", "C"],
    ["C", "A", "E", "D", "B"],
    ["A", "B", "C", "D", "E"]
  ];
  for (const order of shuffles) {
    const tiles = order.map((id) => row.find((item) => item.id === id));
    const result = prepareSearchDrop(tiles, widget, new Set(), { x: 0, y: 1 }, dropBounds);
    assert.deepEqual(
      screenOrder(result.tiles),
      ["A@0,0", "B@1,0", "C@2,0", "D@3,0", "E@4,0"],
      order.join("")
    );
    assert.deepEqual(result.changedTiles.map((item) => item.id).sort(), ["A", "B", "C", "D", "E"]);
  }
});

test("enabling search keeps relocated shortcuts in on-screen order whatever the array order", () => {
  const layoutBounds = { columns: 8, rows: 4 };
  const widget = { ...createDefaultSearchWidget(layoutBounds), x: 0, y: 0 };
  const tiles = [tile("E", 4, 0), tile("B", 1, 0), tile("D", 3, 0), tile("A", 0, 0), tile("C", 2, 0)];
  const result = relocateTilesOutOfSearch(tiles, widget, layoutBounds);
  assert.deepEqual(
    screenOrder(result.tiles),
    ["A@5,0", "B@6,0", "C@7,0", "D@0,1", "E@1,1"]
  );
});

test("Browser default hands trimmed text to the browser and needs no online features", () => {
  const widget = createDefaultSearchWidget(bounds);
  assert.equal(usesBrowserSearch(widget), true);
  assert.equal(searchSubmissionNeedsOnlineFeatures(widget), false);
  assert.equal(searchWidgetUrl(widget, "Lia widgets"), "");
  assert.deepEqual(searchWidgetSubmission(widget, "  Lia widgets "), {
    kind: "browser", text: "Lia widgets"
  });
  assert.equal(searchWidgetSubmission(widget, "   "), null);
});

test("chat and Lia-built search URLs still need online features", () => {
  for (const widget of [
    { mode: "chat", engine: "browser", chatbot: "claude" },
    { mode: "search", engine: "kagi" },
    sanitizeSearchWidget({
      engine: CUSTOM_PROVIDER_ID,
      customSearchUrl: "https://search.example.com/?q=%s"
    }, bounds)
  ]) {
    assert.equal(usesBrowserSearch(widget), false);
    assert.equal(searchSubmissionNeedsOnlineFeatures(widget), true);
    assert.equal(searchWidgetSubmission(widget, "Lia").kind, "url");
  }
  assert.deepEqual(searchWidgetSubmission({ mode: "search", engine: "kagi" }, "Lia"), {
    kind: "url", url: "https://kagi.com/search?q=Lia"
  });
});

test("saved engines survive the new default", () => {
  for (const engine of ["duckduckgo", "google", "kagi"]) {
    assert.equal(sanitizeSearchWidget({ engine }, bounds).engine, engine);
  }
});
