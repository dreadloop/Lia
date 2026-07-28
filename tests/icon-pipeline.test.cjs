const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

function extractFunction(name) {
  const start = appSource.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Expected app.js to define ${name}`);
  const parametersStart = appSource.indexOf("(", start);
  let parameterDepth = 0;
  let bodyStart = -1;
  for (let index = parametersStart; index < appSource.length; index += 1) {
    if (appSource[index] === "(") parameterDepth += 1;
    if (appSource[index] === ")") {
      parameterDepth -= 1;
      if (parameterDepth === 0) {
        bodyStart = appSource.indexOf("{", index + 1);
        break;
      }
    }
  }
  assert.notEqual(bodyStart, -1, `Could not find the body of ${name}`);
  let depth = 0;
  for (let index = bodyStart; index < appSource.length; index += 1) {
    if (appSource[index] === "{") depth += 1;
    if (appSource[index] === "}") depth -= 1;
    if (depth === 0) return appSource.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name}`);
}

test("remote icons use the shared source and stored ceilings", () => {
  const source = extractFunction("refreshIconCache");

  assert.match(
    source,
    /contentLength > MAX_ICON_SOURCE_BYTES/
  );
  assert.match(
    source,
    /readLimitedImageBlob\([\s\S]*MAX_ICON_SOURCE_BYTES/
  );
  assert.match(
    source,
    /normalizeIconBlob\([\s\S]*MAX_STORED_ICON_BYTES/
  );
  assert.match(source, /\[ICON_CACHE_BYTE_SIZE_HEADER\]: String\(blob\.size\)/);
});

test("uploaded icons use the shared source and stored ceilings", () => {
  const source = extractFunction("normalizeUploadedIcon");

  assert.match(
    source,
    /file\.size > MAX_ICON_SOURCE_BYTES/
  );
  assert.match(
    source,
    /normalizeIconBlob\([\s\S]*MAX_STORED_ICON_BYTES/
  );
});

test("cache maintenance protects active and staged views and avoids active writes", () => {
  const source = extractFunction("trimRemoteIconCache");

  assert.match(source, /\.\.\.visibleRemoteIconUrls\(\)/);
  assert.match(source, /\.\.\.state\.stagedIconViewUrls/);
  assert.match(source, /excludedUrls: state\.activeIconRequests\.keys\(\)/);
  assert.match(source, /maxEntries: MAX_ICON_CACHE_ENTRIES/);
  assert.match(source, /maxBytes: MAX_ICON_CACHE_BYTES/);
});

test("cache reconciliation repairs stale byte metadata without racing a refresh", () => {
  const source = extractFunction("reconcileIconCache");

  assert.match(source, /state\.activeIconRequests\.has\(request\.url\)/);
  assert.match(source, /iconCacheResponseMetadataMatchesEntry\(request\.url, response, existing\)/);
  assert.match(source, /\[ICON_CACHE_BYTE_SIZE_HEADER\]: String\(blob\.size\)/);
});
