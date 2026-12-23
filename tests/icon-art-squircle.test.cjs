const test = require("node:test");
const assert = require("node:assert/strict");
const { readSource } = require("./app-source-helper.cjs");

// Every top-level rule for the selector, alone or grouped with others.
function ruleBodies(selector) {
  const bodies = [...readSource("styles.css").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors]) => selectors.replace(/\/\*[\s\S]*?\*\//g, "").split(",").some((name) => name.trim() === selector))
    .map(([, , body]) => body);
  assert.ok(bodies.length, `${selector} rule not found`);
  return bodies;
}

for (const [name, selector] of [["live grid icon container", ".icon-art"], ["editor icon preview", ".dialog-icon-preview"]]) {
  test(`the ${name} has no squircle backdrop or drop shadow`, () => {
    for (const body of ruleBodies(selector)) {
      assert.doesNotMatch(body, /background-color:\s*var\(--panel(?:-soft)?\)/);
      assert.doesNotMatch(body, /box-shadow/);
    }
  });
}
