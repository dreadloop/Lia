const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { dataUrlDecodedByteSize } = require("../transfer-policy.js");

const appSource = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

function extractFunction(name) {
  const marker = `function ${name}(`;
  const functionStart = appSource.indexOf(marker);
  assert.notEqual(functionStart, -1, `Expected app.js to define ${name}`);
  const start = appSource.slice(Math.max(0, functionStart - 6), functionStart) === "async "
    ? functionStart - 6
    : functionStart;
  const parametersStart = appSource.indexOf("(", functionStart);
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
  let depth = 0;
  for (let index = bodyStart; index < appSource.length; index += 1) {
    if (appSource[index] === "{") depth += 1;
    if (appSource[index] === "}") depth -= 1;
    if (depth === 0) return appSource.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name}`);
}

test("shared uploaded assets are materialized only once", async () => {
  let reads = 0;
  const context = {
    readProfileAssetBlob: async () => {
      reads += 1;
      return {};
    },
    blobToDataUrl: async () => "data:image/png;base64,AQIDBA=="
  };
  vm.runInNewContext([
    extractFunction("createExportAssetContext"),
    extractFunction("exportAssetIdForRef"),
    "this.policy = { createExportAssetContext, exportAssetIdForRef };"
  ].join("\n"), context);
  const exportContext = context.policy.createExportAssetContext();

  const [first, second] = await Promise.all([
    context.policy.exportAssetIdForRef("lia-asset:v1:shared:4", exportContext),
    context.policy.exportAssetIdForRef("lia-asset:v1:shared:4", exportContext)
  ]);

  assert.equal(first, second);
  assert.equal(reads, 1);
  assert.equal(exportContext.assets.length, 1);
});

test("one imported asset may hydrate multiple shortcut references", () => {
  let iconValidations = 0;
  const context = {
    MAX_TOTAL_UPLOADED_ASSET_BYTES: 75_000_000,
    dataUrlDecodedByteSize,
    formatUploadedAssetLimit: () => "75 MB",
    isSafeImageDataUrl: () => true,
    isSafeTileImageDataUrl: () => {
      iconValidations += 1;
      return true;
    }
  };
  vm.runInNewContext([
    extractFunction("hydrateImportedAssets"),
    "this.hydrateImportedAssets = hydrateImportedAssets;"
  ].join("\n"), context);
  const dataUrl = "data:image/png;base64,AQIDBA==";
  const hydrated = context.hydrateImportedAssets({
    assets: [{ id: "asset-1", dataUrl }]
  }, [{
    settings: { bgType: "default", bgVal: "" },
    tiles: [
      { image: "", imageAssetId: "asset-1" },
      { image: "", imageAssetId: "asset-1" }
    ]
  }]);
  const [profile] = hydrated.profiles;

  assert.equal(profile.tiles[0].image, dataUrl);
  assert.equal(profile.tiles[1].image, dataUrl);
  assert.equal("imageAssetId" in profile.tiles[0], false);
  assert.equal(iconValidations, 1);
});

test("version, file limits, and delayed progress behavior stay explicit", () => {
  assert.match(appSource, /const EXPORT_VERSION = 2;/);
  assert.match(appSource, /const MAX_IMPORT_FILE_BYTES = 150 \* 1024 \* 1024;/);
  assert.match(appSource, /const MAX_TOTAL_UPLOADED_ASSET_BYTES = 75_000_000;/);
  assert.match(appSource, /const DATA_TRANSFER_INDICATOR_DELAY_MS = 500;/);
});
