const test = require("node:test");
const assert = require("node:assert/strict");
const {
  SEARCH_ENGINES,
  createDefaultSearchWidget,
  normalizeSearchLayout,
  prepareSearchDrop,
  profileLayoutHasSpace,
  relocateTilesOutOfSearch,
  sanitizeSearchWidget,
  searchUrl
} = require("../search-policy.js");

const bounds = { columns: 12, rows: 6 };

function tile(id, x, y) {
  return { id, x, y };
}

test("new search widgets default on, centered, and use DuckDuckGo", () => {
  assert.deepEqual(createDefaultSearchWidget(bounds), {
    enabled: true,
    engine: "duckduckgo",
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

test("invalid search settings recover to bounded defaults", () => {
  assert.deepEqual(sanitizeSearchWidget({
    enabled: "yes",
    engine: "unknown",
    openInNewTab: 1,
    x: 99,
    y: -4
  }, bounds), {
    enabled: true,
    engine: "duckduckgo",
    openInNewTab: false,
    x: 7,
    y: 0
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
