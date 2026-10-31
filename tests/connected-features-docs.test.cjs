const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function read(relativePath) {
  return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
}

test("publication privacy materials include required declarations", () => {
  const privacy = read("docs/PRIVACY.md");
  const store = read("docs/CHROME_WEB_STORE.md");
  assert.match(privacy, /permalink:\s*\/privacy\//);
  assert.match(privacy, /Limited Use/i);
  assert.match(privacy, /does\s+not\s+sell/i);
  assert.match(store, /Single purpose/i);
  assert.match(store, /Remote code/i);
  assert.match(store, /Privacy policy URL/i);
});

test("release documentation does not pin a stale archive version", () => {
  assert.doesNotMatch(read("docs/CHROME_WEB_STORE.md"), /dist\/lia-1\.0\.0\.zip/);
});
