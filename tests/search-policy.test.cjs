const test = require("node:test");
const assert = require("node:assert/strict");
const {
  CHATBOTS,
  SEARCH_ENGINES,
  chatUrl,
  createDefaultSearchWidget,
  normalizeSearchLayout,
  prepareSearchDrop,
  profileLayoutHasSpace,
  relocateTilesOutOfSearch,
  sanitizeSearchWidget,
  searchUrl,
  searchWidgetUrl
} = require("../search-policy.js");

const bounds = { columns: 12, rows: 6 };

function tile(id, x, y) {
  return { id, x, y };
}

test("new search widgets default on, centered, and use web search defaults", () => {
  assert.deepEqual(createDefaultSearchWidget(bounds), {
    enabled: true,
    mode: "search",
    engine: "duckduckgo",
    chatbot: "chatgpt",
    openInNewTab: false,
    x: 3,
    y: 2
  });
});

test("search engines retain the requested order and build encoded URLs", () => {
  assert.deepEqual(
    SEARCH_ENGINES.map((engine) => engine.id),
    ["duckduckgo", "google", "brave", "bing", "startpage", "kagi", "yandex"]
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
  assert.deepEqual(
    CHATBOTS.filter((provider) => provider.requiresLogin).map((provider) => provider.id),
    ["claude", "grok"]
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

test("invalid search settings recover to bounded defaults", () => {
  assert.deepEqual(sanitizeSearchWidget({
    enabled: "yes",
    mode: "unknown",
    engine: "unknown",
    chatbot: "unknown",
    openInNewTab: 1,
    x: 99,
    y: -4
  }, bounds), {
    enabled: true,
    mode: "search",
    engine: "duckduckgo",
    chatbot: "chatgpt",
    openInNewTab: false,
    x: 7,
    y: 0
  });
});

test("legacy widgets gain chat defaults without losing search preferences", () => {
  assert.deepEqual(sanitizeSearchWidget({
    enabled: false,
    engine: "kagi",
    openInNewTab: true,
    x: 2,
    y: 1
  }, bounds), {
    enabled: false,
    mode: "search",
    engine: "kagi",
    chatbot: "chatgpt",
    openInNewTab: true,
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
