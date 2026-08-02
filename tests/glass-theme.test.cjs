const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appSource } = require("./app-source-helper.cjs");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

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

function ruleBody(selectorPrefix) {
  const index = stylesSource.indexOf(selectorPrefix);
  assert.notEqual(index, -1, `expected a rule starting with ${selectorPrefix}`);
  return extractBraceBody(stylesSource, index);
}

test("light glass is the default surface treatment in :root", () => {
  const root = ruleBody(":root {");
  assert.match(root, /--glass-surface:\s*rgba\(233, 237, 241, 0\.56\);/);
  assert.match(root, /--glass-surface-strong:\s*rgba\(233, 237, 241, 0\.62\);/);
});

test("light opaque overrides the glass surface alpha for :root[data-glass=\"opaque\"]", () => {
  const body = ruleBody(':root[data-glass="opaque"] {');
  assert.match(body, /--glass-surface:\s*rgba\(233, 237, 241, 0\.88\);/);
  assert.match(body, /--glass-surface-strong:\s*rgba\(233, 237, 241, 0\.94\);/);
});

test("auto-dark glass keeps the graphite palette in the media query", () => {
  const mediaStart = stylesSource.indexOf("@media (prefers-color-scheme: dark)");
  assert.notEqual(mediaStart, -1, "expected a dark media query");
  const mediaBlock = stylesSource.slice(
    mediaStart,
    stylesSource.indexOf("\n}\n", mediaStart) + 3
  );
  const inner = mediaBlock.indexOf(":root:not([data-theme=" + '"light"' + "])");
  assert.notEqual(inner, -1, "expected the auto-dark selector");
  const body = extractBraceBody(mediaBlock, inner);
  assert.match(body, /--glass-surface:\s*rgba\(25, 29, 37, 0\.56\);/);
  assert.match(body, /--glass-surface-strong:\s*rgba\(31, 36, 45, 0\.62\);/);
});

test("auto-dark opaque overrides the glass surface alpha within the media query", () => {
  assert.match(
    stylesSource,
    /:root:not\(\[data-theme="light"\]\)\[data-glass="opaque"\]\s*\{[^}]*--glass-surface:\s*rgba\(25, 29, 37, 0\.88\);/
  );
  assert.match(
    stylesSource,
    /:root:not\(\[data-theme="light"\]\)\[data-glass="opaque"\]\s*\{[^}]*--glass-surface-strong:\s*rgba\(31, 36, 45, 0\.94\);/
  );
});

test("explicit dark glass mirrors the auto-dark glass surface", () => {
  const body = ruleBody(':root[data-theme="dark"] {');
  assert.match(body, /--glass-surface:\s*rgba\(25, 29, 37, 0\.56\);/);
  assert.match(body, /--glass-surface-strong:\s*rgba\(31, 36, 45, 0\.62\);/);
});

test("explicit dark opaque overrides the glass surface alpha", () => {
  const body = ruleBody(':root[data-theme="dark"][data-glass="opaque"] {');
  assert.match(body, /--glass-surface:\s*rgba\(25, 29, 37, 0\.88\);/);
  assert.match(body, /--glass-surface-strong:\s*rgba\(31, 36, 45, 0\.94\);/);
});

test("applyGlassMode sets the data-glass attribute from settings", () => {
  assert.match(appSource, /function applyGlassMode\(\)/);
  assert.match(
    appSource,
    /document\.documentElement\.dataset\.glass = state\.settings\.glassMode;/
  );
});

test("glassMode is part of the per-profile settings surface", () => {
  assert.match(appSource, /glassMode: DEFAULT_GLASS_MODE,/);
  assert.match(appSource, /glassMode: sanitizeGlassMode\(source\.glassMode\),/);
});

test("applySettings and syncSettingsToUI both apply the glass mode", () => {
  const applySettingsBody = appSource.slice(
    appSource.indexOf("function applySettings()"),
    appSource.indexOf("function ", appSource.indexOf("function applySettings()") + 1)
  );
  assert.match(applySettingsBody, /applyGlassMode\(\)/);
  const syncBody = appSource.slice(
    appSource.indexOf("function syncSettingsToUI()"),
    appSource.indexOf("function ", appSource.indexOf("function syncSettingsToUI()") + 1)
  );
  assert.match(syncBody, /applyGlassMode\(\)/);
});

test("the glass policy is loaded before app.js in the script order", () => {
  const html = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
  const glassIndex = html.indexOf('src="glass-policy.js"');
  const appIndex = html.indexOf('src="app.js"');
  assert.notEqual(glassIndex, -1, "expected glass-policy.js in newtab.html");
  assert.ok(glassIndex < appIndex, "glass-policy.js must load before app.js");
});