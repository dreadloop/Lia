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

test("v2 imports accept legacy search widgets but reject invalid provider settings", () => {
  const context = {};
  vm.runInNewContext([
    extractFunction("importedSearchWidgetMatches"),
    "this.matches = importedSearchWidgetMatches;"
  ].join("\n"), context);
  const sanitized = {
    enabled: true,
    mode: "search",
    engine: "duckduckgo",
    chatbot: "chatgpt",
    customSearchName: "",
    customSearchUrl: "",
    customChatbotName: "",
    customChatbotUrl: "",
    x: 3,
    y: 2
  };
  const legacy = {
    enabled: true,
    engine: "duckduckgo",
    openInNewTab: false,
    x: 3,
    y: 2
  };

  assert.equal(context.matches(legacy, sanitized), true);
  assert.equal(context.matches({ ...legacy, chatbot: "unknown" }, sanitized), false);
  assert.equal(context.matches({ ...sanitized, mode: "chat" }, sanitized), false);
  assert.equal(
    context.matches({ ...sanitized, customSearchUrl: "javascript:alert(1)" }, sanitized),
    false
  );
  const custom = {
    ...sanitized,
    engine: "custom",
    customSearchName: "Private Finder",
    customSearchUrl: "https://search.private-finder.example/?q=%s"
  };
  assert.equal(context.matches(custom, custom), true);
});

test("v2 Notes data must exactly match its sanitized bounded representation", () => {
  const context = {};
  vm.runInNewContext([
    extractFunction("importedNotesWidgetMatches"),
    "this.matches = importedNotesWidgetMatches;"
  ].join("\n"), context);
  const notes = {
    enabled: true,
    text: "Line one\nLine two",
    colorMode: "custom",
    customColor: "#204060",
    x: 0,
    y: 2
  };

  assert.equal(context.matches(notes, notes), true);
  assert.equal(context.matches({ ...notes, customColor: "navy" }, notes), false);
  assert.equal(context.matches({ ...notes, text: `${notes.text} ` }, notes), false);
  assert.equal(context.matches({ ...notes, x: 99 }, notes), false);
  assert.equal(context.matches(null, notes), false);
  assert.match(appSource, /const hasNotesWidget = Object\.prototype\.hasOwnProperty\.call\(raw, "notesWidget"\);/);
  assert.match(appSource, /hasNotesWidget \? notesWidget : \{ \.\.\.notesWidget, enabled: false \}/);
});

test("declining destructive configuration import leaves existing data untouched", async () => {
  let applications = 0;
  let alerts = 0;
  const context = {
    MAX_IMPORT_FILE_BYTES: 150 * 1024 * 1024,
    LARGE_TRANSFER_INDICATOR_BYTES: 5 * 1024 * 1024,
    runDataTransfer: async (_message, operation) => operation(),
    validateConfigExport: (payload) => payload,
    validateProfileExport: () => {
      throw new Error("profile validation should not run");
    },
    confirm: () => false,
    applyImportedConfig: async () => {
      applications += 1;
    },
    alert: () => {
      alerts += 1;
    },
    importFileInput: { value: "selected" }
  };
  vm.runInNewContext([
    'let importKind = "config";',
    extractFunction("formatByteLimit"),
    extractFunction("handleImportFile"),
    "this.handleImportFile = handleImportFile;"
  ].join("\n"), context);

  await context.handleImportFile({
    size: 100,
    text: async () => JSON.stringify({ format: "lia-export" })
  });

  assert.equal(applications, 0);
  assert.equal(alerts, 0);
  assert.equal(context.importFileInput.value, "");
});
