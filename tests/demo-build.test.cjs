const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildDemo, demoAppPage } = require("../scripts/build-demo.cjs");
const { RUNTIME_FILES, collectPageReferences } = require("../scripts/package-release.cjs");

const root = path.resolve(__dirname, "..");
const newtab = fs.readFileSync(path.join(root, "newtab.html"), "utf8");

test("the demo ships Lia's own files unchanged", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "lia-demo-build-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const output = buildDemo(path.join(directory, "site"));
  for (const file of collectPageReferences(newtab)) {
    assert.deepEqual(fs.readFileSync(path.join(output, file)), fs.readFileSync(path.join(root, file)), file);
  }
  const page = fs.readFileSync(path.join(output, "lia.html"), "utf8");
  const scripts = collectPageReferences(page).filter((file) => file.endsWith(".js"));
  assert.deepEqual(scripts.slice(-3), ["extension-shim.js", "app.js", "bridge.js"]);
  for (const file of [...scripts, "index.html", "setup.json", "sites.json"]) assert.ok(fs.existsSync(path.join(output, file)), file);
});

test("the demo build stops when Lia's page no longer has what it hooks into", () => {
  assert.throws(() => demoAppPage(newtab.replace('src="app.js"', 'src="main.js"')), /exactly one/);
});

test("the release package holds no demo files", () => {
  const demoFiles = new Set(fs.readdirSync(path.join(root, "demo"), { recursive: true }).map((file) => path.basename(file)));
  assert.deepEqual(RUNTIME_FILES.filter((file) => file.startsWith("demo") || demoFiles.has(file)), []);
});
