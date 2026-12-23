const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { dataUrlDecodedByteSize } = require("../transfer-policy.js");

const { appSource, extractFunction, loadFunctions, readSource: read } = require("./app-source-helper.cjs");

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
    formatByteLimit: (bytes) => `${Math.round(bytes / 1_000_000)} MB`,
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
  assert.match(appSource, /const MAX_IMPORT_FILE_BYTES = 150_000_000;/);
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
  const wide = { ...sanitized, width: 8 };
  assert.equal(context.matches(legacy, { ...sanitized, width: 5 }), true);
  assert.equal(context.matches(wide, wide), true);
  // A width outside the grid or below the minimum sanitizes to another value.
  assert.equal(context.matches({ ...wide, width: 40 }, wide), false);
  assert.equal(context.matches({ ...wide, width: "8" }, wide), false);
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
  const yellow = { ...notes, colorMode: "yellow" };
  assert.equal(context.matches(yellow, yellow), true);
  assert.equal(context.matches({ ...yellow, colorMode: "invalid" }, yellow), false);
  const auto = { ...notes, colorMode: "default" };
  assert.equal(context.matches({ ...auto, colorMode: "glass" }, auto), true);
  assert.equal(context.matches({ ...auto, colorMode: "transparent" }, auto), false);
  assert.equal(context.matches({ ...auto, colorMode: "glass", text: "Changed" }, auto), false);
  assert.equal(context.matches({ ...notes, customColor: "navy" }, notes), false);
  assert.equal(context.matches({ ...notes, text: `${notes.text} ` }, notes), false);
  assert.equal(context.matches({ ...notes, x: 99 }, notes), false);
  // Exports from before text sizes have none and keep the default.
  const sizedText = { ...notes, textSize: "large" };
  assert.equal(context.matches(sizedText, sizedText), true);
  assert.equal(context.matches(notes, { ...notes, textSize: "default" }), true);
  assert.equal(context.matches(notes, sizedText), false);
  assert.equal(context.matches({ ...notes, textSize: "huge" }, { ...notes, textSize: "default" }), false);
  const sized = { ...notes, width: 4, height: 2 };
  assert.equal(context.matches(notes, { ...notes, width: 3, height: 3 }), true);
  assert.equal(context.matches(sized, sized), true);
  assert.equal(context.matches({ ...sized, height: 1 }, sized), false);
  assert.equal(context.matches({ ...sized, width: 30 }, sized), false);
  assert.equal(context.matches(null, notes), false);
  assert.match(appSource, /const hasNotesWidget = Object\.prototype\.hasOwnProperty\.call\(raw, "notesWidget"\);/);
  assert.match(appSource, /hasNotesWidget \? notesWidget : \{ \.\.\.notesWidget, enabled: false \}/);
});

