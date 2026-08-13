const test = require("node:test");
const assert = require("node:assert/strict");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createHarness(write, overrides = {}) {
  const notesWidget = {
    enabled: true,
    text: "committed",
    colorMode: "default",
    customColor: "#f2e4b8",
    x: 0,
    y: 2
  };
  const state = {
    activeProfileId: "profile-1",
    activeProfile: { id: "profile-1", notesWidget },
    notesWidget,
    notesDraft: "draft",
    notesDraftRevision: 1,
    notesCommittedRevision: 0,
    notesSaveTimer: 0,
    notesSaving: false,
    ...overrides.state
  };
  const scheduled = [];
  const context = loadFunctions(["flushNotesDraft"], {
    state,
    clearTimeout: () => {},
    setTimeout: (callback, delay) => {
      scheduled.push({ callback, delay });
      return scheduled.length;
    },
    enqueueActiveProfileSave: (operation) => operation(),
    sanitizeNotesWidget: (widget) => ({ ...widget }),
    gridBounds: () => ({ columns: 12, rows: 6 }),
    assertActiveProfileWithinStorageLimit: () => {},
    saveProfileRecord: write,
    reportStorageChangeError: () => {},
    ...overrides.context
  });
  return { context, scheduled, state };
}

test("Notes text remains draft-only until profile storage succeeds", async () => {
  const pending = deferred();
  const { context, state } = createHarness(() => pending.promise);

  const save = context.policy.flushNotesDraft();
  await Promise.resolve();
  assert.equal(state.notesWidget.text, "committed");
  assert.equal(state.activeProfile.notesWidget.text, "committed");
  assert.equal(state.notesSaving, true);

  pending.resolve();
  assert.equal(await save, true);
  assert.equal(state.notesWidget.text, "draft");
  assert.equal(state.activeProfile.notesWidget.text, "draft");
  assert.equal(state.notesCommittedRevision, 1);
  assert.equal(state.notesSaving, false);
});

test("a failed Notes save retains the visible draft and committed profile state", async () => {
  const failure = new Error("storage unavailable");
  const { context, state } = createHarness(async () => { throw failure; });

  await assert.rejects(context.policy.flushNotesDraft(), failure);
  assert.equal(state.notesDraft, "draft");
  assert.equal(state.notesWidget.text, "committed");
  assert.equal(state.activeProfile.notesWidget.text, "committed");
  assert.equal(state.notesSaving, false);
});

test("new typing during a Notes save schedules the newer revision", async () => {
  const first = deferred();
  const writes = [];
  const { context, scheduled, state } = createHarness((profile) => {
    writes.push(profile.notesWidget.text);
    return writes.length === 1 ? first.promise : Promise.resolve();
  });

  const save = context.policy.flushNotesDraft();
  await Promise.resolve();
  state.notesDraft = "newer draft";
  state.notesDraftRevision = 2;
  first.resolve();
  assert.equal(await save, true);
  assert.equal(state.notesWidget.text, "draft");
  assert.deepEqual(writes, ["draft"]);
  assert.equal(scheduled.at(-1).delay, 400);

  scheduled.at(-1).callback();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(writes, ["draft", "newer draft"]);
  assert.equal(state.notesWidget.text, "newer draft");
  assert.equal(state.notesCommittedRevision, 2);
});

test("a late Notes save cannot commit into another active profile", async () => {
  const pending = deferred();
  const { context, state } = createHarness(() => pending.promise);

  const save = context.policy.flushNotesDraft();
  await Promise.resolve();
  state.activeProfileId = "profile-2";
  state.activeProfile = { id: "profile-2", notesWidget: { ...state.notesWidget, text: "other" } };
  pending.resolve();

  assert.equal(await save, false);
  assert.equal(state.activeProfile.notesWidget.text, "other");
  assert.equal(state.notesWidget.text, "committed");
});

test("a failed Notes color save restores the committed dialog controls", async () => {
  const failure = new Error("storage unavailable");
  const notesColorModeInputs = [
    { value: "default", checked: false },
    { value: "custom", checked: true }
  ];
  const notesCustomColorInput = { value: "#204060" };
  const notesCustomColorField = { hidden: false };
  const notesConfigForm = { dataset: {} };
  const saveNotesConfigButton = { disabled: false };
  const state = {
    notesWidget: {
      enabled: true,
      text: "",
      colorMode: "default",
      customColor: "#f2e4b8",
      x: 0,
      y: 2
    }
  };
  const { policy } = loadFunctions([
    "updateNotesConfigFields",
    "syncNotesConfigForm",
    "handleNotesConfigSave"
  ], {
    state,
    notesColorModeInputs,
    notesCustomColorInput,
    notesCustomColorField,
    notesConfigForm,
    saveNotesConfigButton,
    sanitizeNotesWidget: (widget) => ({ ...widget }),
    gridBounds: () => ({ columns: 12, rows: 6 }),
    persistWidgetLayout: async () => { throw failure; },
    renderNotesWidget: () => { throw new Error("must not render an uncommitted color"); },
    notesConfigDialog: { close: () => { throw new Error("must remain open after failure"); } }
  });

  await assert.rejects(
    policy.handleNotesConfigSave({ preventDefault() {} }),
    failure
  );
  assert.equal(notesColorModeInputs[0].checked, true);
  assert.equal(notesColorModeInputs[1].checked, false);
  assert.equal(notesCustomColorInput.value, "#f2e4b8");
  assert.equal(notesCustomColorField.hidden, true);
  assert.equal(notesConfigForm.dataset.saving, "false");
  assert.equal(saveNotesConfigButton.disabled, false);
});

test("profile replacement paths flush Notes and external sync preserves a local draft", () => {
  assert.match(appSource, /async function switchProfile[\s\S]*!await flushNotesDraft\(\)/);
  assert.match(appSource, /async function applyImportedConfig[\s\S]*!await flushNotesDraft\(\)/);
  assert.match(appSource, /const localNotesDraft = state\.notesDraft !== state\.notesWidget\.text/);
  assert.match(appSource, /preserveNotesDraft: localNotesDraft !== null/);
  assert.match(appSource, /if \(committed && localNotesDraft !== null\) await flushNotesDraft\(\);/);
});
