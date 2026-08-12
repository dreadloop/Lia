const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { extractFunction } = require("./app-source-helper.cjs");

const repositoryRoot = path.join(__dirname, "..");

test("the manifest requests only the required API and HTTP(S) host permissions", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(repositoryRoot, "manifest.json"), "utf8"));

  assert.deepEqual(manifest.permissions, ["storage", "contextMenus", "unlimitedStorage"]);
  assert.deepEqual(manifest.host_permissions, ["http://*/*", "https://*/*"]);
  assert.equal(manifest.permissions.includes("activeTab"), false);
});

test("title autofill uses only the bounded requested-page fetch", () => {
  const source = extractFunction("startTitleAutofill");

  assert.match(source, /fetch\(url,/);
  assert.match(source, /TITLE_FETCH_TIMEOUT_MS/);
  assert.match(source, /readTitleFromResponse\(response, MAX_TITLE_RESPONSE_BYTES\)/);
  assert.match(source, /titleAutofillCanApply/);
  assert.doesNotMatch(source, /chrome\.tabs|findExactOpenTabTitle/);
  assert.doesNotMatch(fs.readFileSync(path.join(repositoryRoot, "app.js"), "utf8"), /chrome\.tabs\.query/);
});
