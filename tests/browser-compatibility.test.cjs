const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const repositoryRoot = path.join(__dirname, "..");

test("manifest requires Chromium 111 or newer", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(repositoryRoot, "manifest.json"), "utf8")
  );

  assert.equal(manifest.minimum_chrome_version, "111");
});
