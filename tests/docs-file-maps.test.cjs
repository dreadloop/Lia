const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { RUNTIME_FILES } = require("../scripts/package-release.cjs");

const MAPPED_EXTENSIONS = /\.(?:js|html|css|json)$/;
const mappedFiles = RUNTIME_FILES.filter(file => MAPPED_EXTENSIONS.test(file));

// Files named by the first cell of a table row, such as "| `app.js` | ... |".
function tableFiles(relativePath) {
  const text = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  const files = new Set();
  for (const line of text.split("\n")) {
    const match = /^\|\s*`([^`|]+)`\s*\|/.exec(line);
    if (match) files.add(match[1]);
  }
  return files;
}

for (const document of ["AGENTS.md", "docs/ARCHITECTURE.md"]) {
  test(`${document} file table lists every shipped code and page file`, () => {
    const listed = tableFiles(document);
    const missing = mappedFiles.filter(file => !listed.has(file));
    assert.deepEqual(missing, [], `Add these RUNTIME_FILES entries to the table in ${document}`);
  });

  test(`${document} file table names no unshipped runtime file`, () => {
    const stale = [...tableFiles(document)]
      .filter(file => MAPPED_EXTENSIONS.test(file) && !file.includes("/"))
      .filter(file => !RUNTIME_FILES.includes(file));
    assert.deepEqual(stale, [], `Remove or ship these files named in ${document}`);
  });
}
