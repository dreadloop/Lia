const test = require("node:test");
const assert = require("node:assert/strict");
const {
  dataUrlDecodedByteSize
} = require("../transfer-policy.js");

test("Base64 asset accounting measures decoded binary bytes", () => {
  assert.equal(dataUrlDecodedByteSize("data:image/png;base64,AQIDBA=="), 4);
  assert.equal(dataUrlDecodedByteSize("data:image/png;base64,AQIDBAU="), 5);
  assert.equal(dataUrlDecodedByteSize("data:image/png;base64,AQIDBAUG"), 6);
});

test("malformed data URLs are rejected by byte accounting", () => {
  assert.equal(dataUrlDecodedByteSize("not-a-data-url"), -1);
  assert.equal(dataUrlDecodedByteSize("data:image/png;base64,AQI"), -1);
  assert.equal(dataUrlDecodedByteSize("data:image/png,raw"), -1);
});
