const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

function extractFunction(name) {
  const start = appSource.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Expected app.js to define ${name}`);
  const parametersStart = appSource.indexOf("(", start);
  let parameterDepth = 0;
  let bodyStart = -1;
  for (let index = parametersStart; index < appSource.length; index += 1) {
    if (appSource[index] === "(") parameterDepth += 1;
    if (appSource[index] === ")") {
      parameterDepth -= 1;
      if (parameterDepth === 0) {
        bodyStart = appSource.indexOf("{", index + 1);
        break;
      }
    }
  }
  assert.notEqual(bodyStart, -1, `Could not find the body of ${name}`);
  let depth = 0;
  for (let index = bodyStart; index < appSource.length; index += 1) {
    if (appSource[index] === "{") depth += 1;
    if (appSource[index] === "}") depth -= 1;
    if (depth === 0) return appSource.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name}`);
}

test("tile child refs are cached in a WeakMap keyed by the tile node", () => {
  assert.match(appSource, /const tileChildRefs = new WeakMap\(\);/);
  const helper = extractFunction("tileChild");

  assert.match(helper, /tileChildRefs\.get\(element\)/);
  assert.match(helper, /tileChildRefs\.set\(element/);
});

test("renderTile resolves child elements through the WeakMap cache", () => {
  const source = extractFunction("renderTile");

  assert.match(source, /tileChild\(element, "\.tile-link"\)/);
  assert.match(source, /tileChild\(element, "\.tile-title"\)/);
  assert.match(source, /tileChild\(element, "\.icon-art"\)/);
  assert.doesNotMatch(source, /querySelector\(/);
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
  const source = extractFunction("updateTilePosition");

  assert.match(source, /gridMetrics\(\)/);
  assert.match(source, /renderedTileStates\.get\(tile\.id\)/);
  assert.match(source, /positionTilePixels\(/);
  assert.match(source, /previous\.pixelX = pixelX/);
  assert.match(source, /previous\.pixelY = pixelY/);
  // Should not mutate the state map entry — only its cached pixel fields.
  assert.doesNotMatch(source, /renderedTileStates\.set\(/);
  // Must not inspect or change title, url, or image content.
  assert.doesNotMatch(source, /\.title/);
  assert.doesNotMatch(source, /\.url/);
  assert.doesNotMatch(source, /applyIconToElement|applyFallbackIcon|clearRemoteIconUrl/);
});
