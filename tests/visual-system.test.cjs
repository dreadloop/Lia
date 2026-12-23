const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appSource } = require("./app-source-helper.cjs");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");
const htmlSource = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");

function declaredValues(property) {
  const values = new Set();
  for (const match of stylesSource.matchAll(new RegExp(`(?:^|[\\s;{])${property}:\\s*([^;}]+)`, "g"))) {
    values.add(match[1].trim());
  }
  return [...values].sort();
}

function ruleBody(selector) {
  const start = stylesSource.indexOf(selector);
  assert.notEqual(start, -1, `expected ${selector}`);
  const open = stylesSource.indexOf("{", start);
  return stylesSource.slice(open + 1, stylesSource.indexOf("}", open));
}

test("body declares the system font and base size that Chrome's extension stylesheet would otherwise set", () => {
  const body = ruleBody("\nbody {\n  margin: 0;");
  assert.match(body, /font-family:\s*system-ui,/);
  assert.match(body, /font-size:\s*14px;/);
  assert.doesNotMatch(stylesSource, /\bInter\b/);
});

test("text stays on the shared size and weight scale", () => {
  // The fallback monogram is icon artwork, so its letter (0.6) and emoji (0.5
  // on a fill, 0.78 without) scale with the icon instead of joining the text
  // scale. Like labels, Notes text and the Text samples in Notes settings
  // follow the size the user picks.
  assert.deepEqual(declaredValues("font-size"), [
    "12px", "13px", "14px", "16px", "18px", "26px",
    "calc(var(--icon-art-size) * 0.5)", "calc(var(--icon-art-size) * 0.6)",
    "calc(var(--icon-art-size) * 0.78)", "var(--label-size)",
    "var(--notes-font-size)", "var(--notes-text-sample)", "var(--notes-text-sample-largest)"
  ]);
  assert.deepEqual(declaredValues("font-weight"), ["400", "500", "600"]);
});

test("corner radii come from the shared tokens", () => {
  // Like icon corners, size-map cells cap their radius by their own size.
  const allowed = new Set([
    "0", "50%", "999px", "inherit",
    "var(--radius-sm)", "var(--radius)", "var(--radius-md)", "var(--radius-lg)", "var(--radius-xl)",
    "calc(var(--radius-md) - 3px)", "calc(var(--radius-sm) - 2px)", "calc(var(--icon-art-size) * 16 / 90)",
    "min(calc(var(--radius-sm) - 2px), calc(var(--map-cell, 16px) / 4))"
  ]);
  for (const value of declaredValues("border-radius")) {
    assert.ok(allowed.has(value), `unexpected border-radius ${value}`);
  }
});

test("shortcut icon corners scale with the icon instead of a fixed radius", () => {
  // A fixed radius makes small icons look round and large ones square.
  assert.match(ruleBody(".icon-art,\n.dialog-icon-preview {"), /border-radius:\s*calc\(var\(--icon-art-size\) \* 16 \/ 90\);/);
  assert.match(ruleBody("\n.icon-art {"), /--icon-art-size:\s*var\(--icon\);/);
  assert.match(ruleBody("}\n\n.dialog-icon-preview {"), /width:\s*var\(--icon-art-size\);/);
  for (const selector of ["\n.icon-art {", "}\n\n.dialog-icon-preview {"]) {
    assert.doesNotMatch(ruleBody(selector), /border-radius/);
  }
});

test("controls use inline SVG icons instead of text glyphs", () => {
  assert.doesNotMatch(htmlSource, /&#(?:9776|8942|10003|8596);|&times;|&rarr;/);
  assert.doesNotMatch(htmlSource, /<span aria-hidden="true">[+×✓⋮☰↔→]<\/span>/);
  assert.doesNotMatch(appSource, /textContent = "[✓×⋮☰]"/);
  for (const id of ["addTileButton", "settingsButton", "searchConfigButton", "notesConfigButton"]) {
    assert.match(htmlSource, new RegExp(`id="${id}"[^>]*>\\s*<svg`), `${id} should hold an SVG icon`);
  }
  assert.match(htmlSource, /<button class="tile-edit"[^>]*>\s*<svg/);
});

test("every choice group uses the shared segmented control", () => {
  for (const name of ["theme", "glassMode", "controlBarPosition", "imageSource", "notesColorMode",
    "onboardingTheme", "onboardingGlass"]) {
    const first = htmlSource.indexOf(`name="${name}"`);
    assert.notEqual(first, -1, `expected radios named ${name}`);
    const container = htmlSource.lastIndexOf("<div class=\"", first);
    assert.match(
      htmlSource.slice(container, first),
      /^<div class="segmented[ "]/,
      `${name} radios should sit directly in a .segmented track`
    );
  }
  // The hidden radio must not inherit the text-field box from the global input rule.
  const input = ruleBody(".segmented input {");
  assert.match(input, /min-height:\s*0;/);
  assert.match(input, /opacity:\s*0;/);
  assert.match(stylesSource, /\.segmented input:focus-visible \+ span\s*\{[^}]*outline:\s*2px solid var\(--accent\)/);
});

