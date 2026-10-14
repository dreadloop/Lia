const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("whole-store imports invalidate staged profile switches before persistence", () => {
  const source = read("app.js");
  const region = source.slice(source.indexOf("async function applyImportedConfig"), source.indexOf("function uniqueProfileName"));
  assert.match(region, /profileSwitchRequestId \+= 1;[\s\S]*clearStagedIconView\(\);[\s\S]*saveAllProfileRecords/);
});

test("profile index mutations share one serialization boundary", () => {
  const source = read("app.js");
  assert.match(source, /function enqueueProfileIndexMutation/);
  assert.match(source, /async function reorderProfiles[\s\S]*enqueueProfileIndexMutation/);
  assert.match(source, /async function renameProfile[\s\S]*enqueueProfileIndexMutation/);
});

test("startup failures and persisted page lifecycle have visible guarded handling", () => {
  const source = read("app.js");
  const html = read("newtab.html");
  assert.match(source, /showFatalStartupError/);
  assert.match(source, /pagehide[\s\S]*event\.persisted/);
  assert.match(source, /pageshow[\s\S]*event\.persisted/);
  assert.match(html, /<noscript>[\s\S]*fatal-startup-notice/);
});

test("profile controls expose current state and semantic icon choices", () => {
  const source = read("app.js");
  assert.match(source, /setAttribute\("aria-current", "true"\)/);
  assert.match(read("newtab.html"), /<fieldset class="field-group">\s*<legend>Icon<\/legend>/);
});

test("syntax gate covers packaged JavaScript and release scripts", () => {
  const packageJson = JSON.parse(read("package.json"));
  assert.match(packageJson.scripts["test:all"], /test:syntax/);
  const checker = read("scripts/check-syntax.cjs");
  assert.match(checker, /RUNTIME_FILES/);
  assert.match(checker, /readdirSync\(__dirname\)/);
});

test("release documentation does not pin a stale archive version", () => {
  assert.doesNotMatch(read("docs/CHROME_WEB_STORE.md"), /dist\/lia-1\.0\.0\.zip/);
});
