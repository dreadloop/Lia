const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function importHarness(validate = value => value) {
  const alerts = [];
  const input = { value: "selected" };
  let confirmations = 0;
  let writes = 0;
  const { policy } = loadFunctions(["handleImportFile", "dataTransferErrorMessage"], {
    Error,
    importKind: "config",
    MAX_IMPORT_FILE_BYTES: 1000,
    LARGE_TRANSFER_INDICATOR_BYTES: 1000,
    importFileInput: input,
    runDataTransfer: async (_message, operation) => operation(),
    validateConfigExport: validate,
    importDialog: {},
    clearDialogError() {},
    confirmConfigImport: async () => { confirmations += 1; return true; },
    applyImportedConfig: async () => { writes += 1; return false; },
    reportProblem: message => alerts.push(message)
  });
  return { policy, alerts, input, counts: () => ({ confirmations, writes }) };
}

test("malformed import JSON gets a readable error without exposing file content or changing data", async () => {
  const harness = importHarness();
  await harness.policy.handleImportFile({ size: 20, text: async () => '{"private note": invalid}' });
  assert.deepEqual(harness.alerts, ["This isn't a Lia export file."]);
  assert.deepEqual(harness.counts(), { confirmations: 0, writes: 0 });
  assert.equal(harness.input.value, "");
});

test("an unreadable import file gets a selection retry without entering validation or replacement", async () => {
  const harness = importHarness(() => assert.fail("Unreadable files must not be validated"));
  await harness.policy.handleImportFile({
    size: 20,
    text: async () => { throw new Error("Browser-specific read diagnostic"); }
  });
  assert.deepEqual(harness.alerts, ["Lia could not read the selected file. Select it again and try again."]);
  assert.deepEqual(harness.counts(), { confirmations: 0, writes: 0 });
  assert.equal(harness.input.value, "");
});

test("specific import validation errors survive the readable parser errors", async () => {
  const harness = importHarness(() => { throw new Error("The export file contains invalid Notes settings."); });
  await harness.policy.handleImportFile({ size: 2, text: async () => "{}" });
  assert.deepEqual(harness.alerts, ["The export file contains invalid Notes settings."]);
  assert.deepEqual(harness.counts(), { confirmations: 0, writes: 0 });
});

for (const operation of ["exportConfig", "exportProfile", "handleImportFile"]) {
  test(`${operation} presents a storage failure without exposing the browser diagnostic`, async () => {
    const failure = Object.assign(new Error("Failed to read from Chrome storage: internal diagnostic"), { name: "StorageError" });
    const alerts = [];
    const diagnostics = [];
    const { policy } = loadFunctions([operation, "dataTransferErrorMessage"], {
      Error,
      state: { activeProfile: { id: "example", name: "Example" }, profiles: [] },
      importKind: "config",
      MAX_IMPORT_FILE_BYTES: 1000,
      LARGE_TRANSFER_INDICATOR_BYTES: 1000,
      importFileInput: { value: "selected" },
      createExportAssetContext: () => ({ warnings: [] }),
      profileSummaryFromRecord: () => ({}),
      estimatedExportAssetBytes: () => 0,
      runDataTransfer: async () => { throw failure; },
      dataDialog: {},
      importDialog: {},
      clearDialogError() {},
      reportProblem: message => alerts.push(message),
      console: { error: error => diagnostics.push(error) }
    });
    await policy[operation]({ size: 2, text: async () => "{}" });
    assert.deepEqual(alerts, ["Lia could not access browser storage. Try again."]);
    assert.deepEqual(diagnostics, [failure]);
  });
}

test("transfer presentation preserves data-limit and conflict messages", () => {
  const { policy } = loadFunctions(["dataTransferErrorMessage"], { Error });
  for (const [name, message] of [
    ["DataLimitError", "This change exceeds Lia's uploaded-image limit."],
    ["StorageConflictError", "Lia changed in another tab. This change was not saved."]
  ]) {
    assert.equal(policy.dataTransferErrorMessage(Object.assign(new Error(message), { name }), "Fallback"), message);
  }
  assert.equal(policy.dataTransferErrorMessage(null, "Fallback"), "Fallback");
});

test("blocked background downloads point to uploading instead of retrying the URL", () => {
  const { policy } = loadFunctions(["backgroundHttpErrorMessage"]);
  for (const status of [401, 403]) {
    assert.equal(
      policy.backgroundHttpErrorMessage(status),
      `The site blocked Lia from downloading this image (HTTP ${status}). Save the image, then paste, drop, or choose it in the Image field.`
    );
  }
  assert.equal(
    policy.backgroundHttpErrorMessage(429),
    "The site is limiting downloads (HTTP 429). Try again later, or save the image and paste, drop, or choose it in the Image field."
  );
  assert.equal(
    policy.backgroundHttpErrorMessage(404),
    "The background could not load (HTTP 404). Check the URL and try again."
  );
});

test("background network errors get an action while format, size, and HTTP errors retain their details", () => {
  const { policy } = loadFunctions(["backgroundLoadErrorMessage"], {
    Error, TypeError,
    MAX_REMOTE_BACKGROUND_BYTES: 10_000_000,
    formatByteLimit: () => "10 MB"
  });
  const networkMessage = "Lia could not download this background. Check your connection and the URL, then try again.";
  assert.equal(policy.backgroundLoadErrorMessage(new TypeError("Failed to fetch")), networkMessage);
  assert.equal(policy.backgroundLoadErrorMessage(Object.assign(new Error("Stream disconnected"), { name: "NetworkError" })), networkMessage);
  for (const message of [
    "The background must be a static PNG, JPEG, or WebP image.",
    "The background could not load (HTTP 404). Check the URL and try again.",
    "The background took too long to load. Check the URL and try again."
  ]) {
    assert.equal(policy.backgroundLoadErrorMessage(new Error(message)), message);
  }
  assert.equal(policy.backgroundLoadErrorMessage(new Error("background exceeds the size limit")), "The background is larger than 10 MB.");
  assert.equal(policy.backgroundLoadErrorMessage(new Error("empty background response")), "The background URL returned an empty response.");
});
