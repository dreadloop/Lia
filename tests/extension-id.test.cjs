const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// The manifest key pins the extension ID. Without it, an unpacked install takes
// its ID from the folder path, and moving the folder strands all stored data.
test("the manifest key pins Lia's extension ID", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "manifest.json"), "utf8"));
  assert.equal(typeof manifest.key, "string");
  const der = Buffer.from(manifest.key, "base64");
  assert.equal(crypto.createPublicKey({ key: der, format: "der", type: "spki" }).asymmetricKeyType, "rsa");
  const id = crypto.createHash("sha256").update(der).digest("hex").slice(0, 32)
    .replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));
  assert.equal(id, "bmmdikmcdldaccjjphpodglpgaddpnha");
});
