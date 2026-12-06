const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const launcher = fs.readFileSync(path.join(root, "scripts/launch-fresh-chromium.cjs"), "utf8");

test("the fresh-browser harness uses a disposable profile and loads only Lia", () => {
  assert.equal(packageJson.scripts["dev:fresh"], "node scripts/launch-fresh-chromium.cjs");
  assert.match(launcher, /fs\.mkdtempSync\(path\.join\(os\.tmpdir\(\), "lia-fresh-chromium-"\)\)/);
  assert.match(launcher, /--disable-extensions-except=/);
  assert.match(launcher, /--load-extension=/);
  assert.match(launcher, /viewport: null/);
  assert.match(launcher, /process\.once\("exit", removeTemporaryProfile\)/);
  assert.match(launcher, /fs\.rmSync\(userDataDir, \{[\s\S]*recursive: true,[\s\S]*force: true,[\s\S]*maxRetries: 5,[\s\S]*retryDelay: 100[\s\S]*\}\)/);
  assert.doesNotMatch(launcher, /Brave|Google\/Chrome|Library\/Application Support/);
});

test("the development seed never ships in the release package", () => {
  const { RUNTIME_FILES } = require("../scripts/package-release.cjs");
  assert.ok(!RUNTIME_FILES.some((file) => file.includes("dev-seed")));
});