test("declining destructive configuration import leaves existing data untouched", async () => {
  let applications = 0;
  let alerts = 0;
  const context = {
    MAX_IMPORT_FILE_BYTES: 150_000_000,
    LARGE_TRANSFER_INDICATOR_BYTES: 5_000_000,
    runDataTransfer: async (_message, operation) => operation(),
    validateConfigExport: (payload) => payload,
    validateProfileExport: () => {
      throw new Error("profile validation should not run");
    },
    importDialog: {},
    clearDialogError() {},
    confirmConfigImport: async () => false,
    applyImportedConfig: async () => {
      applications += 1;
    },
    reportProblem: () => {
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

test("an incomplete export lists every missing part, and a complete one says nothing", () => {
  const notices = [];
  const { policy } = loadFunctions(["reportExportWarnings"], {
    showNotice: (title, _paragraphs, items) => notices.push([title, ...items])
  });
  policy.reportExportWarnings([], 0);
  assert.deepEqual(notices, []);
  policy.reportExportWarnings([], 1);
  policy.reportExportWarnings(['Background of profile "A"'], 2);
  assert.deepEqual(notices, [
    ["This export is incomplete", "1 profile that could not be read"],
    ["This export is incomplete", "2 profiles that could not be read", 'Background of profile "A"']
  ]);
});

test("the import summary counts profiles and shortcuts and skips an unreadable date", () => {
  const { importSummary } = loadFunctions(["importSummary"], { Date }).policy;
  assert.equal(importSummary(1, 1), "1 profile, 1 shortcut");
  assert.equal(importSummary(3, 1200, "2026-12-03T12:00:00.000Z"), "3 profiles, 1,200 shortcuts, exported Dec\u00a03,\u00a02026");
  for (const exportedAt of ["not a date", 5, null, {}]) {
    assert.equal(importSummary(2, 0, exportedAt), "2 profiles, 0 shortcuts");
  }
});

test("a wrong import file says what it is and where it belongs", () => {
  const { policy, ...sandbox } = loadFunctions(["validateExportHeader"], {
    EXPORT_FORMAT: "lia-export", EXPORT_VERSION: 2, importReturnToOnboarding: false, Error
  });
  const file = (overrides) => ({ format: "lia-export", version: 2, type: "config", ...overrides });
  policy.validateExportHeader(file(), "config");
  for (const payload of [null, {}, [], file({ format: "other" }), file({ type: "bookmarks" })]) {
    assert.throws(() => policy.validateExportHeader(payload, "config"), /This isn't a Lia export file\./);
  }
  assert.throws(() => policy.validateExportHeader(file({ version: 9 }), "config"), /made by a version of Lia/);
  assert.throws(() => policy.validateExportHeader(file(), "profile"), /Import it under Everything instead/);
  assert.throws(() => policy.validateExportHeader(file({ type: "profile" }), "config"), /Import it under One profile instead/);
});

test('size labels use decimal MB matching the enforced byte limits', () => {
  const { policy } = loadFunctions(['formatByteLimit']);
  for (const mb of [5, 10, 40, 75, 150]) {
    assert.equal(policy.formatByteLimit(mb * 1_000_000), `${mb} MB`);
  }
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../newtab.html'), 'utf8');
  assert.match(html, /JSON files only, up to 150 MB/);
});

test("whole-store imports invalidate staged profile switches before persistence", () => {
  const source = read("app.js");
  const region = source.slice(source.indexOf("async function applyImportedConfig"), source.indexOf("function uniqueProfileName"));
  assert.match(region, /profileSwitchRequestId \+= 1;[\s\S]*clearStagedIconView\(\);[\s\S]*saveAllProfileRecords/);
});

test('imported images are prepared with bounded decoder concurrency', async () => {
  const profiles = [{ settings: {}, tiles: Array.from({ length: 12 }, (_, id) => ({ image: `data:${id}` })) }];
  let active = 0, maximum = 0, writes = 0;
  const { policy } = loadFunctions(['externalizeProfilesAssets'], {
    MAX_CONCURRENT_ICON_FETCHES: 4,
    prepareProfileAssetFromDataUrl: async dataUrl => {
      active++;
      maximum = Math.max(maximum, active);
      await new Promise(resolve => setImmediate(resolve));
      active--;
      return { ref: `ref:${dataUrl}`, storageKey: dataUrl, dataUrlForStorage: dataUrl };
    },
    storageSetItems: async () => { writes++; }, getProfileAssetCache: async () => null
  });
  await policy.externalizeProfilesAssets(profiles);
  assert.equal(maximum, 4);
  assert.equal(writes, 1);
  assert.ok(profiles[0].tiles.every(tile => tile.image.startsWith('ref:')));
});

test('a failed import decode leaves candidates unchanged and performs no asset write', async () => {
  const profiles = [{ settings: {}, tiles: [{ image: 'data:good' }, { image: 'data:bad' }] }];
  const before = structuredClone(profiles);
  const { policy } = loadFunctions(['externalizeProfilesAssets'], {
    MAX_CONCURRENT_ICON_FETCHES: 4,
    prepareProfileAssetFromDataUrl: async dataUrl => {
      if (dataUrl === 'data:bad') throw new Error('image cannot decode');
      return { ref: 'ref:good', storageKey: 'good', dataUrlForStorage: dataUrl };
    },
    storageSetItems: async () => assert.fail('Invalid imports must not store any assets'),
    getProfileAssetCache: async () => assert.fail('Invalid imports must not touch caches')
  });
  await assert.rejects(policy.externalizeProfilesAssets(profiles), /image cannot decode/);
  assert.deepEqual(profiles, before);
});

test('an import decode failure stops workers from starting remaining assets', async () => {
  const profiles = [{ settings: {}, tiles: Array.from({ length: 12 }, (_, id) => ({ image: `data:${id}` })) }];
  let prepared = 0;
  const { policy } = loadFunctions(['externalizeProfilesAssets'], {
    MAX_CONCURRENT_ICON_FETCHES: 4,
    prepareProfileAssetFromDataUrl: async dataUrl => {
      prepared++;
      if (dataUrl === 'data:0') throw new Error('invalid first image');
      await new Promise(resolve => setImmediate(resolve));
      return { ref: 'ref', storageKey: dataUrl, dataUrlForStorage: dataUrl };
    },
    storageSetItems: async () => assert.fail('Failed imports must not persist assets'),
    getProfileAssetCache: async () => null
  });
  await assert.rejects(policy.externalizeProfilesAssets(profiles), /invalid first image/);
  assert.ok(prepared <= 4, `Started ${prepared} assets after an early failure`);
});

test('prepared import assets enter the supplied guarded write before caches', async () => {
  const profiles = [{ settings: {}, tiles: [{ image: 'data:test' }] }];
  const { policy } = loadFunctions(['externalizeProfilesAssets'], {
    MAX_CONCURRENT_ICON_FETCHES: 4,
    prepareProfileAssetFromDataUrl: async () => ({ ref: 'ref:new', storageKey: 'asset:new', dataUrlForStorage: 'bytes' }),
    storageSetItems: async () => assert.fail('Must not write assets outside the guard'),
    getProfileAssetCache: async () => assert.fail('Rejected imports must not cache assets')
  });
  await assert.rejects(policy.externalizeProfilesAssets(profiles, {
    persistPreparedAssets: async items => {
      assert.equal(items['asset:new'], 'bytes');
      assert.equal(profiles[0].tiles[0].image, 'ref:new');
      throw new Error('profile conflict');
    }
  }), /profile conflict/);
});

test('asset-free imports still execute the supplied profile write', async () => {
  let written = false;
  const { policy } = loadFunctions(['externalizeProfilesAssets'], { MAX_CONCURRENT_ICON_FETCHES: 4 });
  await policy.externalizeProfilesAssets([{ settings: {}, tiles: [] }], {
    persistPreparedAssets: async items => { assert.equal(Object.keys(items).length, 0); written = true; }
  });
  assert.equal(written, true);
});

test("a configuration import cancelled by Notes cannot announce success or advance onboarding", async () => {
  const alerts = [];
  const input = { value: "selected file" };
  const { policy } = loadFunctions(["handleImportFile"], {
    importKind: "config", importReturnToOnboarding: true,
    MAX_IMPORT_FILE_BYTES: 1000, LARGE_TRANSFER_INDICATOR_BYTES: 1000,
    importFileInput: input, importDialog: {}, clearDialogError() {},
    confirmConfigImport: async () => true,
    reportProblem: message => alerts.push(message), showProfileCopyNotification: message => alerts.push(message),
    runDataTransfer: async (_message, operation) => operation(),
    validateConfigExport: payload => payload, applyImportedConfig: async () => false,
    closeImportDialog: () => assert.fail("A cancelled import must stay open"),
    showOnboardingStep: () => assert.fail("A cancelled import cannot advance onboarding")
  });
  await policy.handleImportFile({ size: 2, text: async () => "{}" });
  assert.deepEqual(alerts, []);
  assert.equal(input.value, "");
});

test("a configuration import announces success once its dialog has closed", async () => {
  const events = [];
  const { policy } = loadFunctions(["handleImportFile"], {
    importKind: "config", importReturnToOnboarding: false,
    MAX_IMPORT_FILE_BYTES: 1000, LARGE_TRANSFER_INDICATOR_BYTES: 1000,
    importFileInput: {}, importDialog: {}, clearDialogError() {},
    confirmConfigImport: async () => true, showProfileCopyNotification: (message) => events.push(message),
    runDataTransfer: async (_message, operation) => operation(),
    validateConfigExport: (payload) => payload,
    applyImportedConfig: async () => { events.push("commit"); return true; },
    closeImportDialog: () => events.push("close")
  });
  await policy.handleImportFile({ size: 2, text: async () => "{}" });
  assert.deepEqual(events, ["commit", "close", "Configuration imported."]);
});

test("a blocked Notes flush cancels configuration replacement before entering its save queue", async () => {
  const { policy } = loadFunctions(["applyImportedConfig"], {
    editorSessionId: 0, flushNotesDraft: async () => false,
    enqueueActiveProfileSave: () => assert.fail("Replacement must not be queued")
  });
  assert.equal(await policy.applyImportedConfig({}), false);
});

test("an immediate transfer can complete in a hidden document without an animation frame", async () => {
  const controls = Array.from({ length: 5 }, () => ({ disabled: false }));
  const status = { open: false, showModal() { this.open = true; }, close() { this.open = false; }, focus() {} };
  const { policy } = loadFunctions(["runDataTransfer", "scheduleProfileViewCommit", "showModalDialog"], {
    dataTransferInProgress: false,
    exportConfigButton: controls[0], exportProfileButton: controls[1], importConfigButton: controls[2],
    importProfileButton: controls[3], importDropzone: controls[4], dataTransferStatus: status,
    dataTransferStatusMessage: {},
    document: { visibilityState: "hidden", querySelectorAll: () => [], removeEventListener() {},
      body: { setAttribute() {}, removeAttribute() {} } },
    requestAnimationFrame: () => assert.fail("Hidden transfers cannot wait for a frame")
  });
  assert.equal(await policy.runDataTransfer("Importing", async () => "complete", { showImmediately: true }), "complete");
  assert.equal(status.open, false);
  assert.equal(controls.every(control => !control.disabled), true);
});
