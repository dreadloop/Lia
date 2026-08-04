const test = require("node:test");
const assert = require("node:assert/strict");
const { extractFunction, loadFunctions } = require("./app-source-helper.cjs");

test("dataUrlToBlob uses Uint8Array.from instead of a chunked loop", () => {
  const source = extractFunction("dataUrlToBlob");
  assert.match(source, /Uint8Array\.from\(atob\(/);
  assert.doesNotMatch(source, /chunkSize/);
});

test("dataUrlToBlob rejects malformed data URLs", () => {
  const { dataUrlToBlob } = loadFunctions(["dataUrlToBlob"], { atob: globalThis.atob, Blob: globalThis.Blob });
  assert.throws(() => dataUrlToBlob("not-a-data-url"), /Invalid uploaded image data/);
  assert.throws(() => dataUrlToBlob("data:image/png;base64,!!!"), /Invalid uploaded image data/);
});

test("dataUrlToBlob decodes base64 bytes correctly", () => {
  const { dataUrlToBlob } = loadFunctions(["dataUrlToBlob"], { atob: globalThis.atob, Blob: globalThis.Blob });
  const blob = dataUrlToBlob("data:image/png;base64,AQIDBA==");
  assert.equal(blob.type, "image/png");
  assert.equal(blob.size, 4);
});

test("dataUrlToBlob preserves the MIME type case-insensitively", () => {
  const { dataUrlToBlob } = loadFunctions(["dataUrlToBlob"], { atob: globalThis.atob, Blob: globalThis.Blob });
  const blob = dataUrlToBlob("data:image/JPEG;base64,/wA=");
  assert.equal(blob.type, "image/jpeg");
  assert.equal(blob.size, 2);
});
