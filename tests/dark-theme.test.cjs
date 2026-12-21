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

test("dark mode uses a layered neutral charcoal palette instead of translucent black", () => {
  const root = darkRootBlock();

  assert.match(root, /--bg:\s*#101010;/);
  assert.match(root, /--panel:\s*rgba\(255, 255, 255, 0\.06\);/);
  // The track must sit below raised controls, so dark uses a black veil.
  assert.match(root, /--control-track:\s*rgba\(0, 0, 0, 0\.18\);/);
  assert.match(root, /--panel-soft:\s*#2d2d2d;/);
  assert.match(root, /--ink:\s*#ededed;/);
  assert.match(root, /--muted:\s*#b0b0b0;/);
  assert.match(root, /--glass-surface:\s*rgba\(24, 24, 24, 0\.76\);/);
  assert.match(root, /--glass-surface-strong:\s*rgba\(28, 28, 28, 0\.8\);/);
  assert.doesNotMatch(root, /--glass-surface(?:-strong)?:\s*rgba\(0, 0, 0,/);
});

test("dark glass has restrained highlights and theme-specific depth", () => {
  const root = darkRootBlock();

  assert.match(root, /--glass-border:\s*rgba\(255, 255, 255, 0\.07\);/);
  assert.match(root, /--glass-highlight:\s*rgba\(255, 255, 255, 0\.03\);/);
  assert.match(root, /--glass-shadow-quiet:\s*rgba\(0, 0, 0, 0\.22\);/);
  assert.match(root, /--glass-shadow-modal:\s*0 12px 28px -8px rgba\(0, 0, 0, 0\.4\);/);
});

test("glass components consume shared elevation tokens", () => {
  assert.doesNotMatch(stylesSource, /box-shadow:[^;{]*rgba\(20, 26, 36/s);
  assert.match(stylesSource, /--glass-shadow-surface: 0 12px 28px -18px rgba\(0, 0, 0, 0\.4\)/);
  assert.match(stylesSource, /box-shadow:\s*var\(--glass-shadow-modal\),/);
  // Selected items use a tight edge shadow plus a soft ambient one in each theme.
  const twoLayer = /--selected-shadow: 0 1px 2px rgba\([^)]+\), 0 2px 8px rgba\([^)]+\);/g;
  assert.equal(stylesSource.match(twoLayer)?.length, 3, "light plus both dark palettes");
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

test("dark UI neutrals have equal RGB channels in both surface styles", () => {
  const props = darkOverrideProps();
  const opaqueStart = stylesSource.indexOf(':root[data-theme="dark"][data-glass="opaque"]');
  const opaqueProps = customProps(extractBraceBody(stylesSource, opaqueStart));
  const neutralNames = [
    "--bg", "--ink", "--muted", "--panel", "--panel-soft", "--switch-knob",
    "--line", "--glass-surface", "--glass-surface-strong", "--glass-border", "--glass-highlight",
    "--modal-backdrop", "--control-track"
  ];
  for (const name of neutralNames) {
    for (const palette of [props, new Map([...props, ...opaqueProps])]) {
      // Translucent fills use rgba(); solid fills use hex.
      const value = palette.get(name);
      const channels = value.match(/rgba\((\d+), (\d+), (\d+),/)?.slice(1)
        || value.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i)?.slice(1);
      assert.ok(channels, name);
      assert.equal(channels[0], channels[1], name);
      assert.equal(channels[1], channels[2], name);
    }
  }
  assert.ok(props.get("--select-chevron").includes("%23" + props.get("--muted").slice(1)));
});
