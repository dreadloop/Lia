const test = require("node:test");
const assert = require("node:assert/strict");

const { extractFunction, loadFunctions } = require("./app-source-helper.cjs");

test("tile child refs are reused for each node and remain distinct across nodes", () => {
  const tileChildRefs = new WeakMap();
  const { policy } = loadFunctions(["tileChild"], { tileChildRefs });
  let lookups = 0;
  const element = { querySelector: () => { lookups++; return {}; } };
  const other = { querySelector: () => { lookups++; return {}; } };
  const first = policy.tileChild(element, ".tile-link");
  assert.equal(policy.tileChild(element, ".tile-link"), first);
  assert.notEqual(policy.tileChild(other, ".tile-link"), first);
  assert.equal(lookups, 2);
});

test("renderTile reuses child nodes and the decoded icon when only title or position changes", () => {
  const children = new Map();
  const lookups = new Map();
  const positions = [];
  let iconApplications = 0;
  const fallbackIdentities = [];
  const shortcutList = {};
  const element = {
    parentElement: shortcutList,
    querySelector: selector => {
      lookups.set(selector, (lookups.get(selector) || 0) + 1);
      if (!children.has(selector)) children.set(selector, { setAttribute() {} });
      return children.get(selector);
    }
  };
  const renderedTileStates = new Map();
  const { policy } = loadFunctions(["renderTile", "tileChild"], {
    tileElements: new Map([["tile", element]]), renderedTileStates, shortcutList,
    tileChildRefs: new WeakMap(), normalizeUrl: value => value,
    gridMetrics: () => ({ cell: 100, gap: 8 }),
    positionTilePixels: (_element, x, y) => positions.push([x, y]),
    applyIconToElement: () => { iconApplications++; },
    setFallbackIconIdentity: (_icon, title, url) => fallbackIdentities.push([title, url]),
    syncNewShortcutMark() {}
  });
  const tile = { id: "tile", url: "https://example.test", title: "First title", image: "blob:icon", x: 0, y: 0 };
  assert.equal(policy.renderTile(tile), element);
  assert.equal(policy.renderTile({ ...tile, title: "New title" }), element);
  assert.equal(policy.renderTile({ ...tile, title: "New title", x: 2, y: 1 }), element);
  assert.equal(children.get(".tile-title").textContent, "New title");
  assert.equal(children.get(".tile-link").href, tile.url);
  for (const selector of [".tile-link", ".tile-title", ".icon-art"]) assert.equal(lookups.get(selector), 1);
  assert.equal(iconApplications, 1);
  // A rename refreshes the fallback monogram's identity without reapplying the icon.
  assert.deepEqual(fallbackIdentities, [["First title", tile.url], ["New title", tile.url]]);
  assert.deepEqual(positions, [[0, 0], [216, 108]]);
});

test("updateGridLayout reuses a single compact-layout media query", () => {
  const source = extractFunction("updateGridLayout");

  assert.match(
    source,
    /state\.compactLayoutQuery\s*\|\|\s*\(state\.compactLayoutQuery = matchMedia\("\(max-width: 760px\)"\)\)/
  );
  assert.match(source, /compactQuery\.matches/);
  assert.doesNotMatch(source, /const compact = matchMedia\(/);
});

test("syncSettingsToUI caches its settings element lookups", () => {
  const source = extractFunction("syncSettingsToUI");

  assert.doesNotMatch(source, /document\.getElementById/);
  assert.match(source, /settingsElement\("/);
});

test("label-control disabled styling stays synchronized across settings refreshes", () => {
  const helper = extractFunction("syncLabelSettingsDisabled");
  const syncSource = extractFunction("syncSettingsToUI");

  assert.match(helper, /labelSizeLabel\.classList\.toggle\("disabled", disabled\)/);
  assert.match(helper, /labelColorModeLabel\.classList\.toggle\("disabled", disabled\)/);
  assert.match(syncSource, /syncLabelSettingsDisabled\(state\.settings\.showLabels\)/);
});

test("updateTilePosition only touches pixel position and never inspects tile content", () => {
  const previous = { title: "Keep title", image: "blob:icon", pixelX: 0, pixelY: 0 };
  const renderedTileStates = new Map([["tile", previous]]);
  const positions = [];
  const { policy } = loadFunctions(["updateTilePosition"], {
    renderedTileStates, gridMetrics: () => ({ cell: 100, gap: 8 }),
    positionTilePixels: (_element, x, y) => positions.push([x, y])
  });
  const tile = { id: "tile", x: 2, y: 3 };
  for (const name of ["title", "url", "image"]) {
    Object.defineProperty(tile, name, { get() { throw new Error(`Unexpected ${name} read`); } });
  }
  policy.updateTilePosition(tile, {});
  policy.updateTilePosition(tile, {});
  assert.equal(renderedTileStates.get("tile"), previous);
  assert.deepEqual(previous, { title: "Keep title", image: "blob:icon", pixelX: 216, pixelY: 324 });
  assert.deepEqual(positions, [[216, 324]]);
});
