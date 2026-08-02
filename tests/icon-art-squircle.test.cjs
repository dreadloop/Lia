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

test("the live grid icon container has no squircle backdrop or drop shadow", () => {
  const body = ruleBody(".icon-art {");

  assert.doesNotMatch(body, /background-color:\s*var\(--panel\)/);
  assert.doesNotMatch(body, /box-shadow/);
});

test("the editor icon preview has no squircle backdrop or drop shadow", () => {
  const body = ruleBody(".dialog-icon-preview {");

  assert.doesNotMatch(body, /background-color:\s*var\(--panel-soft\)/);
  assert.doesNotMatch(body, /box-shadow/);
});

test("transparent icon containers do not declare an opaque panel fill in either palette", () => {
  assert.doesNotMatch(
    stylesSource,
    /\.icon-art\s*\{[^}]*background-color:\s*var\(--panel\)/
  );
  assert.doesNotMatch(
    stylesSource,
    /\.dialog-icon-preview\s*\{[^}]*background-color:\s*var\(--panel-soft\)/
  );
});