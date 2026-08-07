const test = require("node:test");
const assert = require("node:assert/strict");
const { extractFunction, loadFunctions } = require("./app-source-helper.cjs");

const DATA_URL_BLOB_DEPS = { atob: globalThis.atob, Blob: globalThis.Blob };

test("dataUrlToBlob decodes base64 in chunks instead of a per-byte callback", () => {
  // Uint8Array.from(atob(...), (c) => c.charCodeAt(0)) runs a callback per byte
  // and is ~25-30x slower than the chunked binary conversion for multi-MB
  // uploaded images, which stalls the main thread on cold-cache restore.
  const source = extractFunction("dataUrlToBlob");
  assert.match(source, /base64ToBytes\(/);
  const helperSource = extractFunction("base64ToBytes");
  assert.match(helperSource, /chunkSize/);
  assert.doesNotMatch(helperSource, /Uint8Array\.from/);
});

test("base64ToBytes decodes arbitrary base64 bytes", () => {
  const { base64ToBytes } = loadFunctions(["base64ToBytes"], { atob: globalThis.atob });
  assert.deepEqual([...base64ToBytes("AQIDBA==")], [1, 2, 3, 4]);
  assert.equal(base64ToBytes("").length, 0);
});

test("dataUrlToBlob rejects malformed data URLs", () => {
  const { dataUrlToBlob } = loadFunctions(["base64ToBytes", "dataUrlToBlob"], DATA_URL_BLOB_DEPS);
  assert.throws(() => dataUrlToBlob("not-a-data-url"), /Invalid uploaded image data/);
  assert.throws(() => dataUrlToBlob("data:image/png;base64,!!!"), /Invalid uploaded image data/);
});

test("dataUrlToBlob decodes base64 bytes correctly", () => {
  const { dataUrlToBlob } = loadFunctions(["base64ToBytes", "dataUrlToBlob"], DATA_URL_BLOB_DEPS);
  const blob = dataUrlToBlob("data:image/png;base64,AQIDBA==");
  assert.equal(blob.type, "image/png");
  assert.equal(blob.size, 4);
});

test("dataUrlToBlob preserves the MIME type case-insensitively", () => {
  const { dataUrlToBlob } = loadFunctions(["base64ToBytes", "dataUrlToBlob"], DATA_URL_BLOB_DEPS);
  const blob = dataUrlToBlob("data:image/JPEG;base64,/wA=");
  assert.equal(blob.type, "image/jpeg");
  assert.equal(blob.size, 2);
});
