const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

function ruleBody(selector) {
  const start = stylesSource.indexOf(selector);
  assert.notEqual(start, -1, `expected ${selector}`);
  const open = stylesSource.indexOf("{", start);
  const close = stylesSource.indexOf("}", open);
  return stylesSource.slice(open + 1, close);
}

test("drop preview defines theme-independent contrast tokens", () => {
  const root = ruleBody(":root {");

  assert.match(root, /--drop-preview-veil:\s*rgba\(/);
  assert.match(root, /--drop-preview-grid-light:\s*rgba\(/);
  assert.match(root, /--drop-preview-grid-dark:\s*rgba\(/);
  assert.match(root, /--drop-preview-edge-light:\s*rgba\(/);
  assert.match(root, /--drop-preview-edge-dark:\s*rgba\(/);
  assert.match(root, /--drop-preview-invalid-edge:\s*#b51b1d;/);
});

test("revealed grid quiets imagery and draws dual-tone lines and boundary", () => {
  const grid = ruleBody(".grid::before {");

  assert.match(grid, /background-color:\s*var\(--drop-preview-veil\);/);
  assert.match(grid, /var\(--drop-preview-grid-light\)/);
  assert.match(grid, /var\(--drop-preview-grid-dark\)/);
  assert.match(grid, /inset 0 0 0 1px var\(--drop-preview-edge-light\)/);
  assert.match(grid, /inset 0 0 0 2px var\(--drop-preview-edge-dark\)/);
});

test("valid and invalid targets use their own border colors without contrast rings", () => {
  const target = ruleBody(".grid::after {\n  top:");
  const invalid = ruleBody(".grid.is-drop-previewing.has-invalid-drop-target::after {");

  for (const body of [target, invalid]) {
    assert.doesNotMatch(body, /var\(--drop-preview-edge-light\)/);
    assert.doesNotMatch(body, /var\(--drop-preview-edge-dark\)/);
  }
  assert.match(target, /#2f6fed/);
  assert.doesNotMatch(target, /var\(--accent\)/);
  assert.doesNotMatch(target, /border-color\s+\d+ms/);
  assert.match(invalid, /border-color:\s*var\(--drop-preview-invalid-edge\)/);
});

test("outside-grid feedback uses the same boundary color as an invalid target", () => {
  const outside = ruleBody(".grid.is-drop-outside::before {");

  assert.match(outside, /inset 0 0 0 2px var\(--drop-preview-invalid-edge\)/);
  assert.doesNotMatch(outside, /var\(--drop-preview-edge-light\)/);
});
