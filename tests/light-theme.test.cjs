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
  assert.match(root, /--glass-surface:\s*rgba\(233, 237, 241, 0\.84\);/);
  assert.match(root, /--glass-surface-strong:\s*rgba\(233, 237, 241, 0\.88\);/);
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

test("light secondary text stays readable on Opaque and over a mid-tone behind Glass", () => {
  const root = lightRootBlock();
  const hex = (name) => root.match(new RegExp(`${name}:\\s*#([\\da-f]{6});`, "i"))[1];
  const glass = root.match(/--glass-surface:\s*rgba\((\d+), (\d+), (\d+), ([\d.]+)\);/).slice(1).map(Number);
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const fromHex = (value) => [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
  const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const muted = luminance(fromHex(hex("--muted")));
  // A 50% gray wallpaper stands in for the mid-tones that bleed through Glass.
  const overGray = luminance(glass.slice(0, 3).map((value) => value * glass[3] + 128 * (1 - glass[3])));
  assert.ok(contrast(muted, luminance(fromHex("eef1f4"))) >= 4.5);
  assert.ok(contrast(muted, overGray) >= 4.5);
  assert.ok(root.includes(`stroke='%23${hex("--muted")}'`), "the select chevron repeats --muted");
});
