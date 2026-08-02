const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

function darkRootBlock() {
  const mediaStart = stylesSource.indexOf("@media (prefers-color-scheme: dark)");
  return stylesSource.slice(mediaStart, stylesSource.indexOf("\n}\n", mediaStart) + 3);
}

// Returns the brace-balanced body of the first CSS rule whose selector starts
// at or after `start` within `source`.
function extractBraceBody(source, start) {
  const open = source.indexOf("{", start);
  if (open === -1) throw new Error("rule body not found");
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  throw new Error("rule body is unterminated");
}

// Collects the `--*` custom property declarations in a rule body and maps them
// name -> value (ignoring structural declarations like `color-scheme`).
function customProps(body) {
  const props = new Map();
  for (const declaration of body.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon === -1) continue;
    const name = declaration.slice(0, colon).trim();
    const value = declaration.slice(colon + 1).trim();
    if (name.startsWith("--")) props.set(name, value);
  }
  return props;
}

function darkCustomProps() {
  const mediaStart = stylesSource.indexOf("@media (prefers-color-scheme: dark)");
  if (mediaStart === -1) return new Map();
  const mediaBlock = stylesSource.slice(
    mediaStart,
    stylesSource.indexOf("\n}\n", mediaStart) + 3
  );
  const innerSelector = mediaBlock.indexOf(":root:not([data-theme=" + '"light"' + "])");
  return customProps(extractBraceBody(mediaBlock, innerSelector));
}

function darkOverrideProps() {
  const overrideSelector = stylesSource.indexOf(
    ":root[data-theme=" + '"dark"' + "]"
  );
  return customProps(extractBraceBody(stylesSource, overrideSelector));
}

test("dark mode uses a layered graphite palette instead of translucent black", () => {
  const root = darkRootBlock();

  assert.match(root, /--bg:\s*#171a20;/);
  assert.match(root, /--panel:\s*#232831;/);
  assert.match(root, /--panel-soft:\s*#2b313c;/);
  assert.match(root, /--ink:\s*#eef1f5;/);
  assert.match(root, /--muted:\s*#a7afbb;/);
  assert.match(root, /--glass-surface:\s*rgba\(25, 29, 37, 0\.56\);/);
  assert.match(root, /--glass-surface-strong:\s*rgba\(31, 36, 45, 0\.62\);/);
  assert.doesNotMatch(root, /--glass-surface(?:-strong)?:\s*rgba\(0, 0, 0,/);
});

test("dark glass has restrained highlights and theme-specific depth", () => {
  const root = darkRootBlock();

  assert.match(root, /--glass-border:\s*rgba\(222, 229, 238, 0\.14\);/);
  assert.match(root, /--glass-highlight:\s*rgba\(255, 255, 255, 0\.08\);/);
  assert.match(root, /--glass-shadow-quiet:\s*rgba\(0, 0, 0, 0\.22\);/);
  assert.match(root, /--glass-shadow-float:\s*rgba\(0, 0, 0, 0\.34\);/);
  assert.match(root, /--glass-shadow-modal:\s*rgba\(0, 0, 0, 0\.44\);/);
});

test("glass components consume shared elevation tokens", () => {
  assert.doesNotMatch(stylesSource, /box-shadow:[^;{]*rgba\(20, 26, 36/s);
  assert.match(stylesSource, /0 12px 32px var\(--glass-shadow-float\)/);
  assert.match(stylesSource, /0 24px 70px var\(--glass-shadow-modal\)/);
  assert.match(stylesSource, /0 2px 8px var\(--glass-shadow-quiet\)/);
});

test("the explicit dark override mirrors the automatic dark palette exactly", () => {
  const overrideProps = darkOverrideProps();
  assert.ok(overrideProps.size > 0, "expected a :root[data-theme=\"dark\"] override block");

  const autoProps = darkCustomProps();

  const expectedNames = [...autoProps.keys()].sort();
  const actualNames = [...overrideProps.keys()].sort();
  assert.deepEqual(actualNames, expectedNames);

  for (const name of expectedNames) {
    assert.equal(
      overrideProps.get(name),
      autoProps.get(name),
      `dark override drifted from auto for ${name}`
    );
  }
});

test("forcing light neutralizes the automatic dark query and forces light color-scheme", () => {
  assert.match(stylesSource, /:root:not\(\[data-theme="light"\]\)/);
  assert.match(stylesSource, /:root\[data-theme="light"\]\s*\{\s*color-scheme:\s*light;/);
});
