const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

function darkRootBlock() {
  const mediaStart = stylesSource.indexOf("@media (prefers-color-scheme: dark)");
  return stylesSource.slice(mediaStart, stylesSource.indexOf("\n}\n", mediaStart) + 3);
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