test("buttons respond to hover with a fill change and never move", () => {
  assert.doesNotMatch(stylesSource, /:hover[^{]*\{[^}]*transform:\s*translateY/);
  assert.match(ruleBody(".icon-button:hover,"), /background:\s*color-mix\(in srgb, var\(--ink\) 6%, var\(--panel\)\);/);
});

test("buttons show an accent ring for keyboard focus", () => {
  assert.match(ruleBody("\nbutton:focus-visible {"), /outline:\s*2px solid var\(--accent\);/);
});

test("destructive confirmation is filled while the editor's delete stays quiet", () => {
  assert.match(htmlSource, /class="text-button danger" id="confirmProfileDeleteButton"/);
  assert.match(htmlSource, /class="text-button ghost danger" id="deleteTileButton"/);
  // Delete and Duplicate act on the shortcut, so both stay ghost buttons apart
  // from the framed Cancel and filled Save that decide the dialog.
  assert.match(htmlSource, /class="text-button ghost" id="duplicateTileButton"/);
  assert.match(ruleBody(".text-button.danger {"), /background:\s*var\(--danger-fill\);/);
  assert.match(ruleBody(".text-button.ghost.danger {"), /color:\s*var\(--danger\);/);
});

test("tile labels carry a tone-matched shadow in every background state", () => {
  assert.match(ruleBody(".tile-title {"), /text-shadow:\s*var\(--tile-label-shadow, none\);/);
  assert.match(stylesSource, /:root\[data-label-tone="light"\]\s*\{\s*--tile-label-shadow:[^;]*rgba\(0, 0, 0,/);
  assert.match(stylesSource, /:root\[data-label-tone="dark"\]\s*\{\s*--tile-label-shadow:[^;]*rgba\(255, 255, 255,/);
  assert.doesNotMatch(stylesSource, /data-bg-kind/);
});

test("new profiles default to an icon size on the slider's step that fits common windows", () => {
  const size = Number(/const DEFAULT_SETTINGS = Object\.freeze\(\{[\s\S]*?iconSize: (\d+),/.exec(appSource)[1]);
  const step = Number(/const ICON_SIZE_SLIDER_STEP = (\d+);/.exec(appSource)[1]);
  const min = Number(/const ICON_SIZE_MIN = (\d+);/.exec(appSource)[1]);
  assert.equal((size - min) % step, 0, "the default must be reachable on the icon-size slider");
  // 11 columns by 7 rows with a 28px cell margin and 8px gaps, inside a
  // 1440x900 window's 16px page padding.
  const cell = size + 28;
  assert.ok(11 * cell + 10 * 8 <= 1440 - 32, "default grid must fit a 1440px-wide window");
  assert.ok(7 * cell + 6 * 8 <= 900 - 32, "default grid must fit a 900px-tall window");
});

test("the search provider menu keeps its compact text and marks the selection with an SVG check", () => {
  assert.match(ruleBody(".search-provider-option {"), /font-size:\s*12px;/);
  assert.match(appSource, /check\.innerHTML = `<svg /);
});

test("user-facing copy uses sentence case and a real ellipsis", () => {
  for (const title of ["Add shortcut", "Shortcut details", "Add multiple shortcuts"]) {
    assert.match(htmlSource, new RegExp(`>${title}</h2>`));
  }
  for (const title of ["Profile settings", "System settings", "Notes settings", "Search settings"]) {
    assert.match(htmlSource, new RegExp(`<h2 [^>]*aria-label="${title}"`));
  }
  assert.match(htmlSource, />Add profile<\/button>/);
  assert.doesNotMatch(htmlSource, />[^<]*\.\.\.</);
  assert.doesNotMatch(appSource, /(?:textContent|placeholder|title) = "[^"]*\.\.\."/);
});

test("import and export are grouped by scope with accessible names that say which", () => {
  assert.match(htmlSource, /id="importConfigButton"[^>]*aria-label="Import everything">Import</);
  assert.match(htmlSource, /id="exportConfigButton"[^>]*aria-label="Export everything">Export</);
  assert.match(htmlSource, /id="importProfileButton"[^>]*aria-label="Import a profile">Import</);
  assert.match(htmlSource, /id="exportProfileButton"[^>]*aria-label="Export the current profile">Export</);
});

test("settings fields share the segmented track instead of the framed dialog field", () => {
  const fields = ruleBody(".settings-select,\n.settings-text-field {");
  const track = ruleBody(".segmented {");
  // A hairline marks the edge where the recessed fill barely shows, as in dark.
  assert.match(fields, /border-color:\s*color-mix\(in srgb, var\(--ink\) 14%, transparent\);/);
  assert.match(fields, /background-color:\s*var\(--control-track\);/);
  assert.match(track, /background:\s*var\(--control-track\);/);
  assert.equal(fields.match(/border-radius:\s*([^;]+);/)[1], track.match(/border-radius:\s*([^;]+);/)[1]);
  // Dialog fields keep their framed fill.
  assert.match(ruleBody("input,\ntextarea,\nselect {\n  width: 100%;"), /background:\s*var\(--panel-soft\);/);
});

test("the bulk-add hint describes the URL field and sits under it, not beside the buttons", () => {
  assert.match(htmlSource, /<textarea id="bulkUrlsInput"[^>]*aria-describedby="bulkUrlsHint"/);
  const bulk = htmlSource.slice(htmlSource.indexOf('id="bulkAddForm"'), htmlSource.indexOf("</form>", htmlSource.indexOf('id="bulkAddForm"')));
  assert.ok(bulk.indexOf('id="bulkUrlsHint"') < bulk.indexOf('class="dialog-actions"'));
  assert.doesNotMatch(bulk.slice(bulk.indexOf('class="dialog-actions"')), /dialog-note/);
});

test("Import or export uses the raised control fill at a lighter weight", () => {
  const body = ruleBody("#importExportButton {");
  assert.match(body, /background:\s*var\(--panel\);/);
  assert.match(body, /font-weight:\s*500;/);
  assert.match(ruleBody("#importExportButton:hover {"), /background:\s*color-mix\(in srgb, var\(--ink\) 6%, var\(--panel\)\);/);
  assert.match(htmlSource, /class="settings-action" id="importExportButton"/);
});
