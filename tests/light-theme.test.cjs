const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appSource } = require("./app-source-helper.cjs");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");
const labelColorSource = fs.readFileSync(
  path.join(__dirname, "../label-color-policy.js"),
  "utf8"
);

function lightRootBlock() {
  return stylesSource.slice(0, stylesSource.indexOf("@media (prefers-color-scheme: dark)"));
}

test("light mode uses the approved low-glare slate palette", () => {
  const root = lightRootBlock();

  assert.match(root, /--bg:\s*#dce2e9;/);
  // Glass controls are translucent white; Opaque pins them solid.
  assert.match(root, /--panel:\s*rgba\(255, 255, 255, 0\.85\);/);
  assert.match(root, /--panel-soft:\s*#dfe4ea;/);
  assert.match(root, /--ink:\s*#252b34;/);
  // These base values support Glass; the default Opaque treatment uses the
  // denser light fill covered in tests/glass-theme.test.cjs.
  assert.match(root, /--glass-surface:\s*rgba\(233, 237, 241, 0\.8\);/);
  assert.match(root, /--glass-surface-strong:\s*rgba\(233, 237, 241, 0\.84\);/);
  assert.match(root, /--switch-knob:\s*#f7f8fa;/);
});

test("the control bar consumes theme surfaces instead of hardcoded light glass", () => {
  const controlBar = stylesSource.slice(
    stylesSource.indexOf(".control-bar {"),
    stylesSource.indexOf('.control-bar[data-position="right"]')
  );

  assert.match(controlBar, /border:\s*1px solid var\(--glass-border\);/);
  assert.match(controlBar, /background:\s*var\(--glass-surface-strong\);/);
  assert.match(controlBar, /inset 0 1px 0 var\(--glass-highlight\);/);
});

test("new solid backgrounds default to neutral mid-gray as an intentful default", () => {
  assert.match(appSource, /const DEFAULT_SOLID_BACKGROUND_COLOR = "#808080";/);
});

test("automatic dark labels share the softer light-theme ink", () => {
  assert.match(labelColorSource, /const DARK_LABEL_COLOR = "#252b34";/);
});
