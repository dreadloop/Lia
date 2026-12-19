const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { extractFunction } = require("./app-source-helper.cjs");

const repositoryRoot = path.join(__dirname, "..");

test("the manifest requests only the required API and HTTP(S) host permissions", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(repositoryRoot, "manifest.json"), "utf8"));

  // search lets Browser default use the browser's own engine; it has no install warning.
  assert.deepEqual(manifest.permissions, ["storage", "contextMenus", "unlimitedStorage", "search"]);
  assert.deepEqual(manifest.host_permissions, ["http://*/*", "https://*/*"]);
  assert.equal(manifest.permissions.includes("activeTab"), false);
});

test("title lookups use only the bounded requested-page fetch", () => {
  const fetchSource = extractFunction("fetchPageTitle");
  assert.match(fetchSource, /connectedFeaturesEnabled\(\)/);
  assert.match(fetchSource, /fetchRemote\(url,/);
  assert.match(fetchSource, /readTitleFromResponse\(response, MAX_TITLE_RESPONSE_BYTES\)/);

  // Editor autofill and link drops share that fetch and its timeout.
  for (const caller of ["startTitleAutofill", "lookUpShortcutTitle"]) {
    const source = extractFunction(caller);
    assert.match(source, /fetchPageTitle\(url, controller\.signal\)/, caller);
    assert.match(source, /TITLE_FETCH_TIMEOUT_MS/, caller);
    assert.doesNotMatch(source, /\bfetch(?:Remote)?\(url,|chrome\.tabs|findExactOpenTabTitle/, caller);
  }
  assert.match(extractFunction("startTitleAutofill"), /titleAutofillCanApply/);
  assert.doesNotMatch(fs.readFileSync(path.join(repositoryRoot, "app.js"), "utf8"), /chrome\.tabs\.query/);
});
