const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

function ruleBody(selector) {
  const start = stylesSource.indexOf(selector);
  assert.ok(start !== -1, `${selector} rule not found`);
  const braceOpen = stylesSource.indexOf("{", start);
  const braceClose = stylesSource.indexOf("}", braceOpen);
  return stylesSource.slice(braceOpen, braceClose);
}

test("the tile contain property must not clip overflow so the edit button remains accessible", () => {
  const body = ruleBody(".tile {");

  assert.match(body, /contain:\s*layout\s+style/,
    "Tile must use contain: layout style for scoped repaint isolation");
  assert.doesNotMatch(body, /\bcontain:\s*[^;]*\bpaint\b[^;]*;/,
    "contain: paint clips overflow and hides the absolutely positioned edit button");
  assert.doesNotMatch(body, /\bcontain:\s*[^;]*\bsize\b[^;]*;/,
    "contain: size would prevent the tile from sizing based on its children");
  assert.doesNotMatch(body, /\bcontain:\s*[^;]*\bstrict\b[^;]*;/,
    "contain: strict includes paint which would clip the edit button");
});

test("the tile does not use overflow:hidden which would also clip the edit button", () => {
  const body = ruleBody(".tile {");

  assert.doesNotMatch(body, /overflow:\s*hidden/,
    "overflow:hidden clips the edit button positioned outside the tile bounds");
  assert.doesNotMatch(body, /overflow:\s*clip/,
    "overflow:clip clips the edit button positioned outside the tile bounds");
});
